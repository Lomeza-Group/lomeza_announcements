import type { AnnouncementStatus } from './types'

const STATUS_LABELS: Record<AnnouncementStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Pending Approval',
  editing: 'Under Review',
  rejected: 'Declined',
  published: 'Published',
  archived: 'Archived',
}

export function StatusBadge({ status }: { status: AnnouncementStatus }) {
  return (
    <span className={`announcement-status announcement-status-${status}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}
