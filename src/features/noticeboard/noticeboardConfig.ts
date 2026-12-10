import type {
  NoticeboardAnnouncement,
  NoticeboardLocation,
  NoticeboardPriority,
} from './types'

export const NOTICEBOARD_REFRESH_INTERVAL_MS = 60_000

export const NOTICEBOARD_DURATIONS = {
  short: 15_000,
  medium: 25_000,
  long: 40_000,
  longStep: 5_000,
  max: 60_000,
} as const

export const NOTICEBOARD_CONTENT_LENGTHS = {
  short: 400,
  medium: 1_200,
  longStep: 600,
} as const

export const NOTICEBOARD_PRIORITY_LABELS: Record<
  NoticeboardPriority,
  string
> = {
  low: 'Low priority',
  normal: 'Normal priority',
  high: 'High priority',
  urgent: 'Urgent',
}

export const NOTICEBOARD_PRIORITY_ORDER: Record<NoticeboardPriority, number> =
  {
    urgent: 0,
    high: 1,
    normal: 2,
    low: 3,
  }

export interface NoticeboardRequest {
  isNoticeboard: boolean
  locationParam: string | null
}

export function getNoticeboardRequest(
  search?: string,
): NoticeboardRequest {
  if (typeof window === 'undefined' && search === undefined) {
    return { isNoticeboard: false, locationParam: null }
  }

  const params = new URLSearchParams(
    search ?? (typeof window !== 'undefined' ? window.location.search : ''),
  )

  const pathIsNoticeboard =
    search === undefined &&
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '').endsWith('/noticeboard')

  const isNoticeboard =
    pathIsNoticeboard ||
    params.get('noticeboard') === '1' ||
    params.get('view') === 'noticeboard' ||
    (typeof window !== 'undefined' && window.location.hash === '#noticeboard')

  const locationParam = params.get('location')?.trim() || null

  return { isNoticeboard, locationParam }
}

export function getNoticeboardUrl(): string {
  const base = import.meta.env.BASE_URL || '/'

  return `${base.endsWith('/') ? base : `${base}/`}noticeboard`
}

export function getAppBaseUrl(): string {
  return import.meta.env.BASE_URL || '/'
}

export function isAllLocations(
  locationParam: string | null,
): boolean {
  if (!locationParam) {
    return true
  }

  const normalized = locationParam.trim().toLowerCase()

  return normalized === 'all' || normalized === 'all locations'
}

export function normalizeNoticeboardPriority(
  value: string,
): NoticeboardPriority {
  if (value === 'urgent' || value === 'high' || value === 'low') {
    return value
  }

  return 'normal'
}

export function matchesNoticeboardTarget(
  targetLocationIds: Array<string | null>,
  location: NoticeboardLocation | null,
  descendantLocationIds: string[] = [],
): boolean {
  if (!location) {
    return true
  }

  const acceptedLocationIds = new Set([
    location.id,
    ...descendantLocationIds,
  ])

  if (location.parent_id) {
    acceptedLocationIds.add(location.parent_id)
  }

  return targetLocationIds.some(
    (id) => id === null || (id !== null && acceptedLocationIds.has(id)),
  )
}

export function getNoticeboardDuration(
  announcement: Pick<NoticeboardAnnouncement, 'title' | 'content'>,
): number {
  const length = announcement.title.length + announcement.content.length

  if (length <= NOTICEBOARD_CONTENT_LENGTHS.short) {
    return NOTICEBOARD_DURATIONS.short
  }

  if (length <= NOTICEBOARD_CONTENT_LENGTHS.medium) {
    return NOTICEBOARD_DURATIONS.medium
  }

  const extraSteps = Math.ceil(
    (length - NOTICEBOARD_CONTENT_LENGTHS.medium) /
      NOTICEBOARD_CONTENT_LENGTHS.longStep,
  )

  return Math.min(
    NOTICEBOARD_DURATIONS.max,
    NOTICEBOARD_DURATIONS.long +
      extraSteps * NOTICEBOARD_DURATIONS.longStep,
  )
}

export function formatNoticeboardDate(
  iso: string | null,
): string {
  if (!iso) {
    return 'Date unavailable'
  }

  const date = new Date(iso)

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable'
  }

  return date.toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function formatNoticeboardHeaderDate(date: Date): string {
  return date.toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function formatNoticeboardTime(date: Date): string {
  return date.toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}
