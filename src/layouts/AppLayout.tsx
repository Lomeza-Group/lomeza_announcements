import { lazy, Suspense, useState } from 'react'
import type { ReactNode } from 'react'
import type { EmployeeProfile } from '../types/auth'
import { LoadingScreen } from '../components/auth/AccessState'
import { Sidebar } from '../components/layout/Sidebar'
import { Topbar } from '../components/layout/Topbar'
import { EmployeeDirectory } from '../features/administration/EmployeeDirectory'
import { LocationManagement } from '../features/administration/LocationManagement'
import { RoleManagement } from '../features/administration/RoleManagement'
import { AnnouncementEditor } from '../features/announcements/AnnouncementEditor'
import { AnnouncementFeed } from '../features/announcements/AnnouncementFeed'
import { AnnouncementManagement } from '../features/announcements/AnnouncementManagement'
import { useAnnouncements } from '../features/announcements/announcementsContext'
import { AnnouncementsProvider } from '../features/announcements/AnnouncementsProvider'
import { MyAcknowledgements } from '../features/announcements/MyAcknowledgements'
import { Dashboard } from '../features/dashboard/Dashboard'
import { isDemoModeEnabled } from '../features/demo/demoMode'
import { useEmployees } from '../features/employees/employeesContext'
import { EmployeesProvider } from '../features/employees/EmployeesProvider'
import { LocationsProvider } from '../features/locations/LocationsProvider'
import {
  canAccessAdministration,
  canAccessEmployeeOverview,
  canManageAnnouncements,
} from '../utils/roles'
import { VIEW_TITLES } from './navigation'
import type { AppView } from './navigation'

// These modules import the Supabase client, which throws when the environment
// variables are missing (demo mode). Loading them lazily keeps demo mode safe.
const SupabaseLocationsProvider = lazy(() =>
  import('../features/locations/SupabaseLocationsProvider').then((module) => ({
    default: module.SupabaseLocationsProvider,
  })),
)
const SupabaseAnnouncementsProvider = lazy(() =>
  import('../features/announcements/SupabaseAnnouncementsProvider').then(
    (module) => ({ default: module.SupabaseAnnouncementsProvider }),
  ),
)
const NotificationBell = lazy(() =>
  import('../features/notifications/NotificationBell').then((module) => ({
    default: module.NotificationBell,
  })),
)

function isViewAllowed(view: AppView, employee: EmployeeProfile): boolean {
  switch (view) {
    case 'dashboard':
    case 'acknowledgements':
      return canAccessEmployeeOverview(employee)
    case 'manage':
    case 'create':
      return canManageAnnouncements(employee)
    case 'administration':
    case 'roles':
    case 'locations':
      return canAccessAdministration(employee)
    default:
      return true
  }
}

export function AppLayout({ employee }: { employee: EmployeeProfile }) {
  if (isDemoModeEnabled) {
    return (
      <EmployeesProvider currentEmployeeId={employee.id}>
        <LocationsProvider>
          <AnnouncementsProvider employee={employee}>
            <AppShell employee={employee} />
          </AnnouncementsProvider>
        </LocationsProvider>
      </EmployeesProvider>
    )
  }

  // Real mode: announcements and locations come from Supabase.
  return (
    <EmployeesProvider currentEmployeeId={employee.id}>
      <Suspense fallback={<LoadingScreen />}>
        <SupabaseLocationsProvider>
          <SupabaseAnnouncementsProvider employee={employee}>
            <AppShell employee={employee} />
          </SupabaseAnnouncementsProvider>
        </SupabaseLocationsProvider>
      </Suspense>
    </EmployeesProvider>
  )
}

function LoadErrorBanner(): ReactNode {
  const { loadError } = useAnnouncements()

  if (!loadError) {
    return null
  }

  return (
    <p className="field-error" role="alert">
      {loadError}
    </p>
  )
}

function AppShell({ employee }: { employee: EmployeeProfile }) {
  const { getEmployeeById } = useEmployees()
  const effectiveEmployee = getEmployeeById(employee.id) ?? employee

  const [view, setView] = useState<AppView>('announcements')
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const activeView = isViewAllowed(view, effectiveEmployee) ? view : 'announcements'

  const navigate = (next: AppView) => {
    setView(next)
    setDrawerOpen(false)
  }

  return (
    <div className={`app-shell${collapsed ? ' is-collapsed' : ''}`}>
      <Sidebar
        employee={effectiveEmployee}
        activeView={activeView}
        onNavigate={navigate}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />
      {drawerOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="app-shell-body">
        <Topbar
          title={VIEW_TITLES[activeView]}
          employee={effectiveEmployee}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((current) => !current)}
          onToggleDrawer={() => setDrawerOpen(true)}
        />

        {!isDemoModeEnabled && canManageAnnouncements(effectiveEmployee) && (
          <Suspense fallback={null}>
            <NotificationBell onOpen={() => navigate('manage')} />
          </Suspense>
        )}

        <main className="app-content">
          <LoadErrorBanner />
          {activeView === 'dashboard' && (
            <Dashboard employee={effectiveEmployee} onNavigate={navigate} />
          )}
          {activeView === 'announcements' && (
            <AnnouncementFeed employee={effectiveEmployee} />
          )}
          {activeView === 'acknowledgements' && (
            <MyAcknowledgements employee={effectiveEmployee} />
          )}
          {activeView === 'manage' && (
            <AnnouncementManagement employee={effectiveEmployee} />
          )}
          {activeView === 'create' && (
            <AnnouncementEditor
              employee={effectiveEmployee}
              onCancel={() => navigate('manage')}
              onSaved={() => navigate('manage')}
            />
          )}
          {activeView === 'administration' && (
            <EmployeeDirectory employee={effectiveEmployee} />
          )}
          {activeView === 'roles' && (
            <RoleManagement employee={effectiveEmployee} />
          )}
          {activeView === 'locations' && (
            <LocationManagement employee={effectiveEmployee} />
          )}
        </main>
      </div>
    </div>
  )
}