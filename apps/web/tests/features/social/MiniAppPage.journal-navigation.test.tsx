// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ system: undefined as any, ready: false, navigate: vi.fn(), resolve: vi.fn((tab: string, allowed: boolean) => `/destination/${tab}?allowed=${allowed}`) }))
vi.mock('react-redux', () => ({ useSelector: () => ({ id: 'user-1' }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => state.navigate, useLocation: () => ({ pathname: '/miniapp/journal', search: '' }), Navigate: () => null }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => true }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({ useSessionOrchestrator: () => ({ appState: 'authenticated', canRunProtectedQueries: true, systemStateData: state.system, isSystemReady: state.ready }) }))
vi.mock('@/components/miniapp/MiniAppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div>, resolveUserTabRoute: state.resolve }))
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

describe('journal navigation', () => {
  it('returns to the previous page, falls back to the calendar and opens every main section', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    Object.assign(window, { Telegram: { WebApp: { initData: 'signed' } } })
    const { default: MiniAppPage } = await import('@/features/social/pages/MiniAppPage')
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppPage)))
    const button = (label: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent?.trim() === label)!
    window.history.replaceState({ idx: 0 }, '')
    await act(async () => button('← НАЗАД').click())
    expect(state.navigate).toHaveBeenLastCalledWith('/miniapp/zoom-calendar?zoomRole=user')
    window.history.replaceState({ idx: 2 }, '')
    await act(async () => button('← НАЗАД').click())
    expect(state.navigate).toHaveBeenLastCalledWith(-1)
    for (const [label, tab] of [['Календар', 'home'], ['Мої цілі', 'tracker'], ['AI-КОУЧ', 'ai'], ['Матеріали', 'library'], ['Профіль', 'profile']]) {
      await act(async () => button(label).click())
      expect(state.resolve).toHaveBeenLastCalledWith(tab, expect.any(Boolean))
      expect(state.navigate).toHaveBeenLastCalledWith(expect.stringContaining(`/destination/${tab}?`))
    }
    await act(async () => root.unmount())
  })
})
