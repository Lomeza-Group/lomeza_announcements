import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { EmployeeProfile } from '../../types/auth'
import { isDemoModeEnabled } from '../demo/demoMode'
import { useEmployees } from '../employees/employeesContext'
import { ALL_LOCATIONS } from '../locations/locationTypes'
import { useLocations } from '../locations/locationsContext'
import { isAnnouncementAuthor } from './approval'
import { AnnouncementsContext } from './announcementsContext'
import type {
  AcknowledgementOverview,
  AnnouncementsContextValue,
  PersonalAcknowledgement,
} from './announcementsContext'
import { isEmployeeExcluded, isExpired } from './targeting'
import type {
  AcknowledgeResult,
  ActionResult,
  Announcement,
  AnnouncementAcknowledgement,
  AnnouncementAttachment,
  AnnouncementDraft,
  AnnouncementPriority,
  AnnouncementStatus,
} from './types'

const ANNOUNCEMENT_FILES_BUCKET = 'announcement-files'

interface AnnouncementRow {
  id: string
  title: string
  content: string
  category: string
  priority: string
  status: string
  acknowledgement_enabled: boolean
  published_at: string | null
  expires_at: string | null
  author_id: string
  created_at: string
  updated_at: string
  cover_image_path: string | null
  cover_image_alt: string | null
}

interface AttachmentRow {
  id: string
  announcement_id: string
  file_name: string
  file_path: string
  file_type: string
  file_size: number
  uploaded_by: string | null
  created_at: string
}

interface TargetRow {
  announcement_id: string
  location_id: string | null
}

interface ExclusionRow {
  announcement_id: string
  employee_id: string
}

interface AcknowledgementRow {
  id: string
  announcement_id: string
  employee_id: string
  first_opened_at: string
}

const OK: ActionResult = { success: true, error: null }

function fail(error: string): ActionResult {
  return { success: false, error }
}

interface AnnouncementsProviderProps {
  employee: EmployeeProfile
  children: ReactNode
}

function targetRowsFor(
  announcementId: string,
  targetLocations: string[],
): Array<{ announcement_id: string; location_id: string | null }> {
  const locationIds = targetLocations.includes(ALL_LOCATIONS)
    ? [null]
    : Array.from(new Set(targetLocations))

  return locationIds.map((locationId) => ({
    announcement_id: announcementId,
    location_id: locationId,
  }))
}

function safeFileName(fileName: string): string {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
  return cleaned.slice(-100) || 'file'
}

function extensionFor(file: File): string {
  const extension = file.name.split('.').pop()?.toLowerCase()
  return extension ? `.${extension}` : ''
}

async function uploadAnnouncementFile(
  announcementId: string,
  file: File,
  kind: 'cover' | 'attachment',
): Promise<string> {
  const path =
    kind === 'cover'
      ? `${announcementId}/cover-${crypto.randomUUID()}${extensionFor(file)}`
      : `${announcementId}/${crypto.randomUUID()}-${safeFileName(file.name)}`

  const { error } = await supabase.storage
    .from(ANNOUNCEMENT_FILES_BUCKET)
    .upload(path, file, {
      contentType: file.type || undefined,
      upsert: false,
    })

  if (error) {
    throw new Error(error.message)
  }

  return path
}

async function removeAnnouncementFiles(paths: string[]): Promise<void> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)))

  if (uniquePaths.length === 0) {
    return
  }

  const { error } = await supabase.storage
    .from(ANNOUNCEMENT_FILES_BUCKET)
    .remove(uniquePaths)

  if (error) {
    console.error('[Lomeza announcements] file cleanup failed', {
      message: error.message,
    })
  }
}

