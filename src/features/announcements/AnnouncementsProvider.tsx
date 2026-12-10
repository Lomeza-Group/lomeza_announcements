import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { EmployeeProfile } from '../../types/auth'
import { isDemoModeEnabled } from '../demo/demoMode'
import { useEmployees } from '../employees/employeesContext'
import { useLocations } from '../locations/locationsContext'
import { AnnouncementsContext } from './announcementsContext'
import type {
  AcknowledgementOverview,
  AnnouncementsContextValue,
  PersonalAcknowledgement,
} from './announcementsContext'
import { mockAcknowledgements } from './mockAcknowledgements'
import { mockAnnouncements } from './mockAnnouncements'
import {
  buildPollFromDraft,
  generatePollResponseId,
  normalizePollClosesAt,
  validatePollDraft,
  validatePollVote,
} from './pollUtils'
import { isEmployeeExcluded, isExpired } from './targeting'
import type {
  AcknowledgeResult,
  Announcement,
  AnnouncementAcknowledgement,
  AnnouncementAttachment,
  AnnouncementDraft,
  AnnouncementStatus,
  PollVoteResult,
} from './types'

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

interface AnnouncementsProviderProps {
  employee: EmployeeProfile
  children: ReactNode
}

export function AnnouncementsProvider({
  employee,
  children,
}: AnnouncementsProviderProps) {
  const { getEmployeeById } = useEmployees()
  const { isEmployeeTargeted } = useLocations()

  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    isDemoModeEnabled
      ? mockAnnouncements.map((announcement) => ({
          ...announcement,
          attachments: [],
          coverImageFile: null,
          excludedEmployeeIds: announcement.excludedEmployeeIds ?? [],
          poll: announcement.poll ?? null,
        }))
      : [],
  )
  const [acknowledgements, setAcknowledgements] = useState<
    AnnouncementAcknowledgement[]
  >(() => (isDemoModeEnabled ? mockAcknowledgements : []))

  const resolveEmployeeLocationId = useCallback(
    (employeeId: string) =>
      getEmployeeById(employeeId)?.location_id ??
      (employee.id === employeeId ? employee.location_id : null),
    [employee, getEmployeeById],
  )

  const createAnnouncement = useCallback(
    (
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
    (
      id: string,
      draft: AnnouncementDraft,
      status?: AnnouncementStatus,
      attachments?: AnnouncementAttachment[],
    ) => {
      const now = new Date().toISOString()
      const currentAnnouncement = announcements.find(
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
      employee,
      resolveEmployeeLocationId,
      isEmployeeTargeted,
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
    (announcementId: string): AcknowledgeResult => {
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

      const now = new Date().toISOString()

      setAcknowledgements((current) => {
        if (
          current.some(
            (item) =>
              item.announcement_id === announcementId &&
              item.employee_id === employee.id,
          )
        ) {
          return current
        }

        return [
          ...current,
          {
            id: generateId('ack'),
            announcement_id: announcementId,
            employee_id: employee.id,
            first_opened_at: now,
          },
        ]
      })

      return { success: true, error: null }
    },
    [
      announcements,
      acknowledgements,
      employee,
      resolveEmployeeLocationId,
      isEmployeeTargeted,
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
          isEmployeeTargeted(announcement.targetLocations, employeeLocationId) &&
          !isEmployeeExcluded(announcement.excludedEmployeeIds, employeeId) &&
          !acknowledgements.some(
            (item) =>
              item.announcement_id === announcement.id &&
              item.employee_id === employeeId,
          ),
      )
    },
    [announcements, acknowledgements, resolveEmployeeLocationId, isEmployeeTargeted],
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
    [announcements, acknowledgements, resolveEmployeeLocationId, isEmployeeTargeted],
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
      acknowledgeAnnouncement,
      hasAcknowledged,
      getAcknowledgementCount,
      getAcknowledgements,
      getPendingAcknowledgements,
      getAcknowledgementOverview,
      castPollVote,
    }),
    [
      announcements,
      acknowledgements,
      createAnnouncement,
      updateAnnouncement,
      publishAnnouncement,
      archiveAnnouncement,
      returnToDraft,
      acknowledgeAnnouncement,
      hasAcknowledged,
      getAcknowledgementCount,
      getAcknowledgements,
      getPendingAcknowledgements,
      getAcknowledgementOverview,
      castPollVote,
    ],
  )

  return (
    <AnnouncementsContext.Provider value={value}>
      {children}
    </AnnouncementsContext.Provider>
  )
}
