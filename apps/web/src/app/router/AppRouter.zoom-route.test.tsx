// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const authState = {
  auth: {
    user: null as null | { id: string; role: string },
  },
}

const mockSessionOrchestrator = {
  authRestoreStatus: 'ready' as 'idle' | 'restoring' | 'ready' | 'failed',
  appState: 'authenticated' as 'booting' | 'auth_restoring' | 'authenticated' | 'guest' | 'expired' | 'recovery_required',
  canRunProtectedQueries: false,
}

const mockWithGuard = vi.fn((route: { path: string }) =>
  createElement('div', undefined, `GUARDED:${route.path}`),
)
let telegramRuntime = false

vi.mock('@/app/hooks', () => ({
  useAppSelector: (selector: (state: typeof authState) => unknown) => selector(authState),
}))

vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({
  useSessionOrchestrator: () => mockSessionOrchestrator,
}))

vi.mock('@/app/router/routeConfig', () => ({
  ADMIN_ROUTES: [
    {
      path: '/admin/ai-assistant',
      element: createElement('div', undefined, 'ADMIN_ROUTE'),
    },
  ],
  DASHBOARD_ROUTES: [
    {
      path: '/dashboard/vision',
      element: createElement('div', undefined, 'DASHBOARD_VISION'),
    },
    {
      path: '/dashboard/admin/studio',
      element: createElement('div', undefined, 'ADMIN_STUDIO'),
    },
  ],
  PROTECTED_ALIASES: [],
  devMode: true,
  toLegacyRouteRedirect: () => null,
  withGuard: (route: { path: string }) => mockWithGuard(route),
}))

vi.mock('@/app/router/routePages', () => ({
  AbTestLandingRouteView: () => createElement('div', undefined, 'AB_TEST_LANDING'),
  TestPage: () => createElement('div', undefined, 'AB_TEST_PAGE'),
  FocusRouteView: () => createElement('div', undefined, 'FOCUS_ROUTE WEBSITE_FOOTER'),
  InfoPage: () => createElement('div', undefined, 'PRIVACY_INFO_PAGE'),
  MiniAppPage: () => createElement('div', undefined, 'MINIAPP_PAGE'),
}))

vi.mock('@/features/social/utils/telegramWebApp', () => ({
  isTelegramMiniApp: (pathname?: string) => telegramRuntime || Boolean(pathname?.startsWith('/miniapp')),
}))

vi.mock('@/features/landings/focus/content/constants', () => ({
  FOCUS_ALIAS_ROUTE: '/focus',
  FOCUS_ROUTE: '/focus',
}))

vi.mock('@/features/user/userMenu/LoadingFallback', () => ({
  default: () => createElement('div', undefined, 'LOADING_FALLBACK'),
}))

vi.mock('@/layout/MainLayout', async () => {
  const React = await import('react')
  const { Outlet } = await import('react-router-dom')
  return {
    default: () => React.createElement(Outlet),
  }
})

vi.mock('@/features/zoom/routes/MiniAppCalendarRoute', async () => {
  const React = await import('react')
  const { useLocation } = await import('react-router-dom')

  return {
    default: () => {
      const location = useLocation()
      return React.createElement(
        'div',
        undefined,
        `CLEAN_ZOOM_ROUTE:${location.pathname}${location.search}`,
      )
    },
  }
})

vi.mock('@/components/miniapp/MiniAppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/features/daily-cycle/components/DailyCycleFlowScreen', () => ({ DailyCycleFlow: () => createElement('div', undefined, 'DAILY_CYCLE_MOUNTED') }))

