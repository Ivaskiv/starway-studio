// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useGetDailyHistoryQuery: () => ({ data: [] }) }))
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks: [{ id: 't1', title: 'Підтримка', status: 'expired', source: 'aiMentor' }] }) }))
vi.mock('@/features/microTask/components/MicroTaskCard', () => ({ MicroTaskCard: () => <div>Картка завдання</div> }))
vi.mock('@/features/zoom/components/calendar/Calendar', () => ({ default: ({ onOpenActivity }: { onOpenActivity: (id: string) => void }) => <button onClick={() => onOpenActivity('t1')}>Відкрити завдання</button> }))
vi.mock('@/features/zoom/components/user/UserCreateModal', () => ({ UserCreateModal: ({ onSelectGroup }: { onSelectGroup: () => void }) => <button onClick={onSelectGroup}>Обрати групову</button> }))
import { UserSessionsView } from '@/features/zoom/components/user/UserSessionsView'

describe('calendar task dialog', () => {
  it('opens the selected task and closes with the top right icon', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    const model = { userId: 'u', zoomAccess: { hasFocus: true }, activeTab: 'sessions', mySessionsFilter: 'upcoming', visibleCalendarSessions: [], myCalendarSessions: [], mySessionsPresentation: { counts: {} }, monthStart: new Date(), monthEnd: new Date() }
    await act(async () => root.render(<MemoryRouter><UserSessionsView model={model as never} /></MemoryRouter>))
    expect(container.textContent).not.toContain('МІЙ ЩОДЕННИК')
    const open = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Відкрити завдання')!
    await act(async () => open.click())
    const dialog = container.querySelector('[role="dialog"]')!
    const close = dialog.querySelector('button[aria-label="Закрити"]') as HTMLButtonElement
    expect(dialog.textContent).toContain('Картка завдання')
    expect(close.querySelector('svg')).not.toBeNull()
    expect(close.parentElement?.className).toContain('justify-end')
    await act(async () => close.click())
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals()
  })
  it('keeps one booking button: opens the group / individual / battle choice', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    const setCreateAction = vi.fn(); const setActiveSessionsTab = vi.fn()
    const base = { userId: 'u', activeTab: 'sessions', mySessionsFilter: 'upcoming', visibleCalendarSessions: [], myCalendarSessions: [], mySessionsPresentation: { counts: { upcoming: 0, past: 0, cancelled: 0 } }, setCreateAction, setActiveSessionsTab }
    await act(async () => root.render(<MemoryRouter><UserSessionsView model={{ ...base, zoomAccess: { hasFocus: true } } as never} /></MemoryRouter>))
    const fab = container.querySelectorAll('button[aria-label="Записатися на Zoom"]')
    expect(fab).toHaveLength(1)
    await act(async () => (fab[0] as HTMLButtonElement).click())
    expect(setCreateAction).toHaveBeenCalledWith('menu')
    await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals()
  })
  it('without ФОКУС: individual booking stays open, only the group practice explains the subscription', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    const setCreateAction = vi.fn()
    const model = { userId: 'u', zoomAccess: { state: 'NO_ACCESS', hasFocus: false, isActive: false, expiresAt: null }, activeTab: 'sessions', mySessionsFilter: 'upcoming', visibleCalendarSessions: [], myCalendarSessions: [], mySessionsPresentation: { counts: { upcoming: 0, past: 0, cancelled: 0 } }, setCreateAction, setActiveSessionsTab: vi.fn() }
    const click = async (label: string) => {
      const button = Array.from(document.querySelectorAll('button')).find(item => item.textContent?.trim() === label)!
      await act(async () => button.click())
    }
    await act(async () => root.render(<MemoryRouter><UserSessionsView model={model as never} /></MemoryRouter>))

    await click('Записатися на Zoom')
    expect(setCreateAction).toHaveBeenLastCalledWith('menu')
    expect(document.body.textContent).not.toContain('Подивитись тарифи')

    await click('Обрати групову')
    expect(setCreateAction).not.toHaveBeenCalledWith('group')
    expect(document.body.textContent).toContain('Подивитись тарифи')

    await click('Індивідуальна сесія')
    expect(setCreateAction).toHaveBeenLastCalledWith('individual')
    expect(document.body.textContent).not.toContain('Подивитись тарифи')
    await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals()
  })
})
