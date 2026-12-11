export type AnnouncementPriority = 'low' | 'normal' | 'high' | 'urgent'

/**
 * draft             – only the author can see it
 * pending_approval  – submitted by a publisher, waiting for an admin
 * editing           – an admin has opened it to edit; locked for the publisher
 * rejected          – sent back by an admin with a reason
 * published         – live
 * archived          – no longer live
 */
export type AnnouncementStatus =
  | 'draft'
  | 'pending_approval'
  | 'editing'
  | 'rejected'
  | 'published'
  | 'archived'

export interface AcknowledgeResult {
  success: boolean
  error: string | null
}

export interface AnnouncementAttachment {
  id: string
  announcementId: string
  fileName: string
  fileType: string
  fileSize: number
  uploadedBy: string
  createdAt: string
  filePath?: string | null
  file?: File | null
  previewUrl?: string | null
}

export interface Announcement {
  id: string
  title: string
  content: string
  category: string
  priority: AnnouncementPriority
  status: AnnouncementStatus
  acknowledgementEnabled: boolean
  publishedAt: string | null
  expiresAt: string | null
  targetLocations: string[]
  excludedEmployeeIds: string[]
  /** Name of the original publisher. Never overwritten by an admin edit. */
  author: string
  read: boolean
  updatedAt: string
  attachments: AnnouncementAttachment[]
  previewUrl?: string | null
  downloadUrl?: string | null
  coverImagePath: string | null
  coverImageAlt: string | null
  coverImageFile?: File | null
  coverImagePreviewUrl?: string | null
}

export type AnnouncementSeed = Omit<
  Announcement,
  'attachments' | 'coverImageFile' | 'excludedEmployeeIds'
> & {
  excludedEmployeeIds?: string[]
}

export interface AnnouncementDraft {
  title: string
  content: string
  category: string
  priority: AnnouncementPriority
  acknowledgementEnabled: boolean
  targetLocations: string[]
  excludedEmployeeIds: string[]
  coverImagePath?: string | null
  coverImageAlt?: string | null
  coverImageFile?: File | null
  coverImagePreviewUrl?: string | null
}

export interface AnnouncementAcknowledgement {
  id: string
  announcement_id: string
  employee_id: string
  first_opened_at: string
}

export const CATEGORIES = [
  'General',
  'Safety',
  'Operations',
  'Human Resources',
  'IT',
  'Maintenance',
] as const

export const PRIORITIES: AnnouncementPriority[] = [
  'low',
  'normal',
  'high',
  'urgent',
]

export const PRIORITY_LABELS: Record<AnnouncementPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
}
