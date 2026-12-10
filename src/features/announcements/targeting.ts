export function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) {
    return false
  }

  return new Date(expiresAt).getTime() <= new Date().getTime()
}

export function isEmployeeExcluded(
  excludedEmployeeIds: string[] | undefined,
  employeeId: string | null | undefined,
): boolean {
  return Boolean(
    employeeId && excludedEmployeeIds?.includes(employeeId),
  )
}
