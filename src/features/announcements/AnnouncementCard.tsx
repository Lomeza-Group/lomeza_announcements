import { useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  MapPin,
  Paperclip,
  User,
} from 'lucide-react'
import type { EmployeeProfile } from '../../types/auth'
import { formatDate, getExcerpt, getInitials } from '../../utils/format'
import { canAccessAdministration } from '../../utils/roles'
import { useEmployees } from '../employees/employeesContext'
import { useLocations } from '../locations/locationsContext'
import { AnnouncementCover } from './AnnouncementCover'
import { AnnouncementDetail } from './AnnouncementDetail'
import { AttachmentPreview } from './AttachmentPreview'
import { useAnnouncements } from './announcementsContext'
import type { Announcement } from './types'
import { PRIORITY_LABELS } from './types'

interface AnnouncementCardProps {
  announcement: Announcement
  employee: EmployeeProfile
  expandable?: boolean
}

export function AnnouncementCard({
  announcement,
  employee,
  expandable = false,
}: AnnouncementCardProps) {
  const { acknowledgeAnnouncement, getAcknowledgements } = useAnnouncements()
  const { employees } = useEmployees()
  const { getAudienceLabel } = useLocations()
  const [isExpanded, setIsExpanded] = useState(false)
  const [showAcknowledgements, setShowAcknowledgements] = useState(false)
  const [ackError, setAckError] = useState<string | null>(null)

  const isAuthor = announcement.authorId
    ? announcement.authorId === employee.id
    : announcement.author === employee.full_name
  const isAdmin = canAccessAdministration(employee)
  const isPublished = announcement.status === 'published'
  const requiresAcknowledgement =
    isPublished && announcement.acknowledgementEnabled && !isAuthor
  const ackRecord = getAcknowledgements(announcement.id).find(
    (item) => item.employee_id === employee.id,
  )
  const acknowledged = requiresAcknowledgement && Boolean(ackRecord)
  const canViewAcknowledgements =
    isPublished &&
    announcement.acknowledgementEnabled &&
    (isAdmin || isAuthor)
  const acknowledgedEmployees = canViewAcknowledgements
    ? getAcknowledgements(announcement.id)
        .filter(
          (record) =>
            !isAuthor || record.employee_id !== employee.id,
        )
        .map((record) => {
          const acknowledgedEmployee = employees.find(
            (candidate) => candidate.id === record.employee_id,
          )

          return acknowledgedEmployee
            ? {
                employee: acknowledgedEmployee,
                firstOpenedAt: record.first_opened_at,
              }
            : null
        })
        .filter(
          (
            entry,
          ): entry is {
            employee: (typeof employees)[number]
            firstOpenedAt: string
          } => Boolean(entry),
        )
        .sort(
          (a, b) =>
            new Date(b.firstOpenedAt).getTime() -
            new Date(a.firstOpenedAt).getTime(),
        )
    : []
  const visibleAcknowledgedEmployees = acknowledgedEmployees.slice(0, 3)
  const extraAcknowledgementCount = Math.max(
    acknowledgedEmployees.length - visibleAcknowledgedEmployees.length,
    0,
  )
  const hasCover = Boolean(announcement.coverImagePreviewUrl)
  const panelId = `announcement-panel-${announcement.id}`

  const openAnnouncement = async () => {
    setIsExpanded(true)

    if (!requiresAcknowledgement || acknowledged) {
      return
    }

    const result = await acknowledgeAnnouncement(announcement.id)

    if (!result.success) {
      setAckError(result.error)
    } else {
      setAckError(null)
    }
  }

  const toggleExpanded = () => {
    if (isExpanded) {
      setIsExpanded(false)
      return
    }

    void openAnnouncement()
  }

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (!expandable || isExpanded) {
      return
    }

    const target = event.target as HTMLElement

    if (target.closest('button, a, input, select, textarea, label')) {
      return
    }

    void openAnnouncement()
  }

  const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!expandable || isExpanded || event.target !== event.currentTarget) {
      return
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      void openAnnouncement()
    }
  }

  const retryAcknowledgement = async () => {
    const result = await acknowledgeAnnouncement(announcement.id)

    if (result.success) {
      setAckError(null)
    } else {
      setAckError(result.error)
    }
  }

  return (
    <article
      className={`announcement-card${
        announcement.priority === 'urgent' ? ' is-urgent' : ''
      }${isExpanded ? ' is-expanded' : ''}${hasCover ? ' has-cover' : ''}${
        expandable ? ' is-clickable' : ''
      }`}
      role={expandable ? 'button' : undefined}
      tabIndex={expandable ? 0 : undefined}
      aria-expanded={expandable ? isExpanded : undefined}
      aria-controls={expandable && isExpanded ? panelId : undefined}
      onClick={expandable ? handleCardClick : undefined}
      onKeyDown={expandable ? handleCardKeyDown : undefined}
    >
      {hasCover && (
        <AnnouncementCover
          category={announcement.category}
          coverImagePreviewUrl={announcement.coverImagePreviewUrl}
          coverImageAlt={announcement.coverImageAlt}
          variant="card"
        />
      )}

      <div className="announcement-card-top">
        <span className="announcement-category">{announcement.category}</span>
        <div className="announcement-card-top-right">
          {!announcement.read && <span className="unread-pill">New</span>}
          <span className={`priority-badge priority-${announcement.priority}`}>
            {PRIORITY_LABELS[announcement.priority]}
          </span>
        </div>
      </div>

      <h3 className="announcement-title">{announcement.title}</h3>
      <p className="announcement-excerpt">{getExcerpt(announcement.content)}</p>

      <div className="announcement-meta">
        <span>
          <User aria-hidden="true" />
          {announcement.author}
        </span>
        <span>
          <CalendarDays aria-hidden="true" />
          {formatDate(announcement.publishedAt ?? announcement.updatedAt)}
        </span>
        <span>
          <MapPin aria-hidden="true" />
          {getAudienceLabel(announcement.targetLocations)}
        </span>
        {announcement.attachments.length > 0 && (
          <span className="attachment-indicator">
            <Paperclip aria-hidden="true" />
            {announcement.attachments.length}
          </span>
        )}
        {acknowledgedEmployees.length > 0 && (
          <button
            type="button"
            className="ack-avatars"
            onClick={() => setShowAcknowledgements(true)}
            aria-label={`View all ${acknowledgedEmployees.length} acknowledgements`}
          >
            <span className="ack-avatars-label">Acknowledged by</span>
            <span className="ack-avatar-stack" aria-hidden="true">
              {visibleAcknowledgedEmployees.map(({ employee: person }) => (
                <span
                  key={person.id}
                  className="ack-avatar"
                  title={person.full_name}
                >
                  {getInitials(person.full_name)}
                </span>
              ))}
            </span>
            {extraAcknowledgementCount > 0 && (
              <span className="ack-avatar-more">
                +{extraAcknowledgementCount} more
              </span>
            )}
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="announcement-expanded" id={panelId}>
          <p className="announcement-full-content">{announcement.content}</p>

          {announcement.attachments.length > 0 && (
            <AttachmentPreview attachments={announcement.attachments} />
          )}

          {ackError && (
            <div className="inline-ack-error" role="alert">
              <span>{ackError}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void retryAcknowledgement()}
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {expandable && (
        <div className="announcement-footer">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={toggleExpanded}
            aria-expanded={isExpanded}
            aria-controls={isExpanded ? panelId : undefined}
          >
            {isExpanded ? 'See Less' : 'See More'}
            {isExpanded ? (
              <ChevronUp aria-hidden="true" />
            ) : (
              <ChevronDown aria-hidden="true" />
            )}
          </button>
        </div>
      )}

      {showAcknowledgements && (
        <AnnouncementDetail
          announcement={announcement}
          employee={employee}
          onClose={() => setShowAcknowledgements(false)}
        />
      )}
    </article>
  )
}
