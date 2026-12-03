export type NoticeboardPriority = 'low' | 'normal' | 'high' | 'urgent'

export interface NoticeboardLocation {
  id: string
  name: string
  code: string
  parent_id: string | null
}

export interface NoticeboardAnnouncement {
  id: string
  title: string
  content: string
  category: string
  priority: NoticeboardPriority
  publishedAt: string | null
  expiresAt: string | null
  authorName: string | null
  targetLocationIds: Array<string | null>
}

export type NoticeboardConnectionState =
  | 'connecting'
  | 'live'
  | 'reconnecting'
