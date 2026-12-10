import {
  hasPrivilegedNoticeboardConflict,
  hasRole,
} from '../../utils/roles'
import type { EmployeeRecord, RoleAssignmentRules } from './employeeTypes'
import { ROLE_CODES } from './roleDefinitions'

export function normalizeRoleCodes(roles: string[]): string[] {
  return Array.from(
    new Set(roles.filter((code) => ROLE_CODES.includes(code))),
  )
}

export function validateRoleSelection(
  employees: EmployeeRecord[],
  currentEmployeeId: string,
  targetId: string,
  roles: string[],
): string | null {
  const actor = employees.find((employee) => employee.id === currentEmployeeId)
  const target = employees.find((employee) => employee.id === targetId)

  if (!target) {
    return 'Employee not found.'
  }

  const uniqueRoles = normalizeRoleCodes(roles)

  if (uniqueRoles.length === 0) {
    return 'Select at least one role.'
  }

  if (hasPrivilegedNoticeboardConflict(uniqueRoles)) {
    return 'Noticeboard accounts cannot be combined with publisher or admin roles.'
  }

  if (!actor || !hasRole(actor, 'admin')) {
    return 'You do not have permission to manage roles.'
  }

  const targetIsAdmin = hasRole(target, 'admin')
  const keepsAdmin = uniqueRoles.includes('admin')

  if (targetIsAdmin && !keepsAdmin) {
    const remainingAdmins = employees.filter(
      (employee) => employee.id !== target.id && hasRole(employee, 'admin'),
    ).length

    if (remainingAdmins === 0) {
      return 'The last admin role cannot be removed.'
    }
  }

  if (
    target.id === currentEmployeeId &&
    targetIsAdmin &&
    !keepsAdmin
  ) {
    return 'You cannot remove your own admin access.'
  }

  return null
}

export function getRoleAssignmentRules(
  employees: EmployeeRecord[],
  currentEmployeeId: string,
  targetId: string,
): RoleAssignmentRules {
  const actor = employees.find((employee) => employee.id === currentEmployeeId)
  const target = employees.find((employee) => employee.id === targetId)

  if (!target) {
    return { canModify: false, reason: 'Employee not found.' }
  }

  if (!actor || !hasRole(actor, 'admin')) {
    return {
      canModify: false,
      reason: 'You do not have permission to manage roles.',
    }
  }

  return { canModify: true, reason: null }
}
