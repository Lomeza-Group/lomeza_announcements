import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { mockEmployees } from '../announcements/mockEmployees'
import { isDemoModeEnabled } from '../demo/demoMode'
import { EmployeesContext } from './employeesContext'
import type { EmployeesContextValue } from './employeesContext'
import type {
  EmployeeInput,
  EmployeeRecord,
  RoleAssignmentRules,
  RoleUpdateResult,
} from './employeeTypes'
import { ROLE_DEFINITIONS } from './roleDefinitions'
import {
  getRoleAssignmentRules as resolveRoleAssignmentRules,
  normalizeRoleCodes,
  validateRoleSelection as validateRoleSelectionRules,
} from './roleRules'

interface EmployeeRow {
  id: string
  employee_number: string | null
  full_name: string
  company_email: string
  location_id: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

interface EmployeeRoleRow {
  employee_id: string
  role_id: string
}

interface RoleRow {
  id: string
  code: string
}

interface LocationRow {
  id: string
  name: string
}

function demoEmployeeRecords(): EmployeeRecord[] {
  const now = Date.now()

  return mockEmployees.map((employee, index) => {
    const created = new Date(now - (150 - index * 4) * 86_400_000)
    const updated = new Date(now - (6 + (index % 10)) * 86_400_000)

    return {
      ...employee,
      created_at: created.toISOString(),
      updated_at: updated.toISOString(),
    }
  })
}

function generateEmployeeId(): string {
  return `emp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

interface EmployeesProviderProps {
  currentEmployeeId: string
  children: ReactNode
}

export function EmployeesProvider({
  currentEmployeeId,
  children,
}: EmployeesProviderProps) {
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() =>
    isDemoModeEnabled ? demoEmployeeRecords() : [],
  )

  const loadEmployees = useCallback(async () => {
    if (isDemoModeEnabled) {
      return
    }

    const [
      employeesResult,
      employeeRolesResult,
      rolesResult,
      locationsResult,
    ] = await Promise.all([
      supabase
        .from('employees')
        .select(
          'id, employee_number, full_name, company_email, location_id, is_active, created_at, updated_at',
        )
        .order('full_name')
        .returns<EmployeeRow[]>(),
      supabase
        .from('employee_roles')
        .select('employee_id, role_id')
        .returns<EmployeeRoleRow[]>(),
      supabase
        .from('roles')
        .select('id, code')
        .returns<RoleRow[]>(),
      supabase.from('locations').select('id, name').returns<LocationRow[]>(),
    ])

    const error =
      employeesResult.error ??
      employeeRolesResult.error ??
      rolesResult.error ??
      locationsResult.error

    if (error) {
      console.error('[Lomeza employees] failed to load directory', {
        message: error.message,
        code: error.code,
        details: error.details,
      })
      return
    }

    const roleCodesById = new Map(
      (rolesResult.data ?? []).map((role) => [role.id, role.code]),
    )
    const locationNamesById = new Map(
      (locationsResult.data ?? []).map((location) => [
        location.id,
        location.name,
      ]),
    )
    const roleCodesByEmployee = new Map<string, string[]>()

    for (const assignment of employeeRolesResult.data ?? []) {
      const roleCode = roleCodesById.get(assignment.role_id)

      if (!roleCode) {
        continue
      }

      const currentRoles = roleCodesByEmployee.get(assignment.employee_id) ?? []
      currentRoles.push(roleCode)
      roleCodesByEmployee.set(assignment.employee_id, currentRoles)
    }

    const records: EmployeeRecord[] = (employeesResult.data ?? []).map(
      (employee) => ({
        id: employee.id,
        employee_number: employee.employee_number,
        full_name: employee.full_name,
        company_email: employee.company_email,
        location_id: employee.location_id,
        is_active: employee.is_active,
        roles: roleCodesByEmployee.get(employee.id) ?? [],
        locationName: employee.location_id
          ? locationNamesById.get(employee.location_id)
          : undefined,
        created_at: employee.created_at,
        updated_at: employee.updated_at,
      }),
    )

    setEmployees(records)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadEmployees()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadEmployees])

  const addEmployee = useCallback((input: EmployeeInput) => {
    const now = new Date().toISOString()

    const employee: EmployeeRecord = {
      ...input,
      id: generateEmployeeId(),
      created_at: now,
      updated_at: now,
    }

    setEmployees((current) => [employee, ...current])
    return employee
  }, [])

  const updateEmployee = useCallback(
    async (id: string, input: EmployeeInput): Promise<RoleUpdateResult> => {
      const { error } = await supabase
        .from('employees')
        .update({
          full_name: input.full_name,
          location_id: input.location_id,
          is_active: input.is_active,
        })
        .eq('id', id)

      if (error) {
        console.error('[Lomeza employees] update failed', {
          code: error.code,
          message: error.message,
        })
        return { success: false, error: error.message }
      }

      await loadEmployees()
      return { success: true, error: null }
    },
    [loadEmployees],
  )

  const setEmployeeActive = useCallback(
    async (id: string, isActive: boolean): Promise<RoleUpdateResult> => {
      const { error } = await supabase
        .from('employees')
        .update({ is_active: isActive })
        .eq('id', id)

      if (error) {
        console.error('[Lomeza employees] status update failed', {
          code: error.code,
          message: error.message,
        })
        return { success: false, error: error.message }
      }

      await loadEmployees()
      return { success: true, error: null }
    },
    [loadEmployees],
  )

  const getEmployeeById = useCallback(
    (id: string) => employees.find((employee) => employee.id === id),
    [employees],
  )

  const validateRoleSelection = useCallback(
    (targetId: string, roles: string[]): string | null =>
      validateRoleSelectionRules(
        employees,
        currentEmployeeId,
        targetId,
        roles,
      ),
    [employees, currentEmployeeId],
  )

  const updateEmployeeRoles = useCallback(
    async (
      targetId: string,
      roles: string[],
    ): Promise<RoleUpdateResult> => {
      const error = validateRoleSelection(targetId, roles)

      if (error) {
        return { success: false, error }
      }

      const uniqueRoles = normalizeRoleCodes(roles)

      const [currentResult, roleResult] = await Promise.all([
        supabase
          .from('employee_roles')
          .select('role_id')
          .eq('employee_id', targetId),
        supabase
          .from('roles')
          .select('id, code')
          .in('code', uniqueRoles),
      ])

      if (currentResult.error || roleResult.error) {
        const queryError = currentResult.error ?? roleResult.error
        return {
          success: false,
          error: queryError?.message ?? 'Unable to load role assignments.',
        }
      }

      const roleRows = roleResult.data ?? []

      if (roleRows.length !== uniqueRoles.length) {
        return {
          success: false,
          error: 'One or more selected roles do not exist.',
        }
      }

      const currentRoleIds = new Set(
        (currentResult.data ?? []).map((row) => row.role_id),
      )
      const nextRoleIds = new Set(roleRows.map((row) => row.id))
      const roleIdsToAdd = [...nextRoleIds].filter(
        (roleId) => !currentRoleIds.has(roleId),
      )
      const roleIdsToRemove = [...currentRoleIds].filter(
        (roleId) => !nextRoleIds.has(roleId),
      )

      if (roleIdsToAdd.length > 0) {
        const { error: insertError } = await supabase
          .from('employee_roles')
          .insert(
            roleIdsToAdd.map((roleId) => ({
              employee_id: targetId,
              role_id: roleId,
            })),
          )

        if (insertError) {
          return { success: false, error: insertError.message }
        }
      }

      if (roleIdsToRemove.length > 0) {
        const { error: deleteError } = await supabase
          .from('employee_roles')
          .delete()
          .eq('employee_id', targetId)
          .in('role_id', roleIdsToRemove)

        if (deleteError) {
          return { success: false, error: deleteError.message }
        }
      }

      await loadEmployees()
      return { success: true, error: null }
    },
    [loadEmployees, validateRoleSelection],
  )

  const getRoleAssignmentRules = useCallback(
    (targetId: string): RoleAssignmentRules =>
      resolveRoleAssignmentRules(employees, currentEmployeeId, targetId),
    [employees, currentEmployeeId],
  )

  const value = useMemo<EmployeesContextValue>(
    () => ({
      employees,
      roleDefinitions: ROLE_DEFINITIONS,
      reloadEmployees: loadEmployees,
      addEmployee,
      updateEmployee,
      setEmployeeActive,
      getEmployeeById,
      updateEmployeeRoles,
      validateRoleSelection,
      getRoleAssignmentRules,
    }),
    [
      employees,
      loadEmployees,
      addEmployee,
      updateEmployee,
      setEmployeeActive,
      getEmployeeById,
      updateEmployeeRoles,
      validateRoleSelection,
      getRoleAssignmentRules,
    ],
  )

  return (
    <EmployeesContext.Provider value={value}>
      {children}
    </EmployeesContext.Provider>
  )
}
