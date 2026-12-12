import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

const routeState = {
  auth: {
    user: null as
      | null
      | {
          id: string
          role: 'USER' | 'EXPERT' | 'ADMIN' | 'SUPERADMIN'
          activeRole: 'USER' | 'EXPERT' | 'ADMIN' | 'SUPERADMIN'
          expertId?: string | null
          access?: {
            plan: 'free' | 'trial' | 'paid'
            isPaid: boolean
            isTrial: boolean
          }
        },
    role: null as null | 'USER' | 'EXPERT' | 'ADMIN' | 'SUPERADMIN',
  },
}

const userCalendarController = {
  calls: 0,
}

const sessionOrchestrator = {
  authRestoreStatus: 'ready' as 'idle' | 'restoring' | 'ready' | 'failed',
  restoreSession: vi.fn(),
}

vi.mock('@/app/hooks', () => ({
  useAppSelector: (
    selector: (state: typeof routeState) => unknown
  ) => selector(routeState),
}))

vi.mock('@/features/auth/services/auth.slice', () => ({
  selectCurrentUser: (state: typeof routeState) => state.auth.user,
  selectUserRole: (state: typeof routeState) => state.auth.role,
}))

vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({
  useSessionOrchestrator: () => sessionOrchestrator,
}))

vi.mock('@/features/auth/hooks/useSystemState', () => ({
  useSystemState: () => ({
    getModuleAccess: () => ({ isLocked: true }),
    hasCoreAccess: false,
  }),
}))

vi.mock('@/features/zoom/CoachZoomPanel', () => ({
  CoachZoomPanel: ({ expertId, requestId, targetSessionId, targetScheduledAt, targetCompletionMode }: { expertId: string | null; requestId?: string | null; targetSessionId?: string | null; targetScheduledAt?: string | null; targetCompletionMode?: string | null }) =>
    createElement('section', undefined, `COACH_ZOOM_PANEL:${expertId ?? 'null'}:${requestId ?? 'none'}:${targetSessionId ?? 'none'}:${targetScheduledAt ?? 'none'}:${targetCompletionMode ?? 'none'}`),
}))

vi.mock('@/features/zoom/UserZoomPanel', () => ({
  UserZoomPanel: ({ userId }: { userId: string }) =>
    createElement('section', undefined, `USER_ZOOM_PANEL:${userId}`),
}))

vi.mock('@/features/zoom/hooks/useMiniAppCalendar', () => ({
  useMiniAppCalendar: () => {
    userCalendarController.calls += 1

    return {}
  },
}))

vi.mock('@/features/zoom/components/mini-app/CalendarView', () => ({
  CalendarView: () =>
    createElement('section', undefined, 'Доступ до Zoom ще не підтверджено'),
}))

vi.mock('@/layout/DashboardSideRails', () => ({
  default: () => createElement('aside', undefined, 'SIDE_RAILS'),
}))

async function renderMiniAppCalendarRoute(initialEntry = '/miniapp/zoom-calendar') {
  const { default: MiniAppCalendarRoute } = await import('@/features/zoom/routes/MiniAppCalendarRoute')

  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [initialEntry] },
      createElement(MiniAppCalendarRoute),
    ),
  )
}

