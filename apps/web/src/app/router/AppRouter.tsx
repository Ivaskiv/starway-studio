import { isProtectedPath } from '@/app/router/pathAccess'
import {
  ADMIN_ROUTES,
  DASHBOARD_ROUTES,
  PROTECTED_ALIASES,
  toLegacyRouteRedirect,
  withGuard,
} from '@/app/router/routeConfig'
import {
  AbTestLandingRouteView,
  TestPage,
  FocusRouteView,
  InfoPage,
  MiniAppPage,
} from '@/app/router/routePages'
import { ROUTES, toAppRoutePath } from '@/config/routes'
import {
  FOCUS_ALIAS_ROUTE,
  FOCUS_ROUTE,
} from '@/features/landings/focus/content/constants'
import { isTelegramMiniApp } from '@/features/social/utils/telegramWebApp'
import MiniAppCalendarRoute from '@/features/zoom/routes/MiniAppCalendarRoute'
import MiniAppLayout from '@/components/miniapp/MiniAppLayout'
import { DailyCycleFlow } from '@/features/daily-cycle/components/DailyCycleFlowScreen'
import { useSessionOrchestrator } from '@/features/auth/context/SessionOrchestratorContext'
import MainLayout from '@/layout/MainLayout'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { MiniAppEntryRedirect } from './MiniAppEntryRedirect'

const HOME_ALIASES = ['/home', '/landing', '/welcome'] as const
const TASK_REDIRECT_PATHS = ['/task', '/tasks', '/planner'] as const
const MINIAPP_TASK_TARGET = '/miniapp/mentor?section=tasks'
const MINIAPP_ZOOM_TARGET = '/miniapp/zoom-calendar'
const MINIAPP_MENTOR_TARGET = '/miniapp/mentor'

function isPublicWebsiteRoute(pathname: string): boolean {
  return (
    pathname === FOCUS_ROUTE ||
    pathname === FOCUS_ALIAS_ROUTE ||
    pathname === '/privacy' ||
    pathname === ROUTES.AB_TEST ||
    pathname.startsWith(`${ROUTES.AB_TEST}/`)
  )
}

function isTelegramMiniAppRoute(pathname: string): boolean {
  return (
    pathname === ROUTES.MINIAPP ||
    pathname.startsWith(`${ROUTES.MINIAPP}/`) ||
    pathname === '/zoom' ||
    pathname === '/zoom-calendar' ||
    pathname === '/task' ||
    pathname === '/tasks' ||
    pathname === '/planner' ||
    pathname === '/content'
  )
}

function resolveTelegramRuntimeTarget(
  pathname: string,
  search: string
): string {
  if (pathname.startsWith('/dashboard/ai-mentor')) {
    return `${MINIAPP_MENTOR_TARGET}${search}`
  }

  if (
    pathname.startsWith('/dashboard/profile') ||
    pathname.startsWith('/dashboard/settings')
  ) {
    return `/miniapp/profile${search}`
  }

  if (
    pathname.startsWith('/dashboard/progress') ||
    pathname.startsWith('/dashboard/journal')
  ) {
    return `/miniapp/tracker${search}`
  }

  return MINIAPP_ZOOM_TARGET
}

function renderAbTestRoutes() {
  return (
    <>
      <Route path={ROUTES.AB_TEST} element={<AbTestLandingRouteView />} />
      <Route path={ROUTES.AB_TEST_QUIZ} element={<TestPage />} />
      <Route path={`${ROUTES.AB_TEST_QUIZ}/*`} element={<TestPage />} />
      <Route path="/ab-test/result" element={<TestPage />} />
      <Route path="/ab-test/result/*" element={<TestPage />} />
    </>
  )
}

// function renderHomeAliasRoutes() {
//   return HOME_ALIASES.map((path) => <Route key={path} path={path} element={<HomePage />} />)
// }

function renderTaskRedirectRoutes() {
  return TASK_REDIRECT_PATHS.map((path) => (
    <Route
      key={path}
      path={path}
      element={<Navigate to={MINIAPP_TASK_TARGET} replace />}
    />
  ))
}

function PublicMiniAppRoute() {
  return <MiniAppPage />
}

