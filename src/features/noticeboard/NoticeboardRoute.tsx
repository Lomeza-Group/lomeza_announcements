import { Suspense, lazy } from 'react'

const Noticeboard = lazy(() =>
  import('./Noticeboard').then((module) => ({
    default: module.Noticeboard,
  })),
)

interface NoticeboardRouteProps {
  locationId: string
  initialLocationName?: string
}

export function NoticeboardRoute({
  locationId,
  initialLocationName,
}: NoticeboardRouteProps) {
  return (
    <Suspense
      fallback={<div className="noticeboard-boot">Loading noticeboard...</div>}
    >
      <Noticeboard
        locationId={locationId}
        initialLocationName={initialLocationName}
      />
    </Suspense>
  )
}
