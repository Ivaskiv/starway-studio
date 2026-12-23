// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { useDerived } from '@/features/daily-cycle/hooks/dashboard/useDerived'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('shows active carried-over automatic tasks on today’s task screen only', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-23T12:00:00Z'))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const tasks = [
    { id: 'active', title: 'Активна дія', source: 'aiMentor', status: 'PENDING', createdAt: '2026-11-22T10:00:00Z', dueAt: '2026-11-24T10:00:00Z' },
    { id: 'expired', title: 'Завершився термін', source: 'aiMentor', status: 'expired', createdAt: '2026-11-21T10:00:00Z' },
    { id: 'manual', title: 'Власна дія', source: 'manual', taskKind: 'manual', status: 'PENDING', createdAt: '2026-11-21T10:00:00Z' },
  ]
  const context = { location: { search: '' }, todayEntry: null, dailyHistory: [], yesterdayDateKey: '2026-11-22', rawRecoveryTarget: null, microTasks: tasks, activeTab: 'microtasks', optimisticTaskState: {}, currentDay: 1 } as any
  function Screen() { return <div>{useDerived(context).visibleMicroTasks.map(task => <p key={task.id}>{task.title}</p>)}</div> }
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<Screen />))
    expect(container.textContent).toContain('Активна дія')
    expect(container.textContent).not.toContain('Завершився термін')
    expect(container.textContent).not.toContain('Власна дія')
    context.location.search = '?date=2026-11-21'
    await act(async () => root.render(<Screen />))
    expect(container.textContent).not.toContain('Активна дія')
    expect(container.textContent).toContain('Власна дія')
  } finally { await act(async () => root.unmount()) }
})
