// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useGetDailyHistoryQuery: () => ({ data: [] }) }))
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks: [{ id: 't1', title: 'Підтримка', status: 'expired', source: 'aiMentor' }] }) }))
vi.mock('@/features/microTask/components/MicroTaskCard', () => ({ MicroTaskCard: () => <div>Картка завдання</div> }))
vi.mock('@/features/zoom/components/calendar/Calendar', () => ({ default: ({ onOpenActivity }: { onOpenActivity: (id: string) => void }) => <button onClick={() => onOpenActivity('t1')}>Відкрити завдання</button> }))
vi.mock('@/features/zoom/components/user/UserCreateModal', () => ({ UserCreateModal: () => null }))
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
  it('keeps one booking button: opens the group / individual / battle choice, or the plans page without access', async () => {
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
})