/** In-memory provider used in demo mode. Real mode uses SupabaseAnnouncementsProvider. */
export function AnnouncementsProvider({
  employee,
  children,
}: AnnouncementsProviderProps) {
  const { employees, getEmployeeById } = useEmployees()
  const { isEmployeeTargeted } = useLocations()
  const canApprove = canApproveAnnouncements(employee)

  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [acknowledgements, setAcknowledgements] = useState<
    AnnouncementAcknowledgement[]
  >([])

  const resolveEmployeeLocationId = useCallback(
    (employeeId: string) =>
      getEmployeeById(employeeId)?.location_id ??
      (employee.id === employeeId ? employee.location_id : null),
    [employee, getEmployeeById],
  )

  const loadAnnouncements = useCallback(async () => {
    const [
      announcementResult,
      targetResult,
      exclusionResult,
      attachmentResult,
      acknowledgementResult,
    ] = await Promise.all([
      supabase
        .from('announcements')
        .select(
          'id, title, content, category, priority, status, acknowledgement_enabled, published_at, expires_at, author_id, created_at, updated_at, cover_image_path, cover_image_alt',
        )
        .order('updated_at', { ascending: false })
        .returns<AnnouncementRow[]>(),
      supabase
        .from('announcement_targets')
        .select('announcement_id, location_id')
        .returns<TargetRow[]>(),
      supabase
        .from('announcement_employee_exclusions')
        .select('announcement_id, employee_id')
        .returns<ExclusionRow[]>(),
      supabase
        .from('announcement_attachments')
        .select(
          'id, announcement_id, file_name, file_path, file_type, file_size, uploaded_by, created_at',
        )
        .returns<AttachmentRow[]>(),
      supabase
        .from('announcement_acknowledgements')
        .select('id, announcement_id, employee_id, first_opened_at')
        .returns<AcknowledgementRow[]>(),
    ])

    const error =
      announcementResult.error ??
      targetResult.error ??
      exclusionResult.error ??
      attachmentResult.error ??
      acknowledgementResult.error

    if (error) {
      console.error('[Lomeza announcements] failed to load announcements', {
        message: error.message,
        code: error.code,
        details: error.details,
      })
      return
    }

    const targetsByAnnouncement = new Map<string, Array<string | null>>()
    const exclusionsByAnnouncement = new Map<string, string[]>()
    const authorNames = new Map(
      employees.map((record) => [record.id, record.full_name]),
    )

    authorNames.set(employee.id, employee.full_name)

    for (const target of targetResult.data ?? []) {
      const current = targetsByAnnouncement.get(target.announcement_id) ?? []
      current.push(target.location_id)
      targetsByAnnouncement.set(target.announcement_id, current)
    }

    for (const exclusion of exclusionResult.data ?? []) {
      const current =
        exclusionsByAnnouncement.get(exclusion.announcement_id) ?? []
      current.push(exclusion.employee_id)
      exclusionsByAnnouncement.set(exclusion.announcement_id, current)
    }

    const attachmentsByAnnouncement = new Map<string, AttachmentRow[]>()

    for (const attachment of attachmentResult.data ?? []) {
      const current = attachmentsByAnnouncement.get(attachment.announcement_id) ?? []
      current.push(attachment)
      attachmentsByAnnouncement.set(attachment.announcement_id, current)
    }

    const filePaths = Array.from(
      new Set(
        [
          ...(announcementResult.data ?? [])
            .map((announcement) => announcement.cover_image_path)
            .filter((path): path is string => Boolean(path)),
          ...(attachmentResult.data ?? []).map(
            (attachment) => attachment.file_path,
          ),
        ].filter(Boolean),
      ),
    )

    const signedUrls = new Map<string, string>()

    if (filePaths.length > 0) {
      const { data: signedFiles, error: signedError } = await supabase.storage
        .from(ANNOUNCEMENT_FILES_BUCKET)
        .createSignedUrls(filePaths, 60 * 60 * 24)

      if (signedError) {
        console.error('[Lomeza announcements] signed URL creation failed', {
          message: signedError.message,
        })
      } else {
        for (const file of signedFiles ?? []) {
          if (file.signedUrl && file.path) {
            signedUrls.set(file.path, file.signedUrl)
          }
        }
      }
    }

    setAnnouncements(
      (announcementResult.data ?? []).map((announcement) => {
        const targetLocationIds =
          targetsByAnnouncement.get(announcement.id) ?? []
        const targetLocations = targetLocationIds.some(
          (locationId) => locationId === null,
        )
          ? [ALL_LOCATIONS]
          : (targetLocationIds.filter(
              (locationId): locationId is string => Boolean(locationId),
            ) as string[])

        return {
          id: announcement.id,
          title: announcement.title,
          content: announcement.content,
          category: announcement.category,
          priority: announcement.priority as AnnouncementPriority,
          status: announcement.status as AnnouncementStatus,
          acknowledgementEnabled: announcement.acknowledgement_enabled,
          publishedAt: announcement.published_at,
          expiresAt: announcement.expires_at,
          targetLocations,
          excludedEmployeeIds:
            exclusionsByAnnouncement.get(announcement.id) ?? [],
          author:
            authorNames.get(announcement.author_id) ??
            'Lomeza Mining Services',
          read: false,
          updatedAt: announcement.updated_at,
          attachments: (attachmentsByAnnouncement.get(announcement.id) ?? []).map(
            (attachment) => ({
              id: attachment.id,
              announcementId: attachment.announcement_id,
              fileName: attachment.file_name,
              fileType: attachment.file_type,
              fileSize: Number(attachment.file_size),
              uploadedBy: attachment.uploaded_by ?? '',
              createdAt: attachment.created_at,
              filePath: attachment.file_path,
              file: null,
              previewUrl: signedUrls.get(attachment.file_path) ?? null,
            }),
          ),
          coverImagePath: announcement.cover_image_path,
          coverImageAlt: announcement.cover_image_alt,
          coverImageFile: null,
          coverImagePreviewUrl: announcement.cover_image_path
            ? (signedUrls.get(announcement.cover_image_path) ?? null)
            : null,
        }
      }),
    )

    setAcknowledgements(acknowledgementResult.data ?? [])
  }, [employee.full_name, employee.id, employees])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAnnouncements()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadAnnouncements])

  const replaceTargets = useCallback(
    async (announcementId: string, targetLocations: string[]) => {
      const { error: deleteError } = await supabase
        .from('announcement_targets')
        .delete()
        .eq('announcement_id', announcementId)

      if (deleteError) {
        throw new Error(deleteError.message)
      }

      const rows = targetRowsFor(announcementId, targetLocations)

      if (rows.length === 0) {
        return
      }

      const { error: insertError } = await supabase
        .from('announcement_targets')
        .insert(rows)

      if (insertError) {
        throw new Error(insertError.message)
      }
    },
    [],
  )

  const replaceExclusions = useCallback(
    async (announcementId: string, excludedEmployeeIds: string[]) => {
      const { error: deleteError } = await supabase
        .from('announcement_employee_exclusions')
        .delete()
        .eq('announcement_id', announcementId)

      if (deleteError) {
        throw new Error(deleteError.message)
      }

      const uniqueIds = Array.from(new Set(excludedEmployeeIds))

      if (uniqueIds.length === 0) {
        return
      }

      const { error: insertError } = await supabase
        .from('announcement_employee_exclusions')
        .insert(
          uniqueIds.map((employeeId) => ({
            announcement_id: announcementId,
            employee_id: employeeId,
          })),
        )

      if (insertError) {
        throw new Error(insertError.message)
      }
    },
    [],
  )

  const createAnnouncement = useCallback(
    async (
      draft: AnnouncementDraft,
      author: string,
      status: AnnouncementStatus = 'draft',
      attachments: AnnouncementAttachment[] = [],
    ) => {
      const now = new Date().toISOString()
      const id = generateId('ann')

      const pollValidation = draft.poll
        ? validatePollDraft(draft.poll)
        : null
      const poll =
        draft.poll && pollValidation?.valid
          ? buildPollFromDraft(draft.poll, null, now)
          : null

      const announcement: Announcement = {
        ...draft,
        id,
        status,
        publishedAt: status === 'published' ? now : null,
        expiresAt: null,
        author,
        read: true,
        updatedAt: now,
        attachments: attachments.map((attachment) => ({
          ...attachment,
          announcementId: id,
        })),
        coverImagePath: draft.coverImagePath ?? null,
        coverImageAlt: draft.coverImageAlt ?? null,
        coverImageFile: draft.coverImageFile ?? null,
        coverImagePreviewUrl: draft.coverImagePreviewUrl ?? null,
        poll,
      }

      setAnnouncements((current) => [announcement, ...current])
      return id
    },
    [],
  )

  const updateAnnouncement = useCallback(
    async (
      id: string,
      draft: AnnouncementDraft,
      status?: AnnouncementStatus,
      attachments?: AnnouncementAttachment[],
    ): Promise<void> => {
      const current = announcements.find(
        (announcement) => announcement.id === id,
      )
      let nextAttachments = currentAnnouncement?.attachments

      if (attachments) {
        nextAttachments = attachments.map((attachment) => ({
          ...attachment,
          announcementId: id,
        }))

        if (currentAnnouncement) {
          const keptIds = new Set(
            nextAttachments.map((attachment) => attachment.id),
          )

          for (const previous of currentAnnouncement.attachments) {
            if (!keptIds.has(previous.id) && previous.previewUrl) {
              URL.revokeObjectURL(previous.previewUrl)
            }
          }
        }
      }

      if (
        currentAnnouncement &&
        draft.coverImagePreviewUrl !== undefined
      ) {
        const nextCoverPreview = draft.coverImagePreviewUrl ?? null

        if (
          currentAnnouncement.coverImagePreviewUrl &&
          currentAnnouncement.coverImagePreviewUrl !== nextCoverPreview
        ) {
          URL.revokeObjectURL(currentAnnouncement.coverImagePreviewUrl)
        }
      }

      const currentPoll = currentAnnouncement?.poll ?? null
      let nextPoll = currentPoll

      if (draft.poll === null) {
        nextPoll =
          currentPoll && currentPoll.responses.length > 0
            ? currentPoll
            : null
      } else if (draft.poll !== undefined) {
        if (currentPoll && currentPoll.responses.length > 0) {
          const closesAt = normalizePollClosesAt(draft.poll.closesAt)

          nextPoll =
            currentPoll.resultsVisibility === 'after_close' && !closesAt
              ? currentPoll
              : { ...currentPoll, closesAt, updatedAt: now }
        } else if (validatePollDraft(draft.poll).valid) {
          nextPoll = buildPollFromDraft(draft.poll, currentPoll, now)
        }
      }

      setAnnouncements((current) =>
        current.map((announcement) => {
          if (announcement.id !== id) {
            return announcement
          }

          const nextStatus = status ?? announcement.status

          return {
            ...announcement,
            ...draft,
            status: nextStatus,
            publishedAt:
              nextStatus === 'published'
                ? (announcement.publishedAt ?? now)
                : announcement.publishedAt,
            updatedAt: now,
            attachments: nextAttachments ?? announcement.attachments,
            coverImagePath:
              draft.coverImagePath !== undefined
                ? draft.coverImagePath
                : announcement.coverImagePath,
            coverImageAlt:
              draft.coverImageAlt !== undefined
                ? draft.coverImageAlt
                : announcement.coverImageAlt,
            coverImageFile:
              draft.coverImageFile !== undefined
                ? draft.coverImageFile
                : (announcement.coverImageFile ?? null),
            coverImagePreviewUrl:
              draft.coverImagePreviewUrl !== undefined
                ? draft.coverImagePreviewUrl
                : (announcement.coverImagePreviewUrl ?? null),
            poll: nextPoll,
          }
        }),
      )
    },
    [announcements],
  )

  const announcementsRef = useRef(announcements)

  useEffect(() => {
    announcementsRef.current = announcements
  }, [announcements])

  useEffect(() => {
    return () => {
      for (const announcement of announcementsRef.current) {
        for (const attachment of announcement.attachments) {
          if (attachment.previewUrl) {
            URL.revokeObjectURL(attachment.previewUrl)
          }
        }

        if (announcement.coverImagePreviewUrl) {
          URL.revokeObjectURL(announcement.coverImagePreviewUrl)
        }
      }
    }
  }, [])

  const castPollVote = useCallback(
    (
      announcementId: string,
      selectedOptionIds: string[],
    ): PollVoteResult => {
      const announcement = announcements.find(
        (item) => item.id === announcementId,
      )

      if (!announcement) {
        return { success: false, error: 'Announcement not found.' }
      }

      if (announcement.status !== 'published') {
        return {
          success: false,
          error: 'Voting is only available on published announcements.',
        }
      }

      if (!announcement.poll) {
        return {
          success: false,
          error: 'This announcement does not have a poll.',
        }
      }

      if (
        !isEmployeeTargeted(
          announcement.targetLocations,
          resolveEmployeeLocationId(employee.id),
        ) ||
        isEmployeeExcluded(announcement.excludedEmployeeIds, employee.id)
      ) {
        return {
          success: false,
          error: 'You do not have access to vote on this poll.',
        }
      }

      const uniqueOptionIds = Array.from(new Set(selectedOptionIds))
      const validationError = validatePollVote(
        announcement.poll,
        employee.id,
        uniqueOptionIds,
      )

      if (validationError) {
        return { success: false, error: validationError }
      }

      const now = new Date().toISOString()

      setAnnouncements((current) =>
        current.map((item) => {
          if (item.id !== announcementId || !item.poll) {
            return item
          }

          const existingResponse = item.poll.responses.find(
            (response) => response.employeeId === employee.id,
          )

          if (existingResponse && !item.poll.allowVoteChanges) {
            return item
          }

          const responses = existingResponse
            ? item.poll.responses.map((response) =>
                response.employeeId === employee.id
                  ? {
                      ...response,
                      selectedOptionIds: uniqueOptionIds,
                      submittedAt: now,
                    }
                  : response,
              )
            : [
                ...item.poll.responses,
                {
                  id: generatePollResponseId(),
                  pollId: item.poll.id,
                  employeeId: employee.id,
                  selectedOptionIds: uniqueOptionIds,
                  submittedAt: now,
                },
              ]

          return {
            ...item,
            poll: { ...item.poll, responses, updatedAt: now },
            updatedAt: now,
          }
        }),
      )

      return { success: true, error: null }
    },
    [
      announcements,
      employee.id,
      loadAnnouncements,
      replaceExclusions,
      replaceTargets,
    ],
  )

  const publishAnnouncement = useCallback((id: string) => {
    const now = new Date().toISOString()

    setAnnouncements((current) =>
      current.map((announcement) =>
        announcement.id === id && announcement.status !== 'archived'
          ? {
              ...announcement,
              status: 'published',
              publishedAt: announcement.publishedAt ?? now,
              updatedAt: now,
            }
          : announcement,
      ),
    )
  }, [])

  const archiveAnnouncement = useCallback((id: string) => {
    const now = new Date().toISOString()

    setAnnouncements((current) =>
      current.map((announcement) =>
        announcement.id === id
          ? { ...announcement, status: 'archived', updatedAt: now }
          : announcement,
      ),
    )
  }, [])

  const returnToDraft = useCallback((id: string) => {
    const now = new Date().toISOString()

    setAnnouncements((current) =>
      current.map((announcement) =>
        announcement.id === id && announcement.status === 'archived'
          ? {
              ...announcement,
              status: 'draft',
              publishedAt: null,
              updatedAt: now,
            }
          : announcement,
      ),
    )
  }, [])

  const acknowledgeAnnouncement = useCallback(
    async (announcementId: string): Promise<AcknowledgeResult> => {
      const announcement = announcements.find(
        (item) => item.id === announcementId,
      )

      if (!announcement) {
        return { success: false, error: 'Announcement not found.' }
      }

      if (announcement.status !== 'published') {
        return {
          success: false,
          error: 'Only published announcements can be acknowledged.',
        }
      }

      if (!announcement.acknowledgementEnabled) {
        return {
          success: false,
          error: 'This announcement does not require acknowledgement.',
        }
      }

      if (
        !isEmployeeTargeted(
          announcement.targetLocations,
          resolveEmployeeLocationId(employee.id),
        ) ||
        isEmployeeExcluded(announcement.excludedEmployeeIds, employee.id)
      ) {
        return {
          success: false,
          error: 'You do not have access to acknowledge this announcement.',
        }
      }

      const alreadyAcknowledged = acknowledgements.some(
        (item) =>
          item.announcement_id === announcementId &&
          item.employee_id === employee.id,
      )

      if (alreadyAcknowledged) {
        return { success: true, error: null }
      }

      const { data, error } = await supabase
        .from('announcement_acknowledgements')
        .insert({
          announcement_id: announcementId,
          employee_id: employee.id,
        })
        .select('id, announcement_id, employee_id, first_opened_at')
        .single()

      if (error) {
        if (error.code === '23505') {
          await loadAnnouncements()
          return { success: true, error: null }
        }

        return { success: false, error: error.message }
      }

      if (data) {
        setAcknowledgements((current) => [...current, data])
      }

      return { success: true, error: null }
    },
    [
      acknowledgements,
      announcements,
      employee.id,
      isEmployeeTargeted,
      loadAnnouncements,
      resolveEmployeeLocationId,
    ],
  )

  const hasAcknowledged = useCallback(
    (announcementId: string, employeeId: string) =>
      acknowledgements.some(
        (item) =>
          item.announcement_id === announcementId &&
          item.employee_id === employeeId,
      ),
    [acknowledgements],
  )

  const getAcknowledgementCount = useCallback(
    (announcementId: string) =>
      acknowledgements.filter(
        (item) => item.announcement_id === announcementId,
      ).length,
    [acknowledgements],
  )

  const getAcknowledgements = useCallback(
    (announcementId: string) =>
      acknowledgements.filter(
        (item) => item.announcement_id === announcementId,
      ),
    [acknowledgements],
  )

  const getPendingAcknowledgements = useCallback(
    (employeeId: string) => {
      const employeeLocationId = resolveEmployeeLocationId(employeeId)

      return announcements.filter(
        (announcement) =>
          announcement.status === 'published' &&
          announcement.acknowledgementEnabled &&
          !isExpired(announcement.expiresAt) &&
          isEmployeeTargeted(
            announcement.targetLocations,
            employeeLocationId,
          ) &&
          !isEmployeeExcluded(announcement.excludedEmployeeIds, employeeId) &&
          !acknowledgements.some(
            (item) =>
              item.announcement_id === announcement.id &&
              item.employee_id === employeeId,
          ),
      )
    },
    [
      acknowledgements,
      announcements,
      isEmployeeTargeted,
      resolveEmployeeLocationId,
    ],
  )

  const getAcknowledgementOverview = useCallback(
    (employeeId: string): AcknowledgementOverview => {
      const employeeLocationId = resolveEmployeeLocationId(employeeId)
      const pending: Announcement[] = []
      const completed: PersonalAcknowledgement[] = []

      for (const announcement of announcements) {
        if (
          announcement.status !== 'published' ||
          !announcement.acknowledgementEnabled ||
          isExpired(announcement.expiresAt) ||
          !isEmployeeTargeted(
            announcement.targetLocations,
            employeeLocationId,
          ) ||
          isEmployeeExcluded(announcement.excludedEmployeeIds, employeeId)
        ) {
          continue
        }

        const record = acknowledgements.find(
          (item) =>
            item.announcement_id === announcement.id &&
            item.employee_id === employeeId,
        )

        if (record) {
          completed.push({
            announcement,
            acknowledgedAt: record.first_opened_at,
          })
        } else {
          pending.push(announcement)
        }
      }

      return { pending, completed, total: pending.length + completed.length }
    },
    [
      acknowledgements,
      announcements,
      isEmployeeTargeted,
      resolveEmployeeLocationId,
    ],
  )

  const value = useMemo<AnnouncementsContextValue>(
    () => ({
      announcements,
      acknowledgements,
      createAnnouncement,
      updateAnnouncement,
      publishAnnouncement,
      archiveAnnouncement,
      returnToDraft,
      submitForApproval,
      withdrawSubmission,
      startEditing,
      approveAnnouncement,
      rejectAnnouncement,
      acknowledgeAnnouncement,
      hasAcknowledged,
      getAcknowledgementCount,
      getAcknowledgements,
      getPendingAcknowledgements,
      getAcknowledgementOverview,
    }),
    [
      acknowledgements,
      createAnnouncement,
      updateAnnouncement,
      publishAnnouncement,
      archiveAnnouncement,
      returnToDraft,
      acknowledgeAnnouncement,
      announcements,
      archiveAnnouncement,
      createAnnouncement,
      getAcknowledgementCount,
      getAcknowledgementOverview,
      getAcknowledgements,
      getPendingAcknowledgements,
      hasAcknowledged,
      publishAnnouncement,
      returnToDraft,
      updateAnnouncement,
    ],
  )

  return (
    <AnnouncementsContext.Provider value={value}>
      {children}
    </AnnouncementsContext.Provider>
  )
}
