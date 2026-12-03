import { useEffect, useRef } from 'react'
import { CalendarDays, UserRound } from 'lucide-react'
import {
  formatNoticeboardDate,
  NOTICEBOARD_PRIORITY_LABELS,
} from './noticeboardConfig'
import type { NoticeboardAnnouncement } from './types'

interface NoticeboardSlideProps {
  announcement: NoticeboardAnnouncement
  durationMs: number
  paused: boolean
}

function densityClass(content: string): string {
  if (content.length > 1800) {
    return 'is-dense'
  }

  if (content.length > 900) {
    return 'is-compact'
  }

  return ''
}

export function NoticeboardSlide({
  announcement,
  durationMs,
  paused,
}: NoticeboardSlideProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)

  useEffect(() => {
    pausedRef.current = paused

    const content = contentRef.current

    if (content) {
      content.style.animationPlayState = paused ? 'paused' : 'running'
    }
  }, [paused])

  useEffect(() => {
    const viewport = viewportRef.current
    const content = contentRef.current

    if (!viewport || !content) {
      return
    }

    const overflow = Math.max(0, content.scrollHeight - viewport.clientHeight)

    content.style.setProperty(
      '--noticeboard-scroll-distance',
      `${-overflow}px`,
    )
    content.style.setProperty(
      '--noticeboard-scroll-duration',
      `${Math.max(4000, durationMs - 3000)}ms`,
    )

    content.classList.remove('is-auto-scrolling')

    if (overflow > 0) {
      void content.offsetWidth
      content.classList.add('is-auto-scrolling')
    }

    content.style.animationPlayState = pausedRef.current
      ? 'paused'
      : 'running'
  }, [announcement.id, announcement.content, durationMs])

  return (
    <article
      className={`noticeboard-slide priority-${announcement.priority}`}
    >
      <div className="noticeboard-slide-top">
        <span className="noticeboard-badge">
          {NOTICEBOARD_PRIORITY_LABELS[announcement.priority]}
        </span>
        <span className="noticeboard-category">{announcement.category}</span>
      </div>

      <div className="noticeboard-slide-body">
        <h2 className="noticeboard-slide-title">{announcement.title}</h2>

        <div className="noticeboard-slide-meta">
          <span>
            <CalendarDays size={22} aria-hidden="true" />
            {formatNoticeboardDate(announcement.publishedAt)}
          </span>
          <span>
            <UserRound size={22} aria-hidden="true" />
            {announcement.authorName ?? 'Lomeza Mining Services'}
          </span>
        </div>

        <div className="noticeboard-slide-viewport" ref={viewportRef}>
          <div
            className={`noticeboard-slide-content ${densityClass(announcement.content)}`}
            ref={contentRef}
          >
            {announcement.content}
          </div>
        </div>
      </div>
    </article>
  )
}
