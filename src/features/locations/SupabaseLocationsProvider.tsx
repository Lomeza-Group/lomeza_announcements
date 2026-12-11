
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AccessState, LoadingScreen } from '../../components/auth/AccessState'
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
import { ALL_LOCATIONS, normalizeLocationCode } from './locationTypes'

interface LocationRow {
  id: string
  name: string
  code: string
  parent_id: string | null
  is_assignable: boolean
  is_active: boolean
  created_at: string
}

function getLocationErrorMessage(error: {
  code?: string
  message: string
}): string {
  if (error.code === '23505') {
    return 'This location code is already in use. Please choose another code.'
  }

  if (error.code === '23503') {
    return 'The selected parent location no longer exists.'
  }

  if (error.code === '23514') {
    return 'The location details violate a database validation rule.'
  }

  if (error.code === '42501') {
    return 'You do not have permission to make this change.'
  }

  return error.message || 'The location could not be saved. Please try again.'
}

function toLocationInput(input: LocationInput) {
  return {
    name: input.name.trim(),
    code: normalizeLocationCode(input.code),
    parent_id: input.parent_id,
    is_assignable: input.is_assignable,
    is_active: input.is_active,
  }
}

export function SupabaseLocationsProvider({
  children,
}: {
  children: ReactNode
}) {
  const { employees } = useEmployees()
  const [locations, setLocations] = useState<LocationRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)

    const { data, error: queryError } = await supabase
      .from('locations')
      .select('id, name, code, parent_id, is_assignable, is_active, created_at')
      .order('name')
      .returns<LocationRow[]>()

    if (queryError) {
      console.error('[Lomeza locations] load failed', queryError)
      setError('We could not load locations. Please try again.')
      setIsLoading(false)
      return false
    }

    setLocations(data ?? [])
    setError(null)
    setIsLoading(false)
    return true
  }, [])

  useEffect(() => {
    const initialFetch = window.setTimeout(() => {
      void load()
    }, 0)

    return () => window.clearTimeout(initialFetch)
  }, [load])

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
    (id: string) => locations.filter((location) => location.parent_id === id),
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
    (input: LocationInput, excludeId?: string) =>
      validateLocationRules(locations, input, excludeId),
    [locations],
  )

  const canDeactivateLocation = useCallback(
    (id: string) => resolveDeactivationCheck(locations, employees, id),
    [locations, employees],
  )

  const createLocation = useCallback(
    async (input: LocationInput): Promise<LocationResult> => {
      const validationError = validateLocationInput(input)

      if (validationError) {
        return { success: false, error: validationError }
      }

      const { error: insertError } = await supabase
        .from('locations')
        .insert(toLocationInput(input))

      if (insertError) {
        console.error('[Lomeza locations] create failed', insertError)
        return {
          success: false,
          error: getLocationErrorMessage(insertError),
        }
      }

      await load()
      return { success: true, error: null }
    },
    [validateLocationInput, load],
  )

  const updateLocation = useCallback(
    async (id: string, input: LocationInput): Promise<LocationResult> => {
      const existing = locations.find((location) => location.id === id)

      if (!existing) {
        return { success: false, error: 'Location not found.' }
      }

      const validationError = validateLocationInput(input, id)

      if (validationError) {
        return { success: false, error: validationError }
      }

      if (!input.is_active && existing.is_active) {
        const deactivation = canDeactivateLocation(id)

        if (!deactivation.allowed) {
          return {
            success: false,
            error: deactivation.reason ?? 'This location cannot be deactivated.',
          }
        }
      }

      const { error: updateError } = await supabase
        .from('locations')
        .update(toLocationInput(input))
        .eq('id', id)

      if (updateError) {
        console.error('[Lomeza locations] update failed', updateError)
        return {
          success: false,
          error: getLocationErrorMessage(updateError),
        }
      }

      await load()
      return { success: true, error: null }
    },
    [locations, validateLocationInput, canDeactivateLocation, load],
  )

  const setLocationActive = useCallback(
    async (id: string, isActive: boolean): Promise<LocationResult> => {
      const location = locations.find((item) => item.id === id)

      if (!location) {
        return { success: false, error: 'Location not found.' }
      }

      if (!isActive && location.is_active) {
        const deactivation = canDeactivateLocation(id)

        if (!deactivation.allowed) {
          return {
            success: false,
            error: deactivation.reason ?? 'This location cannot be deactivated.',
          }
        }
      }

      const { error: updateError } = await supabase
        .from('locations')
        .update({ is_active: isActive })
        .eq('id', id)

      if (updateError) {
        console.error('[Lomeza locations] status update failed', updateError)
        return {
          success: false,
          error: getLocationErrorMessage(updateError),
        }
      }

      await load()
      return { success: true, error: null }
    },
    [locations, canDeactivateLocation, load],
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
          (id) => locations.find((location) => location.id === id)?.name ?? id,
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

  if (isLoading && locations.length === 0) {
    return <LoadingScreen />
  }

  if (error && locations.length === 0) {
    return (
      <AccessState
        variant="error"
        title="Locations unavailable"
        message={error}
        onRetry={() => void load()}
      />
    )
  }

  return (
    <LocationsContext.Provider value={value}>
      {children}
    </LocationsContext.Provider>
  )
}
