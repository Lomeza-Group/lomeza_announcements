
import { createContext, useContext } from 'react'
import type {
  AcknowledgeResult,
  ActionResult,
  Announcement,
  AnnouncementAcknowledgement,
  AnnouncementAttachment,
  AnnouncementDraft,
  AnnouncementStatus,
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
  ) => Promise<string>

  updateAnnouncement: (
    id: string,
    draft: AnnouncementDraft,
    status?: AnnouncementStatus,
    attachments?: AnnouncementAttachment[],
  ) => Promise<void>

  publishAnnouncement: (id: string) => Promise<AcknowledgeResult>
  archiveAnnouncement: (id: string) => Promise<AcknowledgeResult>
  returnToDraft: (id: string) => Promise<AcknowledgeResult>

  /** Approval actions available to authorised approvers. */
  approveAnnouncement: (id: string) => Promise<ActionResult>
  rejectAnnouncement: (id: string, reason: string) => Promise<ActionResult>

  acknowledgeAnnouncement: (
    announcementId: string,
  ) => Promise<AcknowledgeResult>

  hasAcknowledged: (announcementId: string, employeeId: string) => boolean
  getAcknowledgementCount: (announcementId: string) => number
  getAcknowledgements: (
    announcementId: string,
  ) => AnnouncementAcknowledgement[]
  getPendingAcknowledgements: (employeeId: string) => Announcement[]
  getAcknowledgementOverview: (employeeId: string) => AcknowledgementOverview
}

export const AnnouncementsContext =
  createContext<AnnouncementsContextValue | null>(null)

export function useAnnouncements(): AnnouncementsContextValue {
  const context = useContext(AnnouncementsContext)

  if (!context) {
    throw new Error(
      'useAnnouncements must be used within an AnnouncementsProvider',
    )
  }

  return context
}
