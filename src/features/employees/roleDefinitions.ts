export interface RoleDefinition {
  id: string
  code: string
  name: string
  description: string
  created_at: string
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'role-employee',
    code: 'employee',
    name: 'Employee',
    description:
      'View announcements and acknowledge notices.',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'role-publisher',
    code: 'publisher',
    name: 'Publisher',
    description:
      'Create and manage company announcements in addition to employee access.',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'role-noticeboard',
    code: 'noticeboard',
    name: 'Noticeboard',
    description:
      'Read-only display access to the Digital Noticeboard for the assigned location.',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'role-admin',
    code: 'admin',
    name: 'Admin',
    description:
      'Full platform access including employee, role, location and announcement management.',
    created_at: '2026-01-01T00:00:00.000Z',
  },
]

export const ROLE_CODES: string[] = ROLE_DEFINITIONS.map((role) => role.code)
