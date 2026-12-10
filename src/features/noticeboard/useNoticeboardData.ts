import { useCallback, useEffect, useRef, useState } from 'react'
import { mockAnnouncements } from '../announcements/mockAnnouncements'
import { isDemoModeEnabled } from '../demo/demoMode'
import {
  ALL_LOCATIONS,
  collectDescendantIds,
  INITIAL_LOCATIONS,
} from '../locations/locationTypes'
import {
  isAllLocations,
  matchesNoticeboardTarget,
  normalizeNoticeboardPriority,
  NOTICEBOARD_PRIORITY_ORDER,
  NOTICEBOARD_REFRESH_INTERVAL_MS,
} from './noticeboardConfig'
import type {
  NoticeboardAnnouncement,
  NoticeboardLocation,
} from './types'

interface RawTargetRow {
  location_id: string | null
}

interface RawAnnouncementRow {
  id: string
  title: string
  content: string
  category: string
  priority: string
  published_at: string | null
  expires_at: string | null
  author_id: string
  announcement_targets: RawTargetRow[] | null
}

interface RawLocationRow {
  id: string
  name: string
  code: string
  parent_id: string | null
}

interface RawAuthorRow {
  id: string
  full_name: string
}

interface NoticeboardDataState {
  announcements: NoticeboardAnnouncement[]
  locationName: string
  isLoading: boolean
  error: string | null
  connectionWarning: boolean
}

const SESSION_ERROR =
  'This noticeboard needs an authenticated employee session. Sign in to the platform in this browser, then reload the noticeboard.'
const GENERIC_ERROR =
  'We could not load the noticeboard announcements. The display will retry automatically.'
const LOCATION_ERROR =
  'We could not load noticeboard locations. The display will retry automatically.'

function locationNotFoundError(locationParam: string): string {
  return `The noticeboard location "${locationParam}" was not found. Use a location code such as HO, KAL, KALU, KALO, SUN, DEV, TMM or PRN.`
}

interface LocationCandidate {
  id: string
  name: string
  code: string
  parent_id: string | null
}

function findLocation<T extends LocationCandidate>(
  locations: T[],
  locationParam: string,
): T | undefined {
  const normalized = locationParam.trim().toLowerCase()

  return locations.find(
    (location) =>
      location.id === locationParam ||
      location.code.trim().toLowerCase() === normalized ||
      location.name.trim().toLowerCase() === normalized,
  )
}

function sortAnnouncements(announcements: NoticeboardAnnouncement[]) {
  announcements.sort((a, b) => {
    const priorityDifference =
      NOTICEBOARD_PRIORITY_ORDER[a.priority] -
      NOTICEBOARD_PRIORITY_ORDER[b.priority]

    if (priorityDifference !== 0) {
      return priorityDifference
    }

    return (
      new Date(b.publishedAt ?? 0).getTime() -
      new Date(a.publishedAt ?? 0).getTime()
    )
  })
}

function loadDemoNoticeboard(locationParam: string | null) {
  let configuredLocation: NoticeboardLocation | null = null

  if (!isAllLocations(locationParam) && locationParam) {
    const matchingLocation = findLocation(INITIAL_LOCATIONS, locationParam)

    if (!matchingLocation) {
      throw new Error(locationNotFoundError(locationParam))
    }

    configuredLocation = {
      id: matchingLocation.id,
      name: matchingLocation.name,
      code: matchingLocation.code,
      parent_id: matchingLocation.parent_id,
    }
  }

  const descendantLocationIds = configuredLocation
    ? collectDescendantIds(INITIAL_LOCATIONS, configuredLocation.id)
    : []

  const now = new Date().getTime()

  const announcements = mockAnnouncements
    .filter((announcement) => announcement.status === 'published')
    .filter(
      (announcement) =>
        !announcement.expiresAt ||
        new Date(announcement.expiresAt).getTime() > now,
    )
    .map((announcement) => ({
      announcement,
      targetLocationIds: announcement.targetLocations.map((target) =>
        target === ALL_LOCATIONS ? null : target,
      ),
    }))
    .filter(({ targetLocationIds }) =>
      matchesNoticeboardTarget(
        targetLocationIds,
        configuredLocation,
        descendantLocationIds,
      ),
    )
    .map(
      ({ announcement, targetLocationIds }): NoticeboardAnnouncement => ({
        id: announcement.id,
        title: announcement.title,
        content: announcement.content,
        category: announcement.category,
        priority: normalizeNoticeboardPriority(announcement.priority),
        publishedAt: announcement.publishedAt,
        expiresAt: announcement.expiresAt,
        authorName: announcement.author,
        targetLocationIds,
      }),
    )

  sortAnnouncements(announcements)

  return {
    announcements,
    locationName: configuredLocation?.name ?? 'All locations',
  }
}

