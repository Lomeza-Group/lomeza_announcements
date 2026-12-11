import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { getCategoryCoverStyle } from './coverImage'
import './announcementCover.css'

export type AnnouncementCoverVariant = 'thumb' | 'card' | 'hero'

type Props = {
  category: string
  coverImagePreviewUrl?: string | null
  coverImageAlt?: string | null
  variant?: AnnouncementCoverVariant
  className?: string
}

/**
 * Renders an announcement cover image. Returns nothing when the announcement
 * has no cover, so cards without covers keep their existing layout.
 */
export function AnnouncementCover({
  category,
  coverImagePreviewUrl,
  coverImageAlt,
  variant = 'card',
  className,
}: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    if (!lightboxOpen) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [lightboxOpen])

  if (!coverImagePreviewUrl) {
    return null
  }

  const showImage = failedUrl !== coverImagePreviewUrl
  const { gradient, icon: Icon } = getCategoryCoverStyle(category)

  return (
    <div
      className={`announcement-cover announcement-cover-${variant}${
        className ? ` ${className}` : ''
      }`}
      style={showImage ? undefined : { background: gradient }}
    >
      {showImage ? (
        <button
          type="button"
          className="announcement-cover-open"
          onClick={(event) => {
            event.stopPropagation()
            setLightboxOpen(true)
          }}
          aria-label="View full cover image"
        >
          <img
            src={coverImagePreviewUrl}
            alt={coverImageAlt ?? ''}
            loading="lazy"
            onError={() => setFailedUrl(coverImagePreviewUrl)}
          />
        </button>
      ) : (
        <Icon className="announcement-cover-icon" />
      )}

      {lightboxOpen &&
        showImage &&
        createPortal(
          <div
            className="attachment-lightbox"
            onClick={(event) => {
              event.stopPropagation()
              setLightboxOpen(false)
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Cover image preview"
          >
            <div
              className="attachment-lightbox-content"
              onClick={(event) => event.stopPropagation()}
            >
              <img
                src={coverImagePreviewUrl}
                alt={coverImageAlt ?? ''}
              />
              {coverImageAlt && (
                <p className="attachment-lightbox-caption">
                  {coverImageAlt}
                </p>
              )}
            </div>
            <button
              type="button"
              className="attachment-lightbox-close"
              onClick={(event) => {
                event.stopPropagation()
                setLightboxOpen(false)
              }}
              aria-label="Close preview"
            >
              <X aria-hidden="true" />
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}
