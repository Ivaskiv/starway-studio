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
vi.mock('@/features/gamification/services/gamification.api', () => ({ useGetSummaryQuery: () => ({ data: undefined }), useGetPathQuery: () => ({ data: undefined }) }))
vi.mock('@/features/gamification/components/PathScreen', () => ({ default: () => createElement('div', undefined, 'PATH_SCREEN') }))
vi.mock('@/features/social/services/social.api', () => ({ useGetConnectionsQuery: () => ({ data: undefined }) }))
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({ data: undefined }) }))
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), {}] }))
vi.mock('@/features/social/components/MiniAppSubscriptionPanel', () => ({ default: () => createElement('div', undefined, 'subscription') }))

async function renderPanel(panel: string | null) {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const { default: MiniAppProfileSection } = await import('@/features/social/components/MiniAppProfileSection')
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(createElement(MiniAppProfileSection, { displayName: 'Vira', panel: panel as never })))
  return { container, unmount: () => act(async () => root.unmount()) }
}

describe('MiniAppProfileSection path panel', () => {
  it.each(['path', 'journey'])('renders the single «Мій шлях» screen for panel=%s', async (panel) => {
    const { container, unmount } = await renderPanel(panel)
    expect(container.textContent).toContain('PATH_SCREEN')
    expect(container.textContent).not.toContain('Дані про перший перехід з Instagram відсутні.')
    await unmount()
  })

  it('does not render the path screen on the main profile view', async () => {
    const { container, unmount } = await renderPanel(null)
    expect(container.textContent).not.toContain('PATH_SCREEN')
    await unmount()
  })
  it('lists every profile action in one row pattern and opens the path from its row', async () => {
    navigate.mockClear()
    const { container, unmount } = await renderPanel(null)
    const rows = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-profile-list] [data-profile-row]'))
    expect(rows.map(row => row.dataset.profileRow)).toEqual(['Мій шлях', 'Плани і доступ', 'Мої дані', 'Налаштування', 'Екскурсія по застосунку', 'Залишити відгук'])
    expect(container.textContent).not.toContain('Відкрити шлях')
    await act(async () => rows[0].click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/profile?panel=path')
    await unmount()
  })
})
