import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { EmployeeProfile } from '../../types/auth'
import { canApproveAnnouncements } from '../../utils/roles'
import { AnnouncementsContext } from './announcementsContext'
import type { AnnouncementsContextValue } from './announcementsContext'
import {
  castPollVoteRow,
  createAnnouncementRow,
  fetchAnnouncements,
  hasUnsupportedFeatures,
  setStatus,
  UNSUPPORTED_FEATURES_MESSAGE,
  updateAnnouncementRow,
} from './announcementsApi'
import type {
  AcknowledgeResult,
  ActionResult,
  Announcement,
  AnnouncementAttachment,
  AnnouncementDraft,
  AnnouncementStatus,
  PollVoteResult,
} from './types'

const REFRESH_INTERVAL_MS = 30_000
const OK: ActionResult = { success: true, error: null }

function fail(error: string): ActionResult {
  return { success: false, error }
}

const NOT_CONNECTED = 'This feature is not connected to the database yet.'

interface SupabaseAnnouncementsProviderProps {
  employee: EmployeeProfile
  children: ReactNode
}

export function SupabaseAnnouncementsProvider({
  employee,
  children,
}: SupabaseAnnouncementsProviderProps) {
  const canApprove = canApproveAnnouncements(employee)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const announcementsRef = useRef(announcements)

  useEffect(() => {
    announcementsRef.current = announcements
  }, [announcements])

  const refresh = useCallback(async () => {
    const result = await fetchAnnouncements(employee.id)

    if (result.error) {
      setLoadError(result.error)
    } else {
      setAnnouncements(result.data)
      setLoadError(null)
    }

    setIsLoading(false)
  }, [employee.id])

  useEffect(() => {
    const initialFetch = window.setTimeout(() => {
      void refresh()
    }, 0)
    const interval = window.setInterval(() => {
      void refresh()
    }, REFRESH_INTERVAL_MS)

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refresh()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearTimeout(initialFetch)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [refresh])

  /** Runs a database action, then refreshes so the screen always matches the database. */
  const run = useCallback(
    async (action: () => Promise<ActionResult>): Promise<ActionResult> => {
      const result = await action()
      await refresh()
      return result
    },
    [refresh],
  )

  const createAnnouncement = useCallback(
    (
      draft: AnnouncementDraft,
      _author: string,
      status: AnnouncementStatus = 'draft',
      attachments: AnnouncementAttachment[] = [],
    ) => {
      if (hasUnsupportedFeatures(draft)) {
        return Promise.resolve(fail(UNSUPPORTED_FEATURES_MESSAGE))
      }

      const requested =
        status === 'published' && !canApprove ? 'draft' : status

      return run(() =>
        createAnnouncementRow(employee.id, draft, attachments, requested),
      )
    },
    [canApprove, employee.id, run],
  )

  const updateAnnouncement = useCallback(
    (
      id: string,
      draft: AnnouncementDraft,
      status?: AnnouncementStatus,
      attachments?: AnnouncementAttachment[],
    ) => {
      if (hasUnsupportedFeatures(draft)) {
        return Promise.resolve(fail(UNSUPPORTED_FEATURES_MESSAGE))
      }

      const current = announcementsRef.current.find((item) => item.id === id)

      if (!current) {
        return Promise.resolve(fail('Announcement not found.'))
      }

      let target = status

      // A sent-back post stays "rejected" until it is sent for approval again.
      if (!target || target === current.status) {
        target = undefined
      } else if (current.status === 'rejected' && target === 'draft') {
        target = undefined
      } else if (target === 'published' && !canApprove) {
        target = undefined
      }

      return run(() =>
        updateAnnouncementRow(id, employee.id, draft, attachments, target, {
          status: current.status,
          coverImagePath: current.coverImagePath,
          attachments: current.attachments,
        }),
      )
    },
    [canApprove, employee.id, run],
  )

  const publishAnnouncement = useCallback(
    (id: string) => run(() => setStatus(id, 'published', ['draft'])),
    [run],
  )

  const archiveAnnouncement = useCallback(
    (id: string) => run(() => setStatus(id, 'archived', ['published'])),
    [run],
  )

  const returnToDraft = useCallback(
    (id: string) => run(() => setStatus(id, 'draft', ['archived'])),
    [run],
  )

  const submitForApproval = useCallback(
    (id: string) =>
      run(() => setStatus(id, 'pending_approval', ['draft', 'rejected'])),
    [run],
  )

  const withdrawSubmission = useCallback(
    (id: string) => run(() => setStatus(id, 'draft', ['pending_approval'])),
    [run],
  )

  const startEditing = useCallback(
    (id: string) => {
      const current = announcementsRef.current.find((item) => item.id === id)

      if (current?.status === 'editing') {
        return Promise.resolve(OK)
      }

      return run(() => setStatus(id, 'editing', ['pending_approval']))
    },
    [run],
  )

  const approveAnnouncement = useCallback(
    (id: string) =>
      run(() => setStatus(id, 'published', ['pending_approval', 'editing'])),
    [run],
  )

  const rejectAnnouncement = useCallback(
    (id: string, reason: string) => {
      const trimmed = reason.trim()

      if (!trimmed) {
        return Promise.resolve(
          fail('Enter a reason so the publisher knows what to change.'),
        )
      }

      return run(() =>
        setStatus(id, 'rejected', ['pending_approval', 'editing'], {
          rejection_reason: trimmed,
        }),
      )
    },
    [run],
  )

  const castPollVote = useCallback(
    async (
      announcementId: string,
      selectedOptionIds: string[],
    ): Promise<PollVoteResult> => {
      const result = await castPollVoteRow(announcementId, selectedOptionIds)
      await refresh()
      return result
    },
    [refresh],
  )

  // Connected in the next phase: acknowledgements.
  const acknowledgeAnnouncement = useCallback(
    (): AcknowledgeResult => ({ success: false, error: NOT_CONNECTED }),
    [],
  )

  const value = useMemo<AnnouncementsContextValue>(
    () => ({
      announcements,
      acknowledgements: [],
      isLoading,
      loadError,
      refresh,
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
      hasAcknowledged: () => false,
      getAcknowledgementCount: () => 0,
      getAcknowledgements: () => [],
      getPendingAcknowledgements: () => [],
      getAcknowledgementOverview: () => ({
        pending: [],
        completed: [],
        total: 0,
      }),
      castPollVote,
    }),
    [
      announcements,
      isLoading,
      loadError,
      refresh,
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
      castPollVote,
    ],
  )

  return (
    <AnnouncementsContext.Provider value={value}>
      {children}
    </AnnouncementsContext.Provider>
  )
}
