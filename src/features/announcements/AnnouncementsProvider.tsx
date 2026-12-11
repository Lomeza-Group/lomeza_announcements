import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { EmployeeProfile } from '../../types/auth'
import { supabase } from '../../lib/supabase'
import { useEmployees } from '../employees/employeesContext'
import { ALL_LOCATIONS } from '../locations/locationTypes'
import { useLocations } from '../locations/locationsContext'
import { AnnouncementsContext } from './announcementsContext'
import type {
  AcknowledgementOverview,
  AnnouncementsContextValue,
  PersonalAcknowledgement,
} from './announcementsContext'
import { isEmployeeExcluded, isExpired } from './targeting'
import type {
  AcknowledgeResult,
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
  submitted_at: string | null
  editing_by: string | null
  last_edited_by: string | null
  last_edited_at: string | null
  approved_by: string | null
  approved_at: string | null
  rejected_by: string | null
  rejection_reason: string | null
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

export function AnnouncementsProvider({
  employee,
  children,
}: AnnouncementsProviderProps) {
  const { employees, getEmployeeById } = useEmployees()
  const { isEmployeeTargeted } = useLocations()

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
          'id, title, content, category, priority, status, acknowledgement_enabled, published_at, expires_at, author_id, created_at, updated_at, cover_image_path, cover_image_alt, submitted_at, editing_by, last_edited_by, last_edited_at, approved_by, approved_at, rejected_by, rejection_reason',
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
    const peopleById = new Map<
      string,
      { full_name: string; company_email: string }
    >()

    for (const person of employees) {
      peopleById.set(person.id, person)
    }

    peopleById.set(employee.id, employee)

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
            peopleById.get(announcement.author_id)?.full_name ??
            'Lomeza Mining Services',
          authorId: announcement.author_id,
          read: false,
          updatedAt: announcement.updated_at,
          submittedAt: announcement.submitted_at,
          editingBy:
            peopleById.get(announcement.editing_by ?? '')?.full_name ?? null,
          editingByEmail:
            peopleById.get(announcement.editing_by ?? '')?.company_email ??
            null,
          lastEditedBy:
            peopleById.get(announcement.last_edited_by ?? '')?.full_name ??
            null,
          lastEditedAt: announcement.last_edited_at,
          approvedBy:
            peopleById.get(announcement.approved_by ?? '')?.full_name ?? null,
          approvedAt: announcement.approved_at,
          rejectedBy:
            peopleById.get(announcement.rejected_by ?? '')?.full_name ?? null,
          rejectionReason: announcement.rejection_reason,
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
  }, [employee, employees])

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
      _author: string,
      status: AnnouncementStatus = 'draft',
      attachments: AnnouncementAttachment[] = [],
    ): Promise<string> => {
      const { data, error } = await supabase
        .from('announcements')
        .insert({
          title: draft.title.trim(),
          content: draft.content.trim(),
          category: draft.category,
          priority: draft.priority,
          status: 'draft',
          acknowledgement_enabled: true,
          author_id: employee.id,
          cover_image_path: null,
          cover_image_alt: draft.coverImageAlt ?? null,
        })
        .select('id')
        .single()

      if (error || !data) {
        throw new Error(
          error?.message ?? 'Unable to create the announcement.',
        )
      }

      const announcementId = data.id
      const uploadedPaths: string[] = []

      try {
        if (draft.coverImageFile) {
          const coverPath = await uploadAnnouncementFile(
            announcementId,
            draft.coverImageFile,
            'cover',
          )
          uploadedPaths.push(coverPath)

          const { error: coverError } = await supabase
            .from('announcements')
            .update({
              cover_image_path: coverPath,
              cover_image_alt: draft.coverImageAlt ?? null,
            })
            .eq('id', announcementId)

          if (coverError) {
            throw new Error(coverError.message)
          }
        }

        for (const attachment of attachments) {
          if (!attachment.file) {
            continue
          }

          const filePath = await uploadAnnouncementFile(
            announcementId,
            attachment.file,
            'attachment',
          )
          uploadedPaths.push(filePath)

          const { error: attachmentError } = await supabase
            .from('announcement_attachments')
            .insert({
              announcement_id: announcementId,
              file_name: attachment.fileName,
              file_path: filePath,
              file_type: attachment.fileType,
              file_size: attachment.fileSize,
              uploaded_by: employee.id,
            })

          if (attachmentError) {
            throw new Error(attachmentError.message)
          }
        }

        await replaceTargets(announcementId, draft.targetLocations)
        await replaceExclusions(
          announcementId,
          draft.excludedEmployeeIds,
        )

        if (status !== 'draft') {
          const { error: publishError } = await supabase
            .from('announcements')
            .update({ status })
            .eq('id', announcementId)

          if (publishError) {
            throw new Error(publishError.message)
          }
        }
      } catch (createError) {
        await removeAnnouncementFiles(uploadedPaths)
        await supabase
          .from('announcements')
          .delete()
          .eq('id', announcementId)
        throw createError
      }

      await loadAnnouncements()
      return announcementId
    },
    [
      employee.id,
      loadAnnouncements,
      replaceExclusions,
      replaceTargets,
    ],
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
      const currentCoverPath = current?.coverImagePath ?? null
      const currentAttachments = current?.attachments ?? []
      const nextAttachments = attachments ?? currentAttachments
      const removedAttachments = currentAttachments.filter(
        (existing) =>
          !nextAttachments.some(
            (next) => next.id === existing.id,
          ),
      )
      const newAttachments = nextAttachments.filter(
        (attachment) => !attachment.filePath && attachment.file,
      )
      const uploadedPaths: string[] = []
      let nextCoverPath = draft.coverImagePath ?? currentCoverPath
      let coverPathToRemove: string | null = null

      if (draft.coverImageFile) {
        nextCoverPath = await uploadAnnouncementFile(
          id,
          draft.coverImageFile,
          'cover',
        )
        uploadedPaths.push(nextCoverPath)

        if (currentCoverPath && currentCoverPath !== nextCoverPath) {
          coverPathToRemove = currentCoverPath
        }
      } else if (draft.coverImagePath === null && currentCoverPath) {
        nextCoverPath = null
        coverPathToRemove = currentCoverPath
      }

      const newAttachmentRows: Array<{
        announcement_id: string
        file_name: string
        file_path: string
        file_type: string
        file_size: number
        uploaded_by: string
      }> = []
      const insertedAttachmentIds: string[] = []

      try {
        for (const attachment of newAttachments) {
          if (!attachment.file) {
            continue
          }

          const filePath = await uploadAnnouncementFile(
            id,
            attachment.file,
            'attachment',
          )
          uploadedPaths.push(filePath)
          newAttachmentRows.push({
            announcement_id: id,
            file_name: attachment.fileName,
            file_path: filePath,
            file_type: attachment.fileType,
            file_size: attachment.fileSize,
            uploaded_by: employee.id,
          })
        }

        const { error } = await supabase
          .from('announcements')
          .update({
            title: draft.title.trim(),
            content: draft.content.trim(),
            category: draft.category,
            priority: draft.priority,
            acknowledgement_enabled: true,
            cover_image_path: nextCoverPath,
            cover_image_alt: draft.coverImageAlt ?? null,
          })
          .eq('id', id)

        if (error) {
          throw new Error(error.message)
        }

        if (newAttachmentRows.length > 0) {
          const { data: insertedAttachments, error: attachmentError } =
            await supabase
              .from('announcement_attachments')
              .insert(newAttachmentRows)
              .select('id')

          if (attachmentError) {
            throw new Error(attachmentError.message)
          }

          for (const inserted of insertedAttachments ?? []) {
            insertedAttachmentIds.push(inserted.id)
          }
        }

        if (removedAttachments.length > 0) {
          const { error: deleteError } = await supabase
            .from('announcement_attachments')
            .delete()
            .in(
              'id',
              removedAttachments.map((attachment) => attachment.id),
            )

          if (deleteError) {
            throw new Error(deleteError.message)
          }
        }

        await replaceTargets(id, draft.targetLocations)
        await replaceExclusions(id, draft.excludedEmployeeIds)

        if (status) {
          const { error: statusError } = await supabase
            .from('announcements')
            .update({ status })
            .eq('id', id)

          if (statusError) {
            throw new Error(statusError.message)
          }
        }
      } catch (updateError) {
        if (insertedAttachmentIds.length > 0) {
          await supabase
            .from('announcement_attachments')
            .delete()
            .in('id', insertedAttachmentIds)
        }

        if (nextCoverPath !== currentCoverPath) {
          await supabase
            .from('announcements')
            .update({
              cover_image_path: currentCoverPath,
              cover_image_alt: current?.coverImageAlt ?? null,
            })
            .eq('id', id)
        }

        await removeAnnouncementFiles(uploadedPaths)
        throw updateError
      }

      const oldFilePaths = [
        ...(coverPathToRemove ? [coverPathToRemove] : []),
        ...removedAttachments
          .map((attachment) => attachment.filePath)
          .filter((path): path is string => Boolean(path)),
      ]

      await removeAnnouncementFiles(oldFilePaths)
      await loadAnnouncements()
    },
    [
      announcements,
      employee.id,
      loadAnnouncements,
      replaceExclusions,
      replaceTargets,
    ],
  )

  const changeStatus = useCallback(
    async (
      id: string,
      status: AnnouncementStatus,
    ): Promise<AcknowledgeResult> => {
      const { error } = await supabase
        .from('announcements')
        .update({ status })
        .eq('id', id)

      if (error) {
        console.error('[Lomeza announcements] status update failed', {
          message: error.message,
          code: error.code,
        })
        return { success: false, error: error.message }
      }

      await loadAnnouncements()
      return { success: true, error: null }
    },
    [loadAnnouncements],
  )

  const publishAnnouncement = useCallback(
    (id: string) => changeStatus(id, 'published'),
    [changeStatus],
  )

  const archiveAnnouncement = useCallback(
    (id: string) => changeStatus(id, 'archived'),
    [changeStatus],
  )

  const returnToDraft = useCallback(
    (id: string) => changeStatus(id, 'draft'),
    [changeStatus],
  )

  const runApprovalAction = useCallback(
    async (
      functionName: string,
      args: Record<string, unknown>,
    ): Promise<AcknowledgeResult> => {
      const { error } = await supabase.rpc(functionName, args)

      if (error) {
        return { success: false, error: error.message }
      }

      await loadAnnouncements()
      return { success: true, error: null }
    },
    [loadAnnouncements],
  )

  const submitForApproval = useCallback(
    (id: string) =>
      runApprovalAction('submit_announcement_for_approval', {
        p_announcement_id: id,
      }),
    [runApprovalAction],
  )

  const withdrawSubmission = useCallback(
    (id: string) =>
      runApprovalAction('withdraw_announcement_submission', {
        p_announcement_id: id,
      }),
    [runApprovalAction],
  )

  const startAnnouncementReview = useCallback(
    (id: string) =>
      runApprovalAction('start_announcement_review', {
        p_announcement_id: id,
      }),
    [runApprovalAction],
  )

  const approveAnnouncement = useCallback(
    (id: string) =>
      runApprovalAction('approve_announcement', {
        p_announcement_id: id,
      }),
    [runApprovalAction],
  )

  const rejectAnnouncement = useCallback(
    (id: string, reason: string) =>
      runApprovalAction('reject_announcement', {
        p_announcement_id: id,
        p_reason: reason,
      }),
    [runApprovalAction],
  )

  const discardAnnouncement = useCallback(
    (id: string) =>
      runApprovalAction('discard_announcement', {
        p_announcement_id: id,
      }),
    [runApprovalAction],
  )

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

      if (announcement.authorId === employee.id) {
        return { success: true, error: null }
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

  const getAcknowledgements = useCallback(
    (announcementId: string) => {
      const announcement = announcements.find(
        (item) => item.id === announcementId,
      )

      return acknowledgements.filter(
        (item) =>
          item.announcement_id === announcementId &&
          item.employee_id !== announcement?.authorId,
      )
    },
    [acknowledgements, announcements],
  )

  const getAcknowledgementCount = useCallback(
    (announcementId: string) =>
      getAcknowledgements(announcementId).length,
    [getAcknowledgements],
  )

  const getPendingAcknowledgements = useCallback(
    (employeeId: string) => {
      const employeeLocationId = resolveEmployeeLocationId(employeeId)

      return announcements.filter(
        (announcement) =>
          announcement.status === 'published' &&
          announcement.authorId !== employeeId &&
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
          announcement.authorId === employeeId ||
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
      startAnnouncementReview,
      approveAnnouncement,
      rejectAnnouncement,
      discardAnnouncement,
      acknowledgeAnnouncement,
      hasAcknowledged,
      getAcknowledgementCount,
      getAcknowledgements,
      getPendingAcknowledgements,
      getAcknowledgementOverview,
    }),
    [
      acknowledgements,
      acknowledgeAnnouncement,
      announcements,
      approveAnnouncement,
      archiveAnnouncement,
      createAnnouncement,
      discardAnnouncement,
      getAcknowledgementCount,
      getAcknowledgementOverview,
      getAcknowledgements,
      getPendingAcknowledgements,
      hasAcknowledged,
      publishAnnouncement,
      rejectAnnouncement,
      returnToDraft,
      startAnnouncementReview,
      submitForApproval,
      updateAnnouncement,
      withdrawSubmission,
    ],
  )

  return (
    <AnnouncementsContext.Provider value={value}>
      {children}
    </AnnouncementsContext.Provider>
  )
}