export function useNoticeboardData(
  locationParam: string | null,
  initialLocationName?: string,
) {
  const initialLabel =
    !isAllLocations(locationParam) && locationParam
      ? initialLocationName ?? 'Assigned location'
      : 'All locations'

  const [state, setState] = useState<NoticeboardDataState>({
    announcements: [],
    locationName: initialLabel,
    isLoading: true,
    error: null,
    connectionWarning: false,
  })

  const inFlightRef = useRef(false)
  const hasLoadedRef = useRef(false)

  const refresh = useCallback(async () => {
    if (inFlightRef.current) {
      return
    }

    inFlightRef.current = true

    try {
      if (isDemoModeEnabled) {
        const demoData = loadDemoNoticeboard(locationParam)

        setState({
          ...demoData,
          isLoading: false,
          error: null,
          connectionWarning: false,
        })
        hasLoadedRef.current = true
        return
      }

      const { supabase } = await import('../../lib/supabase')
      const { data: sessionData } = await supabase.auth.getSession()

      if (!sessionData.session) {
        throw new Error(SESSION_ERROR)
      }

      let configuredLocation: NoticeboardLocation | null = null
      let descendantLocationIds: string[] = []

      if (!isAllLocations(locationParam) && locationParam) {
        const { data: locationRows, error: locationError } = await supabase
          .from('locations')
          .select('id, name, code, parent_id')
          .eq('is_active', true)

        if (locationError) {
          throw new Error(LOCATION_ERROR)
        }

        const locations = (locationRows ?? []) as RawLocationRow[]
        const matchingLocation = findLocation(locations, locationParam)

        if (!matchingLocation) {
          throw new Error(locationNotFoundError(locationParam))
        }

        configuredLocation = {
          id: matchingLocation.id,
          name: matchingLocation.name,
          code: matchingLocation.code,
          parent_id: matchingLocation.parent_id,
        }
        descendantLocationIds = collectDescendantIds(
          locations,
          matchingLocation.id,
        )
      }

      const { data: announcementRows, error: announcementError } =
        await supabase
          .from('announcements')
          .select(
            'id, title, content, category, priority, published_at, expires_at, author_id, announcement_targets(location_id)',
          )
          .eq('status', 'published')
          .order('published_at', { ascending: false })

      if (announcementError) {
        throw new Error(GENERIC_ERROR)
      }

      const now = new Date().getTime()
      const rows = (announcementRows ?? []) as RawAnnouncementRow[]

      const visibleRows = rows.filter((row) => {
        if (
          row.expires_at &&
          new Date(row.expires_at).getTime() <= now
        ) {
          return false
        }

        const targets = row.announcement_targets ?? []

        if (targets.length === 0) {
          return false
        }

        return matchesNoticeboardTarget(
          targets.map((target) => target.location_id),
          configuredLocation,
          descendantLocationIds,
        )
      })

      const authorIds = Array.from(
        new Set(visibleRows.map((row) => row.author_id)),
      )
      let authorNames = new Map<string, string>()

      if (authorIds.length > 0) {
        const { data: authorRows, error: authorError } = await supabase
          .from('employees')
          .select('id, full_name')
          .in('id', authorIds)

        if (!authorError) {
          authorNames = new Map(
            ((authorRows ?? []) as RawAuthorRow[]).map((author) => [
              author.id,
              author.full_name,
            ]),
          )
        }
      }

      const announcements = visibleRows.map((row) => ({
        id: row.id,
        title: row.title,
        content: row.content,
        category: row.category,
        priority: normalizeNoticeboardPriority(row.priority),
        publishedAt: row.published_at,
        expiresAt: row.expires_at,
        authorName: authorNames.get(row.author_id) ?? null,
        targetLocationIds: (row.announcement_targets ?? []).map(
          (target) => target.location_id,
        ),
      }))

      sortAnnouncements(announcements)

      setState({
        announcements,
        locationName: configuredLocation?.name ?? 'All locations',
        isLoading: false,
        error: null,
        connectionWarning: false,
      })
      hasLoadedRef.current = true
    } catch (error) {
      const message =
        error instanceof Error ? error.message : GENERIC_ERROR

      setState((current) => {
        if (
          hasLoadedRef.current ||
          current.announcements.length > 0
        ) {
          return {
            ...current,
            isLoading: false,
            connectionWarning: true,
          }
        }

        return {
          ...current,
          isLoading: false,
          error: message,
          connectionWarning: false,
        }
      })
    } finally {
      inFlightRef.current = false
    }
  }, [locationParam])

  useEffect(() => {
    const initialFetch = window.setTimeout(() => {
      void refresh()
    }, 0)

    const interval = window.setInterval(() => {
      void refresh()
    }, NOTICEBOARD_REFRESH_INTERVAL_MS)

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refresh()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearTimeout(initialFetch)
      window.clearInterval(interval)
      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange,
      )
    }
  }, [refresh])

  return { ...state, refresh }
}
