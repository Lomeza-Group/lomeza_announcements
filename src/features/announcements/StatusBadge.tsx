import type { AnnouncementStatus } from './types'

const STATUS_LABELS: Record<AnnouncementStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  editing: 'Under review',
  rejected: 'Rejected',
  published: 'Published',
  archived: 'Archived',
}

export function StatusBadge({ status }: { status: AnnouncementStatus }) {
  return (
    <span
      className={`announcement-status announcement-status-${status.replace('_', '-')}`}
    >
      {STATUS_LABELS[status]}
    </span>
  )
}