import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Loader2,
  LogOut,
  MapPin,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  formatNoticeboardHeaderDate,
  formatNoticeboardTime,
  getAppBaseUrl,
  getNoticeboardDuration,
} from './noticeboardConfig'
import { NoticeboardSlide } from './NoticeboardSlide'
import { useNoticeboardData } from './useNoticeboardData'
import type {
  NoticeboardAnnouncement,
  NoticeboardConnectionState,
} from './types'

const CONNECTION_LABELS: Record<NoticeboardConnectionState, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
}

function NoticeboardLoading() {
  return (
    <div className="noticeboard-state" role="status" aria-live="polite">
      <Loader2 className="spin" size={56} aria-hidden="true" />
      <h2>Loading announcements</h2>
      <p>Fetching the latest notices for this display.</p>
    </div>
  )
}

function NoticeboardError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void | Promise<void>
}) {
  return (
    <div className="noticeboard-state" role="alert">
      <AlertTriangle size={56} aria-hidden="true" />
      <h2>Noticeboard unavailable</h2>
      <p>{message}</p>
      <button
        type="button"
        className="noticeboard-retry"
        onClick={() => void onRetry()}
      >
        <RotateCw size={18} aria-hidden="true" />
        Try again
      </button>
    </div>
  )
}

function NoticeboardEmpty({ locationName }: { locationName: string }) {
  return (
    <div className="noticeboard-state">
      <Inbox size={64} aria-hidden="true" />
      <h2>No announcements to display</h2>
      <p>
        There are no active announcements for {locationName} right now. New
        notices will appear here automatically.
      </p>
    </div>
  )
}

interface NoticeboardProps {
  locationId: string
  initialLocationName?: string
}

