import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { useEmployees } from '../employees/employeesContext'
import { LocationsContext } from './locationsContext'
import type { LocationsContextValue } from './locationsContext'
import {
  canDeactivateLocation as resolveDeactivationCheck,
  expandTargetIds as expandTargetIdsRules,
  isEmployeeTargeted as isEmployeeTargetedRules,
  validateLocationInput as validateLocationRules,
} from './locationRules'
import type {
  LocationInput,
  LocationRecord,
  LocationResult,
} from './locationTypes'
import {
  ALL_LOCATIONS,
  normalizeLocationCode,
} from './locationTypes'

interface LocationRow {
  id: string
  name: string
  code: string
  parent_id: string | null
  is_assignable: boolean
  is_active: boolean
  created_at: string
}

export function LocationsProvider({ children }: { children: ReactNode }) {
  const { employees } = useEmployees()
  const [locations, setLocations] = useState<LocationRecord[]>([])

  const loadLocations = useCallback(async () => {
    const { data, error } = await supabase
      .from('locations')
      .select(
        'id, name, code, parent_id, is_assignable, is_active, created_at',
      )
      .order('name')
      .returns<LocationRow[]>()

    if (error) {
      console.error('[Lomeza locations] failed to load locations', {
        message: error.message,
        code: error.code,
        details: error.details,
      })
      return
    }

    setLocations(
      (data ?? []).map((location) => ({
        id: location.id,
        name: location.name,
        code: location.code,
        parent_id: location.parent_id,
        is_assignable: location.is_assignable,
        is_active: location.is_active,
        created_at: location.created_at,
      })),
    )
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLocations()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadLocations])

  const getLocationById = useCallback(
    (id: string) => locations.find((location) => location.id === id),
    [locations],
  )

  const getLocationName = useCallback(
    (id: string | null | undefined) =>
      id ? locations.find((location) => location.id === id)?.name : undefined,
    [locations],
  )

  const getChildren = useCallback(
    (id: string) =>
      locations.filter((location) => location.parent_id === id),
    [locations],
  )

  const getActiveEmployeeCount = useCallback(
    (id: string) =>
      employees.filter(
        (employee) => employee.is_active && employee.location_id === id,
      ).length,
    [employees],
  )

  const validateLocationInput = useCallback(
    (input: LocationInput, excludeId?: string): string | null =>
      validateLocationRules(locations, input, excludeId),
    [locations],
  )

  const canDeactivateLocation = useCallback(
    (id: string) => resolveDeactivationCheck(locations, employees, id),
    [locations, employees],
  )

  const createLocation = useCallback(
    async (input: LocationInput): Promise<LocationResult> => {
      const error = validateLocationInput(input)

      if (error) {
        return { success: false, error }
      }

      const { error: insertError } = await supabase
        .from('locations')
        .insert({
          name: input.name.trim(),
          code: normalizeLocationCode(input.code),
          parent_id: input.parent_id,
          is_assignable: input.is_assignable,
          is_active: input.is_active,
        })

      if (insertError) {
        return { success: false, error: insertError.message }
      }

      await loadLocations()
      return { success: true, error: null }
    },
    [loadLocations, validateLocationInput],
  )

  const updateLocation = useCallback(
    async (
      id: string,
      input: LocationInput,
    ): Promise<LocationResult> => {
      const error = validateLocationInput(input, id)

      if (error) {
        return { success: false, error }
      }

      const existing = locations.find((location) => location.id === id)

      if (!existing) {
        return { success: false, error: 'Location not found.' }
      }

      if (!input.is_active && existing.is_active) {
        const deactivation = canDeactivateLocation(id)

        if (!deactivation.allowed) {
          return { success: false, error: deactivation.reason }
        }
      }

      const { error: updateError } = await supabase
        .from('locations')
        .update({
          name: input.name.trim(),
          code: normalizeLocationCode(input.code),
          parent_id: input.parent_id,
          is_assignable: input.is_assignable,
          is_active: input.is_active,
        })
        .eq('id', id)

      if (updateError) {
        return { success: false, error: updateError.message }
      }

      await loadLocations()
      return { success: true, error: null }
    },
    [
      canDeactivateLocation,
      loadLocations,
      locations,
      validateLocationInput,
    ],
  )

  const setLocationActive = useCallback(
    async (
      id: string,
      isActive: boolean,
    ): Promise<LocationResult> => {
      const location = locations.find((item) => item.id === id)

      if (!location) {
        return { success: false, error: 'Location not found.' }
      }

      if (!isActive && location.is_active) {
        const deactivation = canDeactivateLocation(id)

        if (!deactivation.allowed) {
          return { success: false, error: deactivation.reason }
        }
      }

      const { error } = await supabase
        .from('locations')
        .update({ is_active: isActive })
        .eq('id', id)

      if (error) {
        return { success: false, error: error.message }
      }

      await loadLocations()
      return { success: true, error: null }
    },
    [canDeactivateLocation, loadLocations, locations],
  )

  const expandTargetIds = useCallback(
    (targetIds: string[]): string[] =>
      expandTargetIdsRules(locations, targetIds),
    [locations],
  )

  const isEmployeeTargeted = useCallback(
    (targetIds: string[], employeeLocationId?: string | null): boolean =>
      isEmployeeTargetedRules(locations, targetIds, employeeLocationId),
    [locations],
  )

  const getAssignableLocations = useCallback(
    () =>
      locations.filter(
        (location) => location.is_active && location.is_assignable,
      ),
    [locations],
  )

  const getActiveLocations = useCallback(
    () => locations.filter((location) => location.is_active),
    [locations],
  )

  const getAudienceLabel = useCallback(
    (targetIds: string[]): string => {
      if (targetIds.length === 0) {
        return 'No target'
      }

      if (targetIds.includes(ALL_LOCATIONS)) {
        return 'All locations'
      }

      return targetIds
        .map(
          (id) =>
            locations.find((location) => location.id === id)?.name ?? id,
        )
        .join(', ')
    },
    [locations],
  )

  const value = useMemo<LocationsContextValue>(
    () => ({
      locations,
      createLocation,
      updateLocation,
      setLocationActive,
      getLocationById,
      getLocationName,
      getChildren,
      getActiveEmployeeCount,
      canDeactivateLocation,
      expandTargetIds,
      isEmployeeTargeted,
      getAssignableLocations,
      getActiveLocations,
      getAudienceLabel,
    }),
    [
      locations,
      createLocation,
      updateLocation,
      setLocationActive,
      getLocationById,
      getLocationName,
      getChildren,
      getActiveEmployeeCount,
      canDeactivateLocation,
      expandTargetIds,
      isEmployeeTargeted,
      getAssignableLocations,
      getActiveLocations,
      getAudienceLabel,
    ],
  )

  return (
    <LocationsContext.Provider value={value}>
      {children}
    </LocationsContext.Provider>
  )
}