describe('AppRouter route access boundary', () => {
  beforeAll(() => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    })
  })

  beforeEach(() => {
    telegramRuntime = false
    mockSessionOrchestrator.appState = 'authenticated'
  })

  it.each([
    ['restoring', 'auth_restoring'],
    ['failed', 'expired'],
  ] as const)('does not mount daily cycle while session is %s', async (status, appState) => {
    mockSessionOrchestrator.authRestoreStatus = status
    mockSessionOrchestrator.appState = appState
    const { default: AppRouter } = await import('./AppRouter')
    const markup = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/miniapp/daily-cycle?session=morning'] }, createElement(AppRouter)))
    expect(markup).not.toContain('DAILY_CYCLE_MOUNTED')
    expect(markup).toContain(status === 'failed' ? 'Відкрийте Mini App знову' : 'Синхронізуємо вхід')
  })

  it('mounts daily cycle after session restoration', async () => {
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    mockSessionOrchestrator.appState = 'authenticated'
    const { default: AppRouter } = await import('./AppRouter')
    const markup = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/miniapp/daily-cycle?session=morning'] }, createElement(AppRouter)))
    expect(markup).toContain('DAILY_CYCLE_MOUNTED')
  })

  it('/ab-test renders publicly without authentication', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/ab-test'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('AB_TEST_LANDING')
    expect(markup).not.toContain('FOCUS_ROUTE')
  })

  it('/focus renders publicly without authentication', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/focus'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('FOCUS_ROUTE')
    expect(markup).toContain('WEBSITE_FOOTER')
  })

  it('/privacy renders the public InfoPage instead of falling through to Focus', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/privacy'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('PRIVACY_INFO_PAGE')
    expect(markup).not.toContain('FOCUS_ROUTE')
    expect(mockWithGuard).not.toHaveBeenCalled()
  })

  it('keeps Telegram privacy public, outside the AI tab, and returns to the previous Mini App route on Back', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    telegramRuntime = true
    const { default: AppRouter } = await import('./AppRouter')
    const container = document.createElement('div')
    const root = createRoot(container)
    const HistoryControls = () => {
      const location = useLocation()
      const navigate = useNavigate()
      return createElement('button', { type: 'button', onClick: () => navigate(-1) }, location.pathname)
    }

    await act(async () => root.render(createElement(
      MemoryRouter,
      { initialEntries: ['/miniapp/tracker', '/privacy'], initialIndex: 1 },
      createElement(HistoryControls),
      createElement(AppRouter),
    )))

    expect(container.textContent).toContain('/privacy')
    expect(container.textContent).toContain('PRIVACY_INFO_PAGE')
    expect(container.textContent).not.toContain('MINIAPP_PAGE')

    await act(async () => (container.querySelector('button') as HTMLButtonElement).click())

    expect(container.textContent).toContain('/miniapp/tracker')
    expect(container.textContent).toContain('MINIAPP_PAGE')
    await act(async () => root.unmount())
  })

  it('/miniapp/zoom-calendar keeps the Mini App shell after auth failure', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'failed'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/miniapp/zoom-calendar'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('CLEAN_ZOOM_ROUTE:/miniapp/zoom-calendar')
    expect(markup).not.toContain('FOCUS_ROUTE')
    expect(markup).not.toContain('WEBSITE_FOOTER')
    expect(markup).not.toContain('MINIAPP_PAGE')
  })


  it('keeps Telegram Mini App in its shell after auth restore fails', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'failed'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/miniapp/zoom-calendar?tgWebAppPlatform=tdesktop'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('CLEAN_ZOOM_ROUTE:/miniapp/zoom-calendar?tgWebAppPlatform=tdesktop')
    expect(markup).not.toContain('FOCUS_ROUTE')
    expect(markup).not.toContain('WEBSITE_FOOTER')
  })

  it('/miniapp/zoom-calendar?intent=booking preserves pathname and search for a valid Telegram session', async () => {
    authState.auth.user = { id: 'user-1', role: 'USER' }
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    mockSessionOrchestrator.canRunProtectedQueries = true
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/miniapp/zoom-calendar?intent=booking'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('CLEAN_ZOOM_ROUTE:/miniapp/zoom-calendar?intent=booking')
  })

  it('unknown non-public website routes redirect safely to /focus', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/products/demo-course'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('FOCUS_ROUTE')
    expect(markup).not.toContain('AB_TEST_LANDING')
  })

  it('admin routes still go through the existing guarded branch', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    mockWithGuard.mockClear()
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/admin/ai-assistant'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('GUARDED:/admin/ai-assistant')
    expect(mockWithGuard).toHaveBeenCalled()
  })

  it('/app/dashboard/admin/studio stays inside the protected dashboard branch', async () => {
    authState.auth.user = { id: 'admin-1', role: 'SUPERADMIN' }
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    mockWithGuard.mockClear()
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/app/dashboard/admin/studio?tab=agents&item=agents.overview'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('GUARDED:/dashboard/admin/studio')
    expect(markup).not.toContain('FOCUS_ROUTE')
    expect(mockWithGuard).toHaveBeenCalled()
  })

  it('authentication restoring does not redirect miniapp routes prematurely', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'restoring'
    mockSessionOrchestrator.canRunProtectedQueries = false
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/miniapp/zoom-calendar?intent=booking'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('CLEAN_ZOOM_ROUTE:/miniapp/zoom-calendar?intent=booking')
    expect(markup).not.toContain('FOCUS_ROUTE')
  })

  it('/ab-test child routes remain public under the same namespace contract', async () => {
    authState.auth.user = null
    mockSessionOrchestrator.authRestoreStatus = 'ready'
    const { default: AppRouter } = await import('./AppRouter')

    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/ab-test/result'] },
        createElement(AppRouter),
      ),
    )

    expect(markup).toContain('AB_TEST_PAGE')
  })
})
