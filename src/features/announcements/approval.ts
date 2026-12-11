import type { EmployeeProfile } from '../../types/auth'
import type { MutationOutcome } from './announcementsContext'
import type { ActionResult, Announcement, AnnouncementStatus } from './types'

/** Statuses where an admin needs to act. */
export const REVIEW_STATUSES: AnnouncementStatus[] = [
  'pending_approval',
  'editing',
]

export function isAwaitingReview(announcement: Announcement): boolean {
  return REVIEW_STATUSES.includes(announcement.status)
}

/**
 * True when the employee is the original publisher.
 * Uses the id when we have one, and falls back to the name for seed data.
 */
export function isAnnouncementAuthor(
  announcement: Announcement,
  employee: EmployeeProfile,
): boolean {
  if (announcement.authorId) {
    return announcement.authorId === employee.id
  }

  return announcement.author === employee.full_name
}

export function formatAuthorLine(announcement: Announcement): string {
  return announcement.authorEmail
    ? `${announcement.author} (${announcement.authorEmail})`
    : announcement.author
}

/**
 * Normalises whatever a provider action returns (nothing, an id, a result,
 * or a promise of any of those) into a single ActionResult.
 */
export async function settle(
  value: MutationOutcome | Promise<MutationOutcome>,
): Promise<ActionResult> {
  const resolved = await value

  if (resolved && typeof resolved === 'object') {
    return resolved
  }

  return { success: true, error: null }
}
