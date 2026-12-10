import { useState } from 'react'
import type { FormEvent } from 'react'
import { Copy, UserPlus, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useEmployees } from '../employees/employeesContext'
import type { RoleDefinition } from '../employees/roleDefinitions'
import { useLocations } from '../locations/locationsContext'

interface CreateUserResult {
  userId: string
  employeeId: string
  email: string
  fullName: string
  temporaryPassword: string
}

interface CreateUserFormProps {
  onCancel: () => void
}

async function readFunctionError(error: unknown): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const context = (error as { context?: Response }).context

    if (context) {
      try {
        const body = (await context.json()) as { error?: string }

        if (body.error) {
          return body.error
        }
      } catch {
        return 'Unable to create the user.'
      }
    }
  }

  return error instanceof Error ? error.message : 'Unable to create the user.'
}

function selectableRoles(roles: RoleDefinition[]): RoleDefinition[] {
  return roles.filter((role) =>
    ['employee', 'publisher', 'admin', 'noticeboard'].includes(role.code),
  )
}

export function CreateUserForm({ onCancel }: CreateUserFormProps) {
  const { locations } = useLocations()
  const { roleDefinitions, reloadEmployees } = useEmployees()

  const locationOptions = locations
    .filter((location) => location.is_active && location.is_assignable)
    .sort((a, b) => a.name.localeCompare(b.name))
  const roles = selectableRoles(roleDefinitions)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [locationCode, setLocationCode] = useState(
    locationOptions[0]?.code ?? '',
  )
  const [roleCode, setRoleCode] = useState('employee')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CreateUserResult | null>(null)
  const [copied, setCopied] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!fullName.trim() || !email.trim() || !locationCode) {
      setError('Enter a full name, email and location.')
      return
    }

    setIsSubmitting(true)
    setError(null)
    setCopied(false)

    const { data, error: functionError } = await supabase.functions.invoke(
      'admin-create-user',
      {
        body: {
          email: email.trim(),
          fullName: fullName.trim(),
          locationCode,
          roleCodes: [roleCode],
        },
      },
    )

    if (functionError) {
      setError(await readFunctionError(functionError))
      setIsSubmitting(false)
      return
    }

    const created = data as CreateUserResult
    setResult(created)
    setIsSubmitting(false)
    await reloadEmployees()
  }

  const copyPassword = async () => {
    if (!result) {
      return
    }

    try {
      await navigator.clipboard.writeText(result.temporaryPassword)
      setCopied(true)
    } catch {
      setError('Copy the password manually from the field.')
    }
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div
        className="modal-card modal-card-form"
        role="dialog"
        aria-modal="true"
        aria-label="Create user"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            {result ? 'User created' : 'Create user'}
          </h2>
          <button
            type="button"
            className="modal-close"
            onClick={onCancel}
            aria-label="Close"
          >
            <X aria-hidden="true" />
          </button>
        </div>

        {result ? (
          <>
            <div className="alert alert-success" role="status">
              {result.fullName} can now sign in with {result.email}.
            </div>

            <div className="form-field">
              <label htmlFor="default-password">Default password</label>
              <input
                id="default-password"
                className="editor-input"
                value={result.temporaryPassword}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>

            <p className="auth-help">
              This is the shared company password. Share it with the user; it
              does not need to be changed on first sign-in.
            </p>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            <div className="editor-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void copyPassword()}
              >
                <Copy aria-hidden="true" />
                {copied ? 'Copied' : 'Copy password'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onCancel}
              >
                Done
              </button>
            </div>
          </>
        ) : (
          <form className="employee-form" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="new-user-name">Full name</label>
              <input
                id="new-user-name"
                className="editor-input"
                value={fullName}
                onChange={(event) => {
                  setFullName(event.target.value)
                  setError(null)
                }}
                placeholder="Employee full name"
              />
            </div>

            <div className="form-field">
              <label htmlFor="new-user-email">Company email</label>
              <input
                id="new-user-email"
                type="email"
                className="editor-input"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setError(null)
                }}
                placeholder="name@lomeza.co.za"
                spellCheck={false}
              />
            </div>

            <div className="form-field">
              <label htmlFor="new-user-location">Location</label>
              <select
                id="new-user-location"
                className="editor-select"
                value={locationCode}
                onChange={(event) => {
                  setLocationCode(event.target.value)
                  setError(null)
                }}
                disabled={locationOptions.length === 0}
              >
                {locationOptions.length === 0 ? (
                  <option value="">No assignable locations available</option>
                ) : (
                  locationOptions.map((location) => (
                    <option key={location.id} value={location.code}>
                      {location.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="new-user-role">Primary role</label>
              <select
                id="new-user-role"
                className="editor-select"
                value={roleCode}
                onChange={(event) => setRoleCode(event.target.value)}
              >
                {roles.map((role) => (
                  <option key={role.code} value={role.code}>
                    {role.name}
                  </option>
                ))}
              </select>
            </div>

            <p className="auth-help">
              The shared company password will be applied. It will be shown
              after the account is created.
            </p>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            <div className="editor-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting || locationOptions.length === 0}
              >
                <UserPlus aria-hidden="true" />
                {isSubmitting ? 'Creating user...' : 'Create user'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onCancel}
                disabled={isSubmitting}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
