import { lazy, Suspense, useEffect } from 'react'
import { AccessState, LoadingScreen } from './components/auth/AccessState'
import { ChangePassword } from './components/auth/ChangePassword'
import { DemoAuthProvider } from './components/auth/DemoAuthProvider'
import { DemoLogin } from './components/auth/DemoLogin'
import { Login } from './components/auth/Login'
import { isDemoModeEnabled } from './features/demo/demoMode'
import {
  getAppBaseUrl,
  getNoticeboardRequest,
  getNoticeboardUrl,
} from './features/noticeboard/noticeboardConfig'
import { NoticeboardRoute } from './features/noticeboard/NoticeboardRoute'
import { useAuth } from './hooks/useAuth'
import { AppLayout } from './layouts/AppLayout'
import { isNoticeboardAccount } from './utils/roles'

const AuthProvider = lazy(() =>
  import('./components/auth/AuthProvider').then((module) => ({
    default: module.AuthProvider,
  })),
)

const NOTICEBOARD_LOGIN_NOTICE =
  'Sign in with the noticeboard display account to open the Digital Noticeboard.'

function AppContent() {
  const {
    isLoading,
    session,
    employee,
    profileError,
    mustChangePassword,
    isPasswordRecovery,
    isDemoMode,
    retryProfile,
  } = useAuth()

  const noticeboardRoute = getNoticeboardRequest().isNoticeboard
  const noticeboardAccount = employee
    ? isNoticeboardAccount(employee)
    : false

  useEffect(() => {
    if (!employee) {
      return
    }

    if (noticeboardAccount && !noticeboardRoute) {
      window.history.replaceState(null, '', getNoticeboardUrl())
    } else if (!noticeboardAccount && noticeboardRoute) {
      window.history.replaceState(null, '', getAppBaseUrl())
    }
  }, [employee, noticeboardAccount, noticeboardRoute])

  const renderNoticeboard = (profile: NonNullable<typeof employee>) => {
    if (!profile.location_id) {
      return (
        <AccessState
          variant="warning"
          title="Noticeboard location missing"
          message="This noticeboard account does not have an assigned location. Ask an administrator to assign an active location before using this display."
          employee={profile}
        />
      )
    }

    return (
      <NoticeboardRoute
        locationId={profile.location_id}
        initialLocationName={profile.locationName}
      />
    )
  }

  const loginNotice = noticeboardRoute ? NOTICEBOARD_LOGIN_NOTICE : undefined

  if (isDemoMode) {
    if (!employee) {
      return <DemoLogin notice={loginNotice} />
    }

    if (noticeboardAccount) {
      return renderNoticeboard(employee)
    }

    return <AppLayout employee={employee} />
  }

  if (!session) {
    return isLoading ? <LoadingScreen /> : <Login notice={loginNotice} />
  }

  if (mustChangePassword || isPasswordRecovery) {
    return <ChangePassword />
  }

  if (isLoading) {
    return <LoadingScreen />
  }

  if (profileError) {
    return (
      <AccessState
        variant="error"
        title="Profile unavailable"
        message={profileError}
        employee={employee}
        onRetry={retryProfile}
      />
    )
  }

  if (!employee) {
    return (
      <AccessState
        variant="error"
        title="Access unavailable"
        message="We could not confirm your employee profile. Please try again or contact your administrator."
        onRetry={retryProfile}
      />
    )
  }

  if (!employee.is_active) {
    return (
      <AccessState
        variant="warning"
        title="Account inactive"
        message="Your Lomeza account is currently inactive, so access to the Communication Platform is unavailable. Please contact your administrator to restore access."
        employee={employee}
      />
    )
  }

  if (noticeboardAccount) {
    return renderNoticeboard(employee)
  }

  return <AppLayout employee={employee} />
}

export default function App() {
  if (isDemoModeEnabled) {
    return (
      <DemoAuthProvider>
        <AppContent />
      </DemoAuthProvider>
    )
  }

  return (
    <Suspense fallback={<LoadingScreen />}>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </Suspense>
  )
}
