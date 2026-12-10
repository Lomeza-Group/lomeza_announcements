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

  useEffect(() => {
    if (isDemoModeEnabled) {
      return
    }

    let cancelled = false

    async function loadEmployees() {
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

      if (cancelled) {
        return
      }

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
    }

    void loadEmployees()

    return () => {
      cancelled = true
    }
  }, [])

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

  const updateEmployee = useCallback((id: string, input: EmployeeInput) => {
    const now = new Date().toISOString()

    setEmployees((current) =>
      current.map((employee) =>
        employee.id === id
          ? {
              ...employee,
              ...input,
              id: employee.id,
              created_at: employee.created_at,
              updated_at: now,
            }
          : employee,
      ),
    )
  }, [])

  const setEmployeeActive = useCallback((id: string, isActive: boolean) => {
    const now = new Date().toISOString()

    setEmployees((current) =>
      current.map((employee) =>
        employee.id === id
          ? { ...employee, is_active: isActive, updated_at: now }
          : employee,
      ),
    )
  }, [])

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
    (targetId: string, roles: string[]): RoleUpdateResult => {
      const error = validateRoleSelection(targetId, roles)

      if (error) {
        return { success: false, error }
      }

      const uniqueRoles = normalizeRoleCodes(roles)
      const now = new Date().toISOString()

      setEmployees((current) =>
        current.map((employee) =>
          employee.id === targetId
            ? { ...employee, roles: uniqueRoles, updated_at: now }
            : employee,
        ),
      )

      return { success: true, error: null }
    },
    [validateRoleSelection],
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