describe('MiniAppCalendarRoute', () => {
  afterEach(() => {
    routeState.auth.user = null
    routeState.auth.role = null
    userCalendarController.calls = 0
    sessionOrchestrator.authRestoreStatus = 'ready'
    sessionOrchestrator.restoreSession.mockReset()
  })

  it('routes EXPERT without FOCUS subscription to coach calendar management with coach bottom nav', async () => {
    routeState.auth.user = {
      id: 'expert-user',
      role: 'EXPERT',
      activeRole: 'EXPERT',
      expertId: 'expert-1',
    }
    routeState.auth.role = 'EXPERT'

    const markup = await renderMiniAppCalendarRoute()

    expect(markup).toContain('COACH_ZOOM_PANEL:expert-1:none')
    expect(markup).not.toContain('COACH calendar')
    expect(markup).not.toContain('USER calendar')
    expect(markup).toContain('data-miniapp-nav-variant="coach"')
    expect(markup).toContain('aria-label="Coach Mini App navigation"')
    expect(markup).toContain('Календар')
    expect(markup).toContain('Учасники')
    expect(markup).toContain('Battle')
    expect(markup).toContain('Аналітика')
    expect(markup).toContain('Ще')
    const nav = markup.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/g) ?? []
    expect(nav).toHaveLength(1)
    const buttons = nav[0].match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []
    expect(buttons.map((button) => button.replace(/<[^>]*>/g, ''))).toEqual([
      'Календар', 'Учасники', 'Battle', 'Аналітика', 'Ще',
    ])
    expect(buttons[0]).toContain('aria-current="page"')
    expect(markup).not.toContain('data-miniapp-nav-variant="user"')
    expect(markup.match(/miniapp-bottomnav-shell/g)).toHaveLength(1)
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1)
    expect(markup).toMatch(/aria-current="page"[\s\S]*Календар/)
    expect(markup).toContain('pb-32')
    expect(markup).toContain('pb-28')
    expect(markup).not.toContain('Starway / Навчання')
    expect(markup).not.toContain('Навчання')
    expect(markup).not.toContain('Інструменти')
    expect(markup).not.toContain('Компанія')
    expect(markup).not.toContain('Підтримка')
    expect(markup).not.toContain('Privacy')
    expect(markup).not.toContain('Terms')
    expect(markup).not.toContain('Cookies')
    expect(markup).not.toContain('Доступ до Zoom ще не підтверджено')
    expect(userCalendarController.calls).toBe(0)
  })

  it('routes SUPERADMIN in coach context to coach calendar management', async () => {
    routeState.auth.user = {
      id: 'superadmin-user',
      role: 'SUPERADMIN',
      activeRole: 'SUPERADMIN',
      expertId: null,
    }
    routeState.auth.role = 'SUPERADMIN'

    const markup = await renderMiniAppCalendarRoute()

    expect(markup).toContain('COACH_ZOOM_PANEL:null')
    expect(markup).toContain('data-miniapp-nav-variant="coach"')
    expect(markup).not.toContain('Доступ до Zoom ще не підтверджено')
    expect(userCalendarController.calls).toBe(0)
  })

  it('keeps USER bottom-navigation clearance owned by MiniAppLayout', async () => {
    routeState.auth.user = {
      id: 'user-1',
      role: 'USER',
      activeRole: 'USER',
    }
    routeState.auth.role = 'USER'

    const markup = await renderMiniAppCalendarRoute()

    expect(markup).toContain(
      '<div class="min-w-0 flex-1 overflow-y-auto pb-32"><main class="mx-auto w-full max-w-6xl px-4 py-4 pb-28"><section>USER_ZOOM_PANEL:user-1</section></main></div>',
    )
    expect(markup).toContain('data-miniapp-nav-variant="user"')
    expect(markup.match(/miniapp-bottomnav-shell/g)).toHaveLength(1)
  })

  it('derives the active Battle tab from the existing coach section URL', async () => {
    routeState.auth.user = {
      id: 'expert-user',
      role: 'EXPERT',
      activeRole: 'EXPERT',
      expertId: 'expert-1',
    }
    routeState.auth.role = 'EXPERT'

    const markup = await renderMiniAppCalendarRoute('/miniapp/zoom-calendar#battle')
    const nav = markup.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? ''
    const buttons = nav.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []

    expect(buttons[2]).toContain('aria-current="page"')
    expect(buttons[2]).toContain('Battle')
    expect(buttons[0]).not.toContain('aria-current="page"')
  })

  it('passes a requestId only into the authenticated Coach calendar', async () => {
    routeState.auth.user = {
      id: 'expert-user',
      role: 'EXPERT',
      activeRole: 'EXPERT',
      expertId: 'expert-1',
    }
    routeState.auth.role = 'EXPERT'

    const markup = await renderMiniAppCalendarRoute(
      '/miniapp/zoom-calendar?zoomRole=coach&requestId=request-42',
    )

    expect(markup).toContain('COACH_ZOOM_PANEL:expert-1:request-42:none:none')
  })

  it('passes the canonical attention target identity into the authenticated Coach calendar', async () => {
    routeState.auth.user = {
      id: 'expert-user', role: 'EXPERT', activeRole: 'EXPERT', expertId: 'expert-1',
    }
    routeState.auth.role = 'EXPERT'

    const markup = await renderMiniAppCalendarRoute(
      '/miniapp/zoom-calendar?zoomRole=coach&sessionId=session-42&scheduledAt=2026-10-19T17%3A00%3A00.000Z',
    )

    expect(markup).toContain('COACH_ZOOM_PANEL:expert-1:none:session-42:2026-10-19T17:00:00.000Z')
  })

  it.each(['manual', 'auto'])('passes the %s completion intent only to the authenticated coach panel', async (mode) => {
    routeState.auth.user = { id: 'expert-user', role: 'EXPERT', activeRole: 'EXPERT', expertId: 'expert-1' }
    routeState.auth.role = 'EXPERT'
    const markup = await renderMiniAppCalendarRoute(`/miniapp/zoom-calendar?zoomRole=coach&sessionId=session-42&scheduledAt=2026-10-19T17%3A00%3A00.000Z&completion=${mode}`)
    expect(markup).toContain(`session-42:2026-10-19T17:00:00.000Z:${mode}`)
  })

  it('keeps every Coach nav item on a concrete calendar section route', () => {
    const layoutSource = readFileSync(
      new URL('../../../../src/components/miniapp/MiniAppLayout.tsx', import.meta.url),
      'utf8',
    )
    const routeSource = readFileSync(
      new URL('../../../../src/features/zoom/routes/MiniAppCalendarRoute.tsx', import.meta.url),
      'utf8',
    )
    const userHomeSource = readFileSync(
      new URL('../../../../src/features/zoom/tabs/HomeTab.tsx', import.meta.url),
      'utf8',
    )
    const accessActionSource = readFileSync(
      new URL('../../../../src/features/zoom/hooks/useAccessActions.ts', import.meta.url),
      'utf8',
    )

    expect(layoutSource).toContain("'#participants': 'participants'")
    expect(layoutSource).toContain("'#battle': 'battle'")
    expect(layoutSource).toContain("'#analytics': 'analytics'")
    expect(layoutSource).toContain("'#more': 'more'")
    expect(layoutSource).toContain('navigate(`${COACH_ZOOM_ROUTE}#${tab}`)')
    expect(layoutSource).toContain("const COACH_ZOOM_ROUTE = '/miniapp/zoom-calendar?zoomRole=coach'")
    expect(layoutSource).toContain("return withZoomRole(route, 'user')")
    expect(userHomeSource).toContain("navigate('/miniapp/zoom-calendar?zoomRole=user')")
    // The payment owner returns Telegram-origin checkouts to Telegram rather
    // than redirecting to the old web-only targetPath.
    expect(accessActionSource).toContain("source: 'telegram'")
    expect(routeSource).toContain("'#participants': 'participants'")
    expect(routeSource).toContain("'#battle': 'battle'")
    expect(routeSource).toContain("'#analytics': 'analytics'")
    expect(routeSource).toContain("'#more': 'more'")
  })

  it('renders the existing USER calendar owner after Telegram auth restores a NO_ACCESS user', async () => {
    routeState.auth.user = {
      id: 'focus-user',
      role: 'USER',
      activeRole: 'USER',
      expertId: null,
      access: {
        plan: 'free',
        isPaid: false,
        isTrial: false,
      },
    }
    routeState.auth.role = 'USER'

    const markup = await renderMiniAppCalendarRoute()

    expect(markup).toContain('USER_ZOOM_PANEL:focus-user')
    expect(markup).not.toContain('COACH_ZOOM_PANEL:')
    expect(markup).not.toContain('data-miniapp-nav-variant="coach"')
    expect(userCalendarController.calls).toBe(0)
  })

  it('does not leave the Mini App on a permanent loading state after auth restore fails', async () => {
    sessionOrchestrator.authRestoreStatus = 'failed'
    const markup = await renderMiniAppCalendarRoute()

    expect(markup).toContain('Не вдалося відкрити календар')
    expect(markup).toContain('Спробувати ще раз')
    expect(markup).not.toContain('Завантаження…')
    expect(markup).toContain('data-miniapp-nav-variant="user"')
    expect(markup.match(/miniapp-bottomnav-shell/g)).toHaveLength(1)
    expect(markup).not.toContain('data-miniapp-nav-variant="coach"')
    expect(userCalendarController.calls).toBe(0)
  })

  it('shows loading only while the canonical auth restore is active', async () => {
    sessionOrchestrator.authRestoreStatus = 'restoring'
    const markup = await renderMiniAppCalendarRoute()

    expect(markup).toContain('Завантаження…')
    expect(markup).not.toContain('Спробувати ще раз')
  })

  it('leaves automatic Telegram session restoration to the session orchestrator', () => {
    const source = readFileSync(
      new URL('../../../../src/features/zoom/routes/MiniAppCalendarRoute.tsx', import.meta.url),
      'utf8',
    )

    expect(source).not.toContain("if (!user?.id) void restoreSession('manual')")
  })

  it('does not restart an authenticated Telegram session on repeated focus, load, or visibility events', async () => {
    const { shouldRetryTelegramSessionRestore } = await vi.importActual<
      typeof import('@/features/auth/context/SessionOrchestratorContext')
    >('@/features/auth/context/SessionOrchestratorContext')
    const authenticatedSession = {
      isTelegramAuthContext: true,
      visibilityState: 'visible' as DocumentVisibilityState,
      isAuthenticated: true,
      authRestoreStatus: 'ready' as const,
    }

    for (const event of ['focus', 'load', 'visibilitychange']) {
      expect(shouldRetryTelegramSessionRestore(authenticatedSession), event).toBe(false)
    }

    expect(shouldRetryTelegramSessionRestore({
      ...authenticatedSession,
      isAuthenticated: false,
      authRestoreStatus: 'failed',
    })).toBe(true)
  })
})
