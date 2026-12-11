import { createContext, useContext } from 'react'
import type {
  AcknowledgeResult,
  ActionResult,
  Announcement,
  AnnouncementAcknowledgement,
  AnnouncementAttachment,
  AnnouncementDraft,
  AnnouncementStatus,
  PollVoteResult,
} from './types'

export interface PersonalAcknowledgement {
  announcement: Announcement
  acknowledgedAt: string
}

export interface AcknowledgementOverview {
  pending: Announcement[]
  completed: PersonalAcknowledgement[]
  total: number
}

type MaybePromise<T> = T | Promise<T>

export type MutationOutcome = ActionResult | string | void

export interface AnnouncementsContextValue {
  announcements: Announcement[]
  acknowledgements: AnnouncementAcknowledgement[]

  /** Only set by the Supabase provider. */
  isLoading?: boolean
  loadError?: string | null
  refresh?: () => Promise<void>

  createAnnouncement: (
    draft: AnnouncementDraft,
    author: string,
    status?: AnnouncementStatus,
    attachments?: AnnouncementAttachment[],
  ) => MaybePromise<MutationOutcome>
  updateAnnouncement: (
    id: string,
    draft: AnnouncementDraft,
    status?: AnnouncementStatus,
    attachments?: AnnouncementAttachment[],
  ) => MaybePromise<MutationOutcome>
  publishAnnouncement: (id: string) => MaybePromise<MutationOutcome>
  archiveAnnouncement: (id: string) => MaybePromise<MutationOutcome>
  returnToDraft: (id: string) => MaybePromise<MutationOutcome>

  submitForApproval: (id: string) => MaybePromise<ActionResult>
  withdrawSubmission: (id: string) => MaybePromise<ActionResult>
  startEditing: (id: string) => MaybePromise<ActionResult>
  approveAnnouncement: (id: string) => MaybePromise<ActionResult>
  rejectAnnouncement: (
    id: string,
    reason: string,
  ) => MaybePromise<ActionResult>

  acknowledgeAnnouncement: (
  announcementId: string,
) => MaybePromise<AcknowledgeResult>
  hasAcknowledged: (announcementId: string, employeeId: string) => boolean
  getAcknowledgementCount: (announcementId: string) => number
  getAcknowledgements: (
    announcementId: string,
  ) => AnnouncementAcknowledgement[]
  getPendingAcknowledgements: (employeeId: string) => Announcement[]
  getAcknowledgementOverview: (employeeId: string) => AcknowledgementOverview
    castPollVote: (
    announcementId: string,
    selectedOptionIds: string[],
  ) => MaybePromise<PollVoteResult>
}

export const AnnouncementsContext =
  createContext<AnnouncementsContextValue | null>(null)

export function useAnnouncements(): AnnouncementsContextValue {
  const context = useContext(AnnouncementsContext)

  if (!context) {
    throw new Error('useAnnouncements must be used within an AnnouncementsProvider')
  }

  return context
}