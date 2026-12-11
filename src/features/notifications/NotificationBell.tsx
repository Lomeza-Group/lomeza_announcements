import { useCallback, useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../utils/format'

interface NotificationRow {
  id: string
  announcement_id: string | null
  type: string
  title: string
  message: string
  is_read: boolean
  created_at: string
}

const REFRESH_INTERVAL_MS = 30_000

/**
 * In-app notifications, e.g. "<name> (<email>) has posted '<title>', which
 * needs your approval before it is published."
 * Real mode only: it reads the `notifications` table.
 */
export function NotificationBell({ onOpen }: { onOpen?: () => void }) {
  const [items, setItems] = useState<NotificationRow[]>([])
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, announcement_id, type, title, message, is_read, created_at')
      .order('created_at', { ascending: false })
      .limit(20)

    if (error) {
      console.error('[Lomeza notifications] load failed', error)
      return
    }

    setItems((data ?? []) as NotificationRow[])
  }, [])

  useEffect(() => {
    const initialFetch = window.setTimeout(() => {
      void load()
    }, 0)
    const interval = window.setInterval(() => {
      void load()
    }, REFRESH_INTERVAL_MS)

    return () => {
      window.clearTimeout(initialFetch)
      window.clearInterval(interval)
    }
  }, [load])

  const unread = items.filter((item) => !item.is_read).length

  const markRead = async (id: string) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, is_read: true } : item)),
    )
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
  }

  const markAllRead = async () => {
    setItems((current) => current.map((item) => ({ ...item, is_read: true })))
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('is_read', false)
  }

  const openItem = (item: NotificationRow) => {
    void markRead(item.id)
    setOpen(false)
    onOpen?.()
  }

  return (
    <div className="notification-bell">
      <button
        type="button"
        className="notification-bell-button"
        onClick={() => setOpen((current) => !current)}
        aria-label={
          unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'
        }
        aria-expanded={open}
      >
        <Bell aria-hidden="true" />
        {unread > 0 && <span className="notification-count">{unread}</span>}
      </button>

      {open && (
        <div className="notification-panel" role="dialog" aria-label="Notifications">
          <div className="notification-panel-header">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void markAllRead()}
              >
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="notification-empty">You have no notifications.</p>
          ) : (
            <ul className="notification-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notification-item${item.is_read ? '' : ' is-unread'}`}
                    onClick={() => openItem(item)}
                  >
                    <span className="notification-title">{item.title}</span>
                    <span className="notification-message">{item.message}</span>
                    <span className="notification-time">
                      {formatDateTime(item.created_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}