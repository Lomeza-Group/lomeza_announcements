import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  Ban,
  Check,
  ClipboardCheck,
  Eye,
  Inbox,
  MapPin,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldX,
  Undo2,
  X,
  XCircle,
} from 'lucide-react'
import { PlaceholderPage } from '../../components/layout/PlaceholderPage'
import type { EmployeeProfile } from '../../types/auth'
import { formatDate } from '../../utils/format'
import {
  canApproveAnnouncements,
  canManageAnnouncements,
} from '../../utils/roles'
import { useLocations } from '../locations/locationsContext'
import { AnnouncementCover } from './AnnouncementCover'
import { AnnouncementDetail } from './AnnouncementDetail'
import { AnnouncementEditor } from './AnnouncementEditor'
import { useAnnouncements } from './announcementsContext'
import { StatusBadge } from './StatusBadge'
import type { Announcement, AnnouncementPriority, AnnouncementStatus } from './types'
import { PRIORITIES, PRIORITY_LABELS } from './types'

type EditorState =
  | { type: 'create' }
  | { type: 'edit'; announcement: Announcement }
  | null

const STATUS_FILTERS: ('all' | AnnouncementStatus)[] = [
  'all',
  'pending_approval',
  'editing',
  'rejected',
  'draft',
  'published',
  'archived',
]

const STATUS_LABELS: Record<AnnouncementStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  editing: 'Under review',
  rejected: 'Declined',
  published: 'Published',
  archived: 'Archived',
}

