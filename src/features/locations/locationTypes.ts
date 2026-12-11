export interface LocationRecord {
  id: string
  name: string
  code: string
  parent_id: string | null
  is_assignable: boolean
  is_active: boolean
  created_at: string
}

export interface LocationInput {
  name: string
  code: string
  parent_id: string | null
  is_assignable: boolean
  is_active: boolean
}

export interface LocationResult {
  success: boolean
  error: string | null
}

export interface LocationDeactivationCheck {
  allowed: boolean
  reason: string | null
}

export const ALL_LOCATIONS = 'All locations'

export function normalizeLocationCode(code: string): string {
  return code.trim().toUpperCase()
}

export function collectDescendantIds(
  locations: Array<Pick<LocationRecord, 'id' | 'parent_id'>>,
  id: string,
): string[] {
  const result: string[] = []
  const stack = locations.filter((location) => location.parent_id === id)

  while (stack.length > 0) {
    const child = stack.pop()

    if (!child) {
      continue
    }

    result.push(child.id)
    stack.push(
      ...locations.filter((location) => location.parent_id === child.id),
    )
  }

  return result
}
