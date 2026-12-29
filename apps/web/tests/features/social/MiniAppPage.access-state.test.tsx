// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ system: undefined as any, ready: false }))
vi.mock('@/features/progress/services/progress.api', () => ({
  useGetEntryHistoryQuery: () => ({ data: undefined, currentData: undefined }),
  useGetRetestHistoryQuery: () => ({ data: undefined, currentData: undefined }),
  useGetRetestAttemptQuery: () => ({ data: undefined, currentData: undefined }),
}))
vi.mock('react-redux', () => ({ useSelector: () => ({ id: 'user-1' }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useLocation: () => ({ pathname: '/miniapp/mentor', search: '' }), Navigate: () => null }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => true }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({ useSessionOrchestrator: () => ({ appState: 'authenticated', canRunProtectedQueries: true, systemStateData: state.system, isSystemReady: state.ready }) }))
vi.mock('@/components/miniapp/MiniAppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('@/features/social/components/MiniAppMentorSection', () => ({ default: () => <div>MENTOR CONTENT</div> }))
vi.mock('@/features/social/components/MiniAppJournalSection', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppLibrarySection', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppProfileSection', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppTrackerSection', () => ({ default: () => null }))
vi.mock('@/features/gamification/services/gamification.api', () => ({ useGetSummaryQuery: () => ({}) }))
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), {}] }))
vi.mock('@/features/social/hooks/useMiniAppMentorChat', () => ({ useMiniAppMentorChat: () => ({}) }))
vi.mock('@/features/social/hooks/useMiniAppTelegram', () => ({ useMiniAppTelegram: () => ({ isBootstrappingAuth: false }) }))
vi.mock('@/features/social/hooks/useMiniAppViewModel', () => ({ useMiniAppViewModel: () => ({}) }))
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({}) }))
vi.mock('@/features/analytics/services/events.api', () => ({ useTrackFrontendEventMutation: () => [vi.fn()] }))
vi.mock('@/features/wheel/services/wheel.api', () => ({ useGetLatestWheelAssessmentQuery: () => ({}) }))

const response = (locked: boolean) => ({ aiModules: [{ moduleId: 'AI_MENTOR', isLocked: locked, accessLevel: locked ? 'NONE' : 'PAID', lockReason: locked ? 'NO_SUBSCRIPTION' : null }], products: { owned: [], subscribed: [], templates: [] } })

describe('Mini App access-state boundary', () => {
  it('distinguishes loading, failure, malformed state, denial and granted access', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    Object.assign(window, { Telegram: { WebApp: { initData: 'signed' } } })
    const { default: MiniAppPage } = await import('@/features/social/pages/MiniAppPage')
    const container = document.createElement('div')
    const root = createRoot(container)
    const render = () => act(async () => root.render(createElement(MiniAppPage)))
    state.system = undefined; state.ready = false
    await render()
    expect(container.textContent).toContain('Перевіряємо доступ')
    expect(container.textContent).not.toContain('Оформи підписку')
    expect(container.textContent).not.toContain('MENTOR CONTENT')
    state.ready = true
    await render()
    expect(container.textContent).toContain('Не вдалося перевірити доступ')
    expect(container.textContent).not.toContain('Оформи підписку')
    expect(container.textContent).not.toContain('MENTOR CONTENT')
    state.system = { ...response(true), aiModules: [] }
    await render()
    expect(container.textContent).toContain('Не вдалося перевірити доступ')
    expect(container.textContent).not.toContain('Оформи підписку')
    expect(container.textContent).not.toContain('MENTOR CONTENT')
    state.system = response(true)
    await render()
    expect(container.textContent).toContain('Оформи підписку')
    state.system = response(false)
    await render()
    expect(container.textContent).toContain('MENTOR CONTENT')
    expect(container.textContent).not.toContain('Оформи підписку')
    await act(async () => root.unmount())
  })
})
