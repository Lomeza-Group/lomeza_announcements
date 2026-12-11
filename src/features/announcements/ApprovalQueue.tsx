import { useState } from 'react'
import { Check, MapPin, Pencil, ShieldCheck, X } from 'lucide-react'
import { formatDateTime } from '../../utils/format'
import { useLocations } from '../locations/locationsContext'
import { useAnnouncements } from './announcementsContext'
import { formatAuthorLine, isAwaitingReview, settle } from './approval'
import { StatusBadge } from './StatusBadge'
import type { Announcement } from './types'

interface ApprovalQueueProps {
  onView: (announcement: Announcement) => void
  onReviewAndEdit: (announcement: Announcement) => void | Promise<void>
}

/**
 * Shown to admins at the top of Manage Announcements.
 * This is the in-app notification: "<name> (<email>) has posted something
 * that needs your approval before it is published."
 */
export function ApprovalQueue({ onView, onReviewAndEdit }: ApprovalQueueProps) {
  const { announcements, approveAnnouncement, rejectAnnouncement } =
    useAnnouncements()
  const { getAudienceLabel } = useLocations()
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const queue = announcements
    .filter(isAwaitingReview)
    .sort(
      (a, b) =>
        new Date(a.submittedAt ?? a.updatedAt).getTime() -
        new Date(b.submittedAt ?? b.updatedAt).getTime(),
    )

  if (queue.length === 0) {
    return null
  }

  const handleApprove = async (id: string) => {
    const result = await settle(approveAnnouncement(id))
    setError(result.success ? null : result.error)
  }

  const handleReject = async (id: string) => {
    const result = await settle(rejectAnnouncement(id, reason))

    if (!result.success) {
      setError(result.error)
      return
    }

    setError(null)
    setRejectingId(null)
    setReason('')
  }

  return (
    <section className="approval-queue" aria-label="Announcements awaiting approval">
      <div className="approval-queue-header">
        <ShieldCheck aria-hidden="true" />
        <div>
          <h2>
            {queue.length === 1
              ? '1 announcement needs your approval'
              : `${queue.length} announcements need your approval`}
          </h2>
          <p>Nothing here is visible to employees until you approve it.</p>
        </div>
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      <div className="approval-queue-list">
        {queue.map((announcement) => (
          <article className="approval-item" key={announcement.id}>
            <div className="approval-item-main">
              <div className="management-row-top">
                <h3>{announcement.title}</h3>
                <StatusBadge status={announcement.status} />
              </div>

              <p className="approval-item-summary">
                <strong>{formatAuthorLine(announcement)}</strong> posted this
                {announcement.submittedAt
                  ? ` on ${formatDateTime(announcement.submittedAt)}`
                  : ''}{' '}
                and it needs your approval before it is published.
              </p>

              <div className="management-row-badges">
                <span className="announcement-category">
                  {announcement.category}
                </span>
                <span className="management-audience">
                  <MapPin aria-hidden="true" />
                  {getAudienceLabel(announcement.targetLocations)}
                </span>
                {announcement.status === 'editing' && (
                  <span className="management-audience">
                    Being edited by {announcement.editingBy ?? 'an admin'}
                  </span>
                )}
              </div>
            </div>

            {rejectingId === announcement.id ? (
              <div className="approval-reject">
                <label htmlFor={`reject-${announcement.id}`}>
                  Why is this being sent back?
                </label>
                <textarea
                  id={`reject-${announcement.id}`}
                  className="editor-textarea"
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Tell the publisher what to change"
                />
                <div className="approval-item-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleReject(announcement.id)}
                  >
                    Send back to publisher
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setRejectingId(null)
                      setReason('')
                      setError(null)
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="approval-item-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onView(announcement)}
                >
                  View
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onReviewAndEdit(announcement)}
                >
                  <Pencil aria-hidden="true" />
                  {announcement.status === 'editing' ? 'Continue editing' : 'Edit'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleApprove(announcement.id)}
                >
                  <Check aria-hidden="true" />
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setRejectingId(announcement.id)
                    setError(null)
                  }}
                >
                  <X aria-hidden="true" />
                  Reject
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