export function Noticeboard({
  locationId,
  initialLocationName,
}: NoticeboardProps) {
  const { logout } = useAuth()
  const {
    announcements,
    locationName,
    isLoading,
    error,
    connectionWarning,
    refresh,
  } = useNoticeboardData(locationId, initialLocationName)

  const [now, setNow] = useState(() => new Date())
  const [paused, setPaused] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [cycleKey, setCycleKey] = useState(0)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const activeAnnouncements = useMemo(
    () =>
      announcements.filter(
        (announcement) =>
          !announcement.expiresAt ||
          new Date(announcement.expiresAt).getTime() > now.getTime(),
      ),
    [announcements, now],
  )

  const current =
    activeAnnouncements.find(
      (announcement) => announcement.id === currentId,
    ) ??
    activeAnnouncements[0] ??
    null

  const count = activeAnnouncements.length
  const duration = current ? getNoticeboardDuration(current) : 0
  const currentIndex = current
    ? activeAnnouncements.findIndex(
        (announcement) => announcement.id === current.id,
      )
    : -1

  const activeRef = useRef<NoticeboardAnnouncement[]>(activeAnnouncements)
  const currentRef = useRef<string | null>(current?.id ?? null)

  useEffect(() => {
    activeRef.current = activeAnnouncements
    currentRef.current = current?.id ?? null
  })

  const advance = useCallback((offset: number) => {
    const list = activeRef.current

    if (list.length <= 1) {
      return
    }

    const index = currentRef.current
      ? list.findIndex(
          (announcement) => announcement.id === currentRef.current,
        )
      : -1
    const base = index >= 0 ? index : 0
    const next = list[(base + offset + list.length) % list.length]

    if (next) {
      setCurrentId(next.id)
      setCycleKey((value) => value + 1)
    }
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(new Date())
    }, 1000)

    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    const previousTitle = document.title
    document.title = 'Lomeza Noticeboard'

    document.body.classList.add('noticeboard-mode')

    return () => {
      document.title = previousTitle
      document.body.classList.remove('noticeboard-mode')
    }
  }, [])

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)

    return () => {
      document.removeEventListener(
        'fullscreenchange',
        handleFullscreenChange,
      )
    }
  }, [])

  useEffect(() => {
    if (!current?.id || paused || count <= 1) {
      return
    }

    const timer = window.setTimeout(() => {
      advance(1)
    }, duration)

    return () => window.clearTimeout(timer)
  }, [current?.id, paused, count, duration, cycleKey, advance])

  const togglePause = () => {
    setPaused((value) => !value)
    setCycleKey((value) => value + 1)
  }

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      return
    }
  }

  const handleSignOut = async () => {
    if (isSigningOut) {
      return
    }

    setIsSigningOut(true)
    setLogoutError(null)

    const previousUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    window.history.replaceState(null, '', getAppBaseUrl())

    const error = await logout()

    if (error) {
      window.history.replaceState(null, '', previousUrl)
      setLogoutError(error)
      setIsSigningOut(false)
    }
  }

  const connectionState: NoticeboardConnectionState = isLoading
    ? 'connecting'
    : connectionWarning || error
      ? 'reconnecting'
      : 'live'

  const progressKey = `${current?.id ?? 'none'}-${duration}-${count}-${cycleKey}`

  return (
    <div className="noticeboard-screen">
      <header className="noticeboard-header">
        <div className="noticeboard-brand">
          <div className="noticeboard-brand-mark" aria-hidden="true">
            <ShieldCheck size={40} strokeWidth={1.6} />
          </div>
          <div className="noticeboard-brand-text">
            <span className="noticeboard-brand-name">LOMEZA</span>
            <span className="noticeboard-brand-subtitle">
              Mining Services
            </span>
          </div>
        </div>

        <div className="noticeboard-heading">
          <h1>Company Noticeboard</h1>
          <span className="noticeboard-location">
            <MapPin size={20} aria-hidden="true" />
            {locationName}
          </span>
        </div>

        <div className="noticeboard-header-meta">
          <div className="noticeboard-clock">
            <span className="noticeboard-date">
              {formatNoticeboardHeaderDate(now)}
            </span>
            <span className="noticeboard-time">
              {formatNoticeboardTime(now)}
            </span>
          </div>
          <span
            className={`noticeboard-status is-${connectionState}`}
            aria-live="polite"
          >
            <span className="noticeboard-status-dot" aria-hidden="true" />
            {CONNECTION_LABELS[connectionState]}
          </span>
        </div>
      </header>

      <main className="noticeboard-stage">
        {isLoading && count === 0 ? (
          <NoticeboardLoading />
        ) : error && count === 0 ? (
          <NoticeboardError message={error} onRetry={refresh} />
        ) : current ? (
          <NoticeboardSlide
            key={current.id}
            announcement={current}
            durationMs={duration}
            paused={paused}
          />
        ) : (
          <NoticeboardEmpty locationName={locationName} />
        )}
      </main>

      <footer className="noticeboard-controls">
        <div className="noticeboard-progress" aria-hidden="true">
          {count > 1 ? (
            <span
              key={progressKey}
              className="noticeboard-progress-bar"
              style={{
                animationDuration: `${duration}ms`,
                animationPlayState: paused ? 'paused' : 'running',
              }}
            />
          ) : (
            <span className="noticeboard-progress-bar is-static" />
          )}
        </div>

        <div className="noticeboard-control-row">
          <span className="noticeboard-counter">
            {current ? `${currentIndex + 1} / ${count}` : `0 / ${count}`}
          </span>

          <div className="noticeboard-buttons">
            <button
              type="button"
              className="noticeboard-control-button"
              onClick={() => advance(-1)}
              disabled={count <= 1}
              aria-label="Previous announcement"
            >
              <ChevronLeft size={24} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="noticeboard-control-button"
              onClick={togglePause}
              disabled={count <= 1}
              aria-label={
                paused ? 'Resume announcements' : 'Pause announcements'
              }
            >
              {paused ? (
                <Play size={22} aria-hidden="true" />
              ) : (
                <Pause size={22} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="noticeboard-control-button"
              onClick={() => advance(1)}
              disabled={count <= 1}
              aria-label="Next announcement"
            >
              <ChevronRight size={24} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="noticeboard-control-button"
              onClick={() => void toggleFullscreen()}
              aria-label={
                isFullscreen ? 'Exit full screen' : 'Enter full screen'
              }
            >
              {isFullscreen ? (
                <Minimize size={22} aria-hidden="true" />
              ) : (
                <Maximize size={22} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="noticeboard-footer-actions">
            {logoutError && (
              <span className="noticeboard-logout-error" role="alert">
                {logoutError}
              </span>
            )}
            <span className="noticeboard-hint">Updates automatically</span>
            <button
              type="button"
              className="noticeboard-logout"
              onClick={() => void handleSignOut()}
              disabled={isSigningOut}
              aria-label="Sign out of noticeboard"
              title="Sign out of noticeboard"
            >
              {isSigningOut ? (
                <Loader2 className="spin" size={18} aria-hidden="true" />
              ) : (
                <LogOut size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
