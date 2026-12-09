import { useState } from 'react'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Circle,
  LockKeyhole,
  Mail,
  MapPin,
  MonitorPlay,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import logoUrl from '../../assets/lomeza-logo.png'

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)

  if (parts.length === 0) {
    return 'L'
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function DemoLogin({ notice }: { notice?: string }) {
  const { demoEmployees = [], demoSignIn } = useAuth()
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const selectedEmployee =
    demoEmployees.find((employee) => employee.id === selectedId) ?? null

  const handleEnter = () => {
    if (selectedEmployee && demoSignIn) {
      demoSignIn(selectedEmployee)
    }
  }

  return (
    <div className="login-shell">
      <header className="login-topbar">
        <img
          className="login-logo"
          src={logoUrl}
          alt="Lomeza Group"
          width={720}
          height={326}
        />
        <span className="login-secure">
          <LockKeyhole aria-hidden="true" />
          Secure company sign-in
        </span>
      </header>

      <main className="login-main">
        <section className="login-hero">
          <p className="login-hero-eyebrow">Lomeza Mining Services</p>
          <h1>Welcome back</h1>
          <p>Sign in to access company announcements and updates.</p>
        </section>

        <div className="auth-card auth-card-wide login-card">
          <header className="login-card-header">
            <span className="login-card-icon" aria-hidden="true">
              <Users />
            </span>
            <div>
              <h2>Employee sign in</h2>
              <p>Select your profile to continue to the Communication Platform.</p>
            </div>
            <span className="login-count">
              {demoEmployees.length}{' '}
              {demoEmployees.length === 1 ? 'profile' : 'profiles'}
            </span>
          </header>

          {notice && (
            <div className="alert alert-info" role="status">
              <MonitorPlay aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <div
            className="demo-employee-list"
            role="radiogroup"
            aria-label="Select your profile"
          >
            {demoEmployees.map((employee) => {
              const selected = selectedEmployee?.id === employee.id
              const isNoticeboard = employee.roles.includes('noticeboard')

              return (
                <button
                  key={employee.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`demo-employee-card${
                    isNoticeboard ? ' is-noticeboard' : ''
                  }${selected ? ' is-selected' : ''}`}
                  onClick={() => setSelectedId(employee.id)}
                >
                  <span
                    className={`demo-employee-avatar${
                      isNoticeboard ? ' is-noticeboard' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {isNoticeboard ? (
                      <MonitorPlay />
                    ) : (
                      getInitials(employee.full_name)
                    )}
                  </span>

                  <span className="demo-employee-info">
                    <span className="demo-employee-name">
                      {employee.full_name}
                    </span>
                    <span className="demo-employee-meta">
                      <Mail aria-hidden="true" />
                      {employee.company_email}
                    </span>
                    {isNoticeboard && (
                      <span className="demo-employee-meta is-noticeboard">
                        <MonitorPlay aria-hidden="true" />
                        Opens the Digital Noticeboard
                      </span>
                    )}
                  </span>

                  <span className="demo-employee-badges">
                    <span className="demo-badge demo-badge-role">
                      {isNoticeboard ? (
                        <MonitorPlay aria-hidden="true" />
                      ) : (
                        <ShieldCheck aria-hidden="true" />
                      )}
                      {employee.roleLabel}
                    </span>
                    <span className="demo-badge demo-badge-location">
                      <MapPin aria-hidden="true" />
                      {employee.locationName}
                    </span>
                  </span>

                  <span className="demo-select-indicator" aria-hidden="true">
                    {selected ? <CheckCircle2 /> : <Circle />}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="demo-card-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handleEnter}
              disabled={!selectedEmployee}
            >
              {selectedEmployee
                ? `Continue as ${selectedEmployee.full_name.split(' ')[0]}`
                : 'Sign In'}
              <ArrowRight aria-hidden="true" />
            </button>
            {!selectedEmployee && (
              <p className="login-hint">Choose a profile above to continue</p>
            )}
          </div>
        </div>

        <ul className="login-features">
          <li>
            <span aria-hidden="true">
              <ShieldCheck />
            </span>
            <div>
              <strong>Role-based access</strong>
              <small>Tailored to every site and team</small>
            </div>
          </li>
          <li>
            <span aria-hidden="true">
              <LockKeyhole />
            </span>
            <div>
              <strong>Secure sign-in</strong>
              <small>Protected company access</small>
            </div>
          </li>
          <li>
            <span aria-hidden="true">
              <Building2 />
            </span>
            <div>
              <strong>Built for Lomeza</strong>
              <small>Made for our workforce</small>
            </div>
          </li>
        </ul>
      </main>

      <footer className="login-footer">
        Lomeza Mining Services · Internal use only
      </footer>
    </div>
  )
}
