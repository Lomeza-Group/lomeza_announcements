export type AnnouncementPriority = 'low' | 'normal' | 'high' | 'urgent'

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
  author: string
  authorId?: string
  read: boolean
  updatedAt: string
  attachments: AnnouncementAttachment[]
  coverImagePath: string | null
  coverImageAlt: string | null
  coverImageFile?: File | null
  coverImagePreviewUrl?: string | null

  submittedAt?: string | null
  editingBy?: string | null
  editingByEmail?: string | null
  lastEditedBy?: string | null
  lastEditedAt?: string | null
  approvedBy?: string | null
  approvedAt?: string | null
  rejectedBy?: string | null
  rejectionReason?: string | null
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

  submittedAt?: string | null
  editingBy?: string | null
  editingByEmail?: string | null
  lastEditedBy?: string | null
  lastEditedAt?: string | null
  approvedBy?: string | null
  approvedAt?: string | null
  rejectedBy?: string | null
  rejectionReason?: string | null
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
