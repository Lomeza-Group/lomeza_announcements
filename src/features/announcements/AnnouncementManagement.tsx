import { useMemo, useState } from 'react'
import {
  Archive,
  Eye,
  Inbox,
  Lock,
  MapPin,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldX,
  Undo2,
} from 'lucide-react'
import { PlaceholderPage } from '../../components/layout/PlaceholderPage'
import type { EmployeeProfile } from '../../types/auth'
import { formatDate, formatDateTime } from '../../utils/format'
import {
  canApproveAnnouncements,
  canManageAnnouncements,
} from '../../utils/roles'
import { useLocations } from '../locations/locationsContext'
import { AnnouncementCover } from './AnnouncementCover'
import { AnnouncementDetail } from './AnnouncementDetail'
import { AnnouncementEditor } from './AnnouncementEditor'
import { useAnnouncements } from './announcementsContext'
import { ApprovalQueue } from './ApprovalQueue'
import { formatAuthorLine, isAnnouncementAuthor, settle } from './approval'
import { StatusBadge } from './StatusBadge'
import type {
  Announcement,
  AnnouncementPriority,
  AnnouncementStatus,
} from './types'
import { CATEGORIES, PRIORITIES, PRIORITY_LABELS } from './types'

type EditorState =
  | { type: 'create' }
  | { type: 'edit'; announcement: Announcement }
  | null

const STATUS_FILTERS: ('all' | AnnouncementStatus)[] = [
  'all',
  'draft',
  'pending_approval',
  'editing',
  'rejected',
  'published',
  'archived',
]