function MiniAppDailyCycleRoute() {
  const { appState, authRestoreStatus } = useSessionOrchestrator()
  const restoring = authRestoreStatus === 'idle' || authRestoreStatus === 'restoring' || appState === 'booting' || appState === 'auth_restoring'

  return (
    <MiniAppLayout activeTab="tracker">
      {restoring ? (
        <p role="status">Синхронізуємо вхід…</p>
      ) : appState === 'authenticated' && authRestoreStatus === 'ready' ? (
        <DailyCycleFlow embedded />
      ) : (
        <p role="alert">Не вдалося відновити вхід. Відкрийте Mini App знову через Telegram.</p>
      )}
    </MiniAppLayout>
  )
}

function PublicWebsiteRouter() {
  return (
    <Routes>
      {renderAbTestRoutes()}
      <Route path="/privacy" element={<InfoPage />} />
      <Route path={FOCUS_ROUTE} element={<FocusRouteView />} />
      {FOCUS_ALIAS_ROUTE !== FOCUS_ROUTE ? (
        <Route
          path={FOCUS_ALIAS_ROUTE}
          element={<Navigate to={FOCUS_ROUTE} replace />}
        />
      ) : null}
      <Route path="*" element={<FocusRouteView />} />
    </Routes>
  )
}

function TelegramMiniAppRouter() {
  return (
    <Routes>
      <Route
        path="/miniapp"
        element={<MiniAppEntryRedirect />}
      />
      <Route
        path="/miniapp/zoom-calendar"
        element={<MiniAppCalendarRoute />}
      />
      <Route
        path="/miniapp/daily-cycle"
        element={<MiniAppDailyCycleRoute />}
      />
      <Route path="/miniapp/*" element={<PublicMiniAppRoute />} />
      {renderTaskRedirectRoutes()}
      <Route
        path="/content"
        element={<Navigate to="/miniapp/library" replace />}
      />
      <Route
        path="/zoom"
        element={<Navigate to={MINIAPP_ZOOM_TARGET} replace />}
      />
      <Route
        path="/zoom-calendar"
        element={<Navigate to={MINIAPP_ZOOM_TARGET} replace />}
      />
      <Route path="*" element={<Navigate to={FOCUS_ROUTE} replace />} />
    </Routes>
  )
}

function ProtectedAppRouter() {
  const protectedRoutes = [...DASHBOARD_ROUTES, ...PROTECTED_ALIASES]

  return (
    <Routes>
      <Route element={<MainLayout dashboard />}>
        <Route
          path="/zoom"
          element={<Navigate to={MINIAPP_ZOOM_TARGET} replace />}
        />
        <Route
          path="/zoom-calendar"
          element={<Navigate to={MINIAPP_ZOOM_TARGET} replace />}
        />
        <Route
          path="/miniapp/zoom-calendar"
          element={<MiniAppCalendarRoute />}
        />
        {protectedRoutes.map((route) => (
          <Route
            key={route.path}
            path={
              route.path.startsWith('/dashboard')
                ? toAppRoutePath(route.path)
                : route.path
            }
            element={withGuard(route)}
          />
        ))}
        {ADMIN_ROUTES.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={withGuard(route)}
          />
        ))}
        {DASHBOARD_ROUTES.map((route) => (
          <Route
            key={`legacy:${route.path}`}
            path={route.path}
            element={withGuard({
              ...route,
              element: toLegacyRouteRedirect(route.path),
              ability: route.ability ?? 'dashboard.view',
            })}
          />
        ))}
      </Route>
      {/* <Route
        path="*"
        element={<Navigate to={devMode ? toAppRoutePath('/dashboard') : ROUTES.HOME} replace />}
      /> */}
    </Routes>
  )
}

export default function AppRouter() {
  const location = useLocation()
  const isTelegramRuntime = isTelegramMiniApp(location.pathname)
  const isMiniAppRoute = isTelegramMiniAppRoute(location.pathname)

  if (
    isTelegramRuntime &&
    !isMiniAppRoute &&
    !isProtectedPath(location.pathname) &&
    !isPublicWebsiteRoute(location.pathname)
  ) {
    return (
      <Navigate
        to={resolveTelegramRuntimeTarget(location.pathname, location.search)}
        replace
      />
    )
  }

  if (isMiniAppRoute) {
    return <TelegramMiniAppRouter />
  }
  if (isProtectedPath(location.pathname)) {
    return <ProtectedAppRouter />
  }

  if (isPublicWebsiteRoute(location.pathname)) {
    return <PublicWebsiteRouter />
  }

  return <PublicWebsiteRouter />
}