export function AnnouncementManagement({
  employee,
}: {
  employee: EmployeeProfile
}) {
  const {
    announcements,
    publishAnnouncement,
    archiveAnnouncement,
    returnToDraft,
    submitForApproval,
    withdrawSubmission,
    startAnnouncementReview,
    approveAnnouncement,
    rejectAnnouncement,
    discardAnnouncement,
  } = useAnnouncements()
  const { getAudienceLabel } = useLocations()
  const isAdmin = canApproveAnnouncements(employee)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<
    'all' | AnnouncementStatus
  >('all')
  const [priority, setPriority] = useState<'all' | AnnouncementPriority>('all')
  const [editor, setEditor] = useState<EditorState>(null)
  const [viewing, setViewing] = useState<Announcement | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [declining, setDeclining] = useState<Announcement | null>(null)
  const [declineReason, setDeclineReason] = useState('')
  const [declineError, setDeclineError] = useState<string | null>(null)

  useEffect(() => {
    if (!statusError) {
      return
    }

    const timer = window.setTimeout(() => {
      setStatusError(null)
    }, 7000)

    return () => window.clearTimeout(timer)
  }, [statusError])

  const handleStatusChange = async (
    action: (id: string) => Promise<{ success: boolean; error: string | null }>,
    announcementId: string,
  ) => {
    setStatusError(null)
    const result = await action(announcementId)

    if (!result.success) {
      setStatusError(result.error ?? 'Unable to update the announcement.')
    }
  }

  const isAuthorOf = (announcement: Announcement) =>
    announcement.authorId
      ? announcement.authorId === employee.id
      : announcement.author === employee.full_name

  const openDecline = (announcement: Announcement) => {
    setDeclining(announcement)
    setDeclineReason('')
    setDeclineError(null)
  }

  const handleDecline = async () => {
    if (!declining) {
      return
    }

    if (!declineReason.trim()) {
      setDeclineError('A reason is required when declining an announcement.')
      return
    }

    setDeclineError(null)
    const result = await rejectAnnouncement(
      declining.id,
      declineReason.trim(),
    )

    if (!result.success) {
      setDeclineError(result.error ?? 'Unable to decline this announcement.')
      return
    }

    setDeclining(null)
    setDeclineReason('')
  }

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()

    return announcements
      .filter((announcement) => {
        const isAuthor = announcement.authorId
          ? announcement.authorId === employee.id
          : announcement.author === employee.full_name

        return (
          isAuthor ||
          !announcement.excludedEmployeeIds.includes(employee.id)
        )
      })
      .filter(
        (announcement) =>
          statusFilter === 'all' || announcement.status === statusFilter,
      )
      .filter(
        (announcement) =>
          priority === 'all' || announcement.priority === priority,
      )
      .filter(
        (announcement) =>
          normalized === '' ||
          `${announcement.title} ${announcement.content}`
            .toLowerCase()
            .includes(normalized),
      )
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
  }, [announcements, employee.full_name, employee.id, query, statusFilter, priority])

  if (!canManageAnnouncements(employee)) {
    return (
      <PlaceholderPage
        icon={ShieldX}
        title="Access restricted"
        description="You do not have permission to manage announcements."
      />
    )
  }

  if (editor?.type === 'create') {
    return (
      <AnnouncementEditor
        employee={employee}
        onCancel={() => setEditor(null)}
        onSaved={() => setEditor(null)}
      />
    )
  }

  if (editor?.type === 'edit') {
    return (
      <AnnouncementEditor
        employee={employee}
        initial={editor.announcement}
        onCancel={() => setEditor(null)}
        onSaved={() => setEditor(null)}
      />
    )
  }

  const publishedCount = announcements.filter(
    (announcement) => announcement.status === 'published',
  ).length
  const draftsCount = announcements.filter(
    (announcement) => announcement.status === 'draft',
  ).length
  const pendingCount = announcements.filter(
    (announcement) => announcement.status === 'pending_approval',
  ).length
  const editingCount = announcements.filter(
    (announcement) => announcement.status === 'editing',
  ).length
  const rejectedCount = announcements.filter(
    (announcement) => announcement.status === 'rejected',
  ).length
  const archivedCount = announcements.filter(
    (announcement) => announcement.status === 'archived',
  ).length

  return (
    <div>
      <div className="management-header">
        <div>
          <h1>Manage Announcements</h1>
          <p>Create, review, approve and archive company announcements.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setEditor({ type: 'create' })}
        >
          <Plus aria-hidden="true" />
          Create Announcement
        </button>
      </div>

      {statusError && (
        <div className="action-banner" role="alert" aria-live="assertive">
          <AlertTriangle
            className="action-banner-icon"
            aria-hidden="true"
          />
          <span className="action-banner-message">{statusError}</span>
          <button
            type="button"
            className="action-banner-close"
            onClick={() => setStatusError(null)}
            aria-label="Dismiss message"
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="management-summary">
        <div className="management-summary-item">
          <span className="management-summary-value">{publishedCount}</span>
          <span className="management-summary-label">Published</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{draftsCount}</span>
          <span className="management-summary-label">Drafts</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{pendingCount}</span>
          <span className="management-summary-label">Pending</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{editingCount}</span>
          <span className="management-summary-label">Reviewing</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{rejectedCount}</span>
          <span className="management-summary-label">Declined</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{archivedCount}</span>
          <span className="management-summary-label">Archived</span>
        </div>
      </div>

      <div className="feed-toolbar">
        <div className="feed-search">
          <Search className="search-icon" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search announcements"
            aria-label="Search announcements"
          />
        </div>

        <div className="filter-group">
          <span className="filter-label">Status</span>
          <div className="filter-chips">
            {STATUS_FILTERS.map((value) => (
              <button
                key={value}
                type="button"
                className={`filter-chip${
                  statusFilter === value ? ' is-active' : ''
                }`}
                onClick={() => setStatusFilter(value)}
              >
                {value === 'all' ? 'All' : STATUS_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="filter-group filter-group-category">
        <span className="filter-label">Priority</span>
        <div className="filter-chips">
          {['all', ...PRIORITIES].map((value) => (
            <button
              key={value}
              type="button"
              className={`filter-chip${priority === value ? ' is-active' : ''}`}
              onClick={() =>
                setPriority(value as 'all' | AnnouncementPriority)
              }
            >
              {value === 'all'
                ? 'All'
                : PRIORITY_LABELS[value as AnnouncementPriority]}
            </button>
          ))}
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="management-list">
          {filtered.map((announcement) => (
            <article className="management-row" key={announcement.id}>
              <div className="management-row-main">
                <div className="management-row-with-thumb">
                  <AnnouncementCover
                    variant="thumb"
                    category={announcement.category}
                    coverImagePreviewUrl={announcement.coverImagePreviewUrl}
                    coverImageAlt={announcement.coverImageAlt}
                  />

                  <div className="management-row-content">
                    <div className="management-row-top">
                      <h3>{announcement.title}</h3>
                      <StatusBadge status={announcement.status} />
                    </div>

                    <div className="management-row-badges">
                      <span className="announcement-category">
                        {announcement.category}
                      </span>
                      <span
                        className={`priority-badge priority-${announcement.priority}`}
                      >
                        {PRIORITY_LABELS[announcement.priority]}
                      </span>
                      <span className="management-audience">
                        <MapPin aria-hidden="true" />
                        {getAudienceLabel(announcement.targetLocations)}
                      </span>
                      {announcement.attachments.length > 0 && (
                        <span className="management-audience">
                          <Paperclip aria-hidden="true" />
                          {announcement.attachments.length}{' '}
                          {announcement.attachments.length === 1
                            ? 'attachment'
                            : 'attachments'}
                        </span>
                      )}
                    </div>

                    <div className="management-row-meta">
                      <span>
                        Published:{' '}
                        {announcement.publishedAt
                          ? formatDate(announcement.publishedAt)
                          : 'Not published'}
                      </span>
                      <span>Updated: {formatDate(announcement.updatedAt)}</span>
                    </div>

                    {announcement.status === 'pending_approval' &&
                      announcement.submittedAt && (
                        <p className="management-note">
                          Submitted for approval{' '}
                          {formatDate(announcement.submittedAt)}.
                        </p>
                      )}

                    {announcement.status === 'editing' &&
                      announcement.editingBy && (
                        <p className="management-note">
                          Under review by {announcement.editingBy}. The
                          publisher can no longer withdraw it.
                        </p>
                      )}

                    {announcement.status === 'rejected' &&
                      announcement.rejectionReason && (
                        <p className="management-rejection">
                          <strong>Declined:</strong>{' '}
                          {announcement.rejectionReason}
                        </p>
                      )}
                  </div>
                </div>
              </div>

              <div className="management-row-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setViewing(announcement)}
                >
                  <Eye aria-hidden="true" />
                  View
                </button>

                {(() => {
                  const author = isAuthorOf(announcement)
                  const canEdit =
                    (author &&
                      ['draft', 'rejected'].includes(announcement.status)) ||
                    (isAdmin &&
                      ['editing', 'published'].includes(announcement.status))

                  return (
                    <>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setEditor({ type: 'edit', announcement })
                          }
                        >
                          <Pencil aria-hidden="true" />
                          Edit
                        </button>
                      )}

                      {isAdmin &&
                        author &&
                        announcement.status === 'draft' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                publishAnnouncement,
                                announcement.id,
                              )
                            }
                          >
                            <Send aria-hidden="true" />
                            Publish
                          </button>
                        )}

                      {!isAdmin &&
                        author &&
                        ['draft', 'rejected'].includes(
                          announcement.status,
                        ) && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                submitForApproval,
                                announcement.id,
                              )
                            }
                          >
                            <Send aria-hidden="true" />
                            Send for Approval
                          </button>
                        )}

                      {!isAdmin &&
                        author &&
                        ['draft', 'rejected'].includes(
                          announcement.status,
                        ) && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                discardAnnouncement,
                                announcement.id,
                              )
                            }
                          >
                            <Ban aria-hidden="true" />
                            Don't post
                          </button>
                        )}

                      {!isAdmin &&
                        author &&
                        announcement.status === 'pending_approval' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                withdrawSubmission,
                                announcement.id,
                              )
                            }
                          >
                            <Undo2 aria-hidden="true" />
                            Withdraw
                          </button>
                        )}

                      {isAdmin &&
                        announcement.status === 'pending_approval' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                startAnnouncementReview,
                                announcement.id,
                              )
                            }
                          >
                            <ClipboardCheck aria-hidden="true" />
                            Review
                          </button>
                        )}

                      {isAdmin &&
                        announcement.status === 'editing' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                void handleStatusChange(
                                  approveAnnouncement,
                                  announcement.id,
                                )
                              }
                            >
                              <Check aria-hidden="true" />
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => openDecline(announcement)}
                            >
                              <XCircle aria-hidden="true" />
                              Decline
                            </button>
                          </>
                        )}

                      {isAdmin &&
                        announcement.status === 'published' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                archiveAnnouncement,
                                announcement.id,
                              )
                            }
                          >
                            <Archive aria-hidden="true" />
                            Archive
                          </button>
                        )}

                      {isAdmin &&
                        announcement.status === 'archived' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              void handleStatusChange(
                                returnToDraft,
                                announcement.id,
                              )
                            }
                          >
                            <RotateCcw aria-hidden="true" />
                            Return to draft
                          </button>
                        )}
                    </>
                  )
                })()}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="feed-empty">
          <Inbox aria-hidden="true" />
          <h2>No announcements found</h2>
          <p>Try adjusting your search or filters.</p>
        </div>
      )}

      <AnnouncementDetail
        announcement={viewing}
        employee={employee}
        onClose={() => setViewing(null)}
      />

      {declining && (
        <div
          className="modal-overlay"
          onClick={() => setDeclining(null)}
        >
          <div
            className="modal-card modal-card-form"
            role="dialog"
            aria-modal="true"
            aria-label="Decline announcement"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">Decline announcement</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setDeclining(null)}
                aria-label="Close"
              >
                <XCircle aria-hidden="true" />
              </button>
            </div>

            <p className="auth-help">
              Declining <strong>{declining.title}</strong> will return it to
              the publisher. They can edit it and resubmit it for approval, or
              choose not to post it.
            </p>

            <div className="form-field">
              <label htmlFor="decline-reason">
                Reason for declining (required)
              </label>
              <textarea
                id="decline-reason"
                className="editor-textarea"
                value={declineReason}
                onChange={(event) => {
                  setDeclineReason(event.target.value)
                  setDeclineError(null)
                }}
                rows={4}
                placeholder="Explain what needs to change, or why this should not be posted."
              />
            </div>

            {declineError && (
              <div className="alert alert-error" role="alert">
                {declineError}
              </div>
            )}

            <div className="editor-actions">
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleDecline()}
              >
                <XCircle aria-hidden="true" />
                Decline and return to publisher
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeclining(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