const STATUS_FILTER_LABELS: Record<'all' | AnnouncementStatus, string> = {
  all: 'All',
  draft: 'Draft',
  pending_approval: 'Pending approval',
  editing: 'Under review',
  rejected: 'Rejected',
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
    startEditing,
  } = useAnnouncements()
  const { getAudienceLabel } = useLocations()
  const isApprover = canApproveAnnouncements(employee)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<
    'all' | AnnouncementStatus
  >('all')
  const [category, setCategory] = useState('All')
  const [priority, setPriority] = useState<'all' | AnnouncementPriority>('all')
  const [editor, setEditor] = useState<EditorState>(null)
  const [viewing, setViewing] = useState<Announcement | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)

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

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()

    return announcements
      .filter(
        (announcement) =>
          statusFilter === 'all' || announcement.status === statusFilter,
      )
      .filter(
        (announcement) =>
          category === 'All' || announcement.category === category,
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
  }, [announcements, query, statusFilter, category, priority])

  if (!canManageAnnouncements(employee)) {
    return (
      <PlaceholderPage
        icon={ShieldX}
        title="Access restricted"
        description="You do not have permission to manage announcements."
      />
    )
  }

  const reviewAndEdit = async (announcement: Announcement) => {
    setActionError(null)

    if (announcement.status === 'pending_approval') {
      const result = await settle(startEditing(announcement.id))

      if (!result.success) {
        setActionError(result.error)
        return
      }
    }

    setEditor({
      type: 'edit',
      announcement:
        announcement.status === 'pending_approval'
          ? {
              ...announcement,
              status: 'editing',
              editingBy: employee.full_name,
            }
          : announcement,
    })
  }

  const runAction = async (
    action: () => Parameters<typeof settle>[0],
  ) => {
    setActionError(null)
    const result = await settle(action())
    setActionError(result.success ? null : result.error)
  }

  const handleSubmitForApproval = (id: string) =>
    runAction(() => submitForApproval(id))

  const handleWithdraw = (id: string) =>
    runAction(() => withdrawSubmission(id))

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

  const countOf = (...statuses: AnnouncementStatus[]) =>
    announcements.filter((announcement) =>
      statuses.includes(announcement.status),
    ).length

  return (
    <div>
      <div className="management-header">
        <div>
          <h1>Manage Announcements</h1>
          <p>
            {isApprover
              ? 'Create, review, publish and archive company announcements.'
              : 'Create announcements and send them to an admin for approval before they are published.'}
          </p>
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
        <div className="alert alert-error" role="alert">
          {statusError}
        </div>
      )}

      <div className="management-summary">
        <div className="management-summary-item">
          <span className="management-summary-value">{countOf('published')}</span>
          <span className="management-summary-label">Published</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{countOf('draft')}</span>
          <span className="management-summary-label">Drafts</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">
            {countOf('pending_approval', 'editing')}
          </span>
          <span className="management-summary-label">Awaiting approval</span>
        </div>
        <div className="management-summary-item">
          <span className="management-summary-value">{countOf('archived')}</span>
          <span className="management-summary-label">Archived</span>
        </div>
      </div>

      {actionError && (
        <p className="field-error" role="alert">
          {actionError}
        </p>
      )}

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
                {STATUS_FILTER_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="filter-group filter-group-category">
        <span className="filter-label">Category</span>
        <div className="filter-chips">
          {['All', ...CATEGORIES].map((value) => (
            <button
              key={value}
              type="button"
              className={`filter-chip${category === value ? ' is-active' : ''}`}
              onClick={() => setCategory(value)}
            >
              {value}
            </button>
          ))}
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
          {filtered.map((announcement) => {
            const owner = isAnnouncementAuthor(announcement, employee)
            const status = announcement.status

            return (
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
                        <StatusBadge status={status} />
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
                        <span>Published by: {formatAuthorLine(announcement)}</span>
                        {announcement.lastEditedBy && (
                          <span className="edited-by-note">
                            Edited by {announcement.lastEditedBy}
                            {announcement.lastEditedAt
                              ? ` on ${formatDateTime(announcement.lastEditedAt)}`
                              : ''}
                          </span>
                        )}
                        <span>
                          Published:{' '}
                          {announcement.publishedAt
                            ? formatDate(announcement.publishedAt)
                            : 'Not published'}
                        </span>
                        <span>Updated: {formatDate(announcement.updatedAt)}</span>
                      </div>

                      {status === 'rejected' && announcement.rejectionReason && (
                        <p className="rejection-note">
                          Sent back by {announcement.rejectedBy ?? 'an admin'}:{' '}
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

                  {/* Draft: publisher sends for approval, admin publishes directly */}
                  {status === 'draft' && (owner || isApprover) && (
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

                {announcement.status === 'draft' && (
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

                  {status === 'draft' && !isApprover && owner && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleSubmitForApproval(announcement.id)}
                    >
                      <Send aria-hidden="true" />
                      Send for approval
                    </button>
                  )}

                  {/* Pending: publisher can still pull it back */}
                  {status === 'pending_approval' && owner && !isApprover && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleWithdraw(announcement.id)}
                    >
                      <Undo2 aria-hidden="true" />
                      Withdraw
                    </button>
                  )}

                  {/* Under review: locked for the publisher */}
                  {status === 'editing' && !isApprover && owner && (
                    <span className="management-audience">
                      <Lock aria-hidden="true" />
                      Locked while an admin edits
                    </span>
                  )}

                  {(status === 'pending_approval' || status === 'editing') &&
                    isApprover && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => reviewAndEdit(announcement)}
                      >
                        <Pencil aria-hidden="true" />
                        {status === 'editing' ? 'Continue editing' : 'Edit'}
                      </button>
                    )}

                  {/* Rejected: publisher revises and resubmits */}
                  {status === 'rejected' && (owner || isApprover) && (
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

                  {status === 'rejected' && owner && !isApprover && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleSubmitForApproval(announcement.id)}
                    >
                      <Send aria-hidden="true" />
                      Send for approval
                    </button>
                  )}

                  {/* Published: only an admin can change live content */}
                  {status === 'published' && isApprover && (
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

                {announcement.status === 'published' && (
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

                {announcement.status === 'archived' && (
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
    </div>
  )
}
