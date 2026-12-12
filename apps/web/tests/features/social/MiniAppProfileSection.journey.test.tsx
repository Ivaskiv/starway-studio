// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

const navigate = vi.fn()

vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => ({ id: 'owner', email: 'owner@example.com' }) }))
vi.mock('@/features/auth/hooks/useSystemState', () => ({
  useSystemState: () => ({ accessControl: {}, subscription: null }),
}))
vi.mock('@/features/gamification/services/gamification.api', () => ({ useGetSummaryQuery: () => ({ data: undefined }) }))
vi.mock('@/features/social/services/social.api', () => ({ useGetConnectionsQuery: () => ({ data: undefined }) }))
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({ data: undefined }) }))
vi.mock('@/features/social/components/MiniAppSubscriptionPanel', () => ({ default: () => <div>subscription</div> }))
vi.mock('@/features/progress/services/progress.api', () => ({
  useGetUserJourneyQuery: () => ({
    isLoading: false,
    isError: false,
    data: {
      current: { lifecycle: 'Результат тесту збережено', result: { title: 'СТАН', explanation: 'Збережене пояснення.' } },
      nextAction: { label: 'ОБРАТИ ФОРМАТ У ФОКУСІ', href: '/miniapp/profile?panel=subscription' },
      missingInstagramFirstTouch: true,
      history: [{ type: 'test_completed', title: 'Тест 8Q завершено', at: '2026-10-12T16:41:00.000Z' }],
      access: { focus: 'не активний', absystem: 'не активний', zoom: 'доступ не зафіксовано', materials: 'доступ не зафіксовано' },
    },
  }),
}))

describe('MiniAppProfileSection journey panel', () => {
  it('opens the journey panel from the current Profile screen', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { default: MiniAppProfileSection } = await import('@/features/social/components/MiniAppProfileSection')
    const container = document.createElement('div')
    const root = createRoot(container)

    await act(async () => root.render(createElement(MiniAppProfileSection, { displayName: 'Vira' })))

    await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('Мій шлях'))!.click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/profile?panel=journey')

    await act(async () => root.render(createElement(MiniAppProfileSection, { displayName: 'Vira', panel: 'journey' })))
    expect(container.textContent).toContain('Мій шлях у STARWAY')

    await act(async () => root.unmount())
  })

  it('renders only authoritative journey data and returns through Profile', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { default: MiniAppProfileSection } = await import('@/features/social/components/MiniAppProfileSection')
    const container = document.createElement('div')
    const root = createRoot(container)

    await act(async () => root.render(createElement(MiniAppProfileSection, { displayName: 'Vira', panel: 'journey' })))

    expect(container.textContent).toContain('Мій шлях у STARWAY')
    expect(container.textContent).toContain('СТАН')
    expect(container.textContent).toContain('Дані про перший перехід з Instagram відсутні.')
    expect(container.textContent).toContain('Тест 8Q завершено')
    await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('ОБРАТИ ФОРМАТ'))!.click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/profile?panel=subscription')
    await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('Профіль'))!.click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/profile')
    await act(async () => root.unmount())
  })
})
