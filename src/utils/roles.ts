import type { EmployeeProfile } from '../types/auth'

const ROLE_PRIORITY = ['admin', 'publisher', 'noticeboard', 'employee']

export function getPrimaryRole(roles: string[]): string | null {
  return (
    ROLE_PRIORITY.find((role) => roles.includes(role)) ?? roles[0] ?? null
  )
}

export function hasRole(employee: EmployeeProfile, role: string): boolean {
  return employee.roles.includes(role)
}

export function hasAnyRole(
  employee: EmployeeProfile,
  roles: string[],
): boolean {
  return roles.some((role) => employee.roles.includes(role))
}

export function canManageAnnouncements(employee: EmployeeProfile): boolean {
  return hasAnyRole(employee, ['publisher', 'admin'])
}
export function canApproveAnnouncements(employee: EmployeeProfile): boolean {
  return hasRole(employee, 'admin')
}
export function canAccessAdministration(employee: EmployeeProfile): boolean {
  return hasRole(employee, 'admin')
}

export function canAccessEmployeeOverview(employee: EmployeeProfile): boolean {
  return hasRole(employee, 'admin')
}

export function isNoticeboardAccount(employee: EmployeeProfile): boolean {
  return hasRole(employee, 'noticeboard')
}

export function hasPrivilegedNoticeboardConflict(roles: string[]): boolean {
  return (
    roles.includes('noticeboard') &&
    roles.some((role) => ['publisher', 'admin'].includes(role))
  )
}
