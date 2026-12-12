// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ retry: vi.fn(), query: undefined as any }))
vi.mock('@/services/api', () => ({
  api: { injectEndpoints: ({ endpoints }: any) => {
    endpoints({ mutation: (definition: any) => { state.query = definition.query; return definition } })
    return { useRetryMorningMicrotasksMutation: () => [state.retry, {}] }
  } },
}))
import { DailyCycleCompletionState } from '@/features/daily-cycle/components/DailyCycleCompletionState'

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

it.each(['completed', 'already_existing'])('times out, retries the persisted entry once and refetches on %s', async result => {
  vi.useFakeTimers()
  let resolve!: (value: unknown) => void
  const request = new Promise(r => { resolve = r })
  state.retry.mockReturnValue({ unwrap: () => request })
  const refetch = vi.fn().mockResolvedValue([{ id: 'task', generatedFromEntryId: 'entry/1' }])
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry/1" refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    expect(container.textContent).toContain('Готуємо твої мікрозавдання')
    await act(async () => { vi.advanceTimersByTime(24000) })
    expect(container.textContent).not.toContain('Готуємо твої мікрозавдання')
    const button = container.querySelector('button')!
    await act(async () => { button.click(); button.click() })
    expect(button.disabled).toBe(true)
    expect(state.retry).toHaveBeenCalledTimes(1)
    expect(state.retry).toHaveBeenCalledWith('entry/1')
    expect(state.query('entry/1')).toEqual({ url: '/daily/entry/entry%2F1/microtasks/retry', method: 'POST', timeout: 60000 })
    await act(async () => { resolve({ result }); await request })
    expect(refetch).toHaveBeenCalledTimes(1)
  } finally { await act(async () => root.unmount()) }
})

it('shows an error and permits another attempt after a failed retry', async () => {
  state.retry.mockReturnValue({ unwrap: () => Promise.reject(new Error('failed')) })
  const refetch = vi.fn()
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry-1" tasksError refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    await act(async () => container.querySelector('button')!.click())
    expect(container.textContent).toContain('Не вдалося створити або завантажити')
    expect(container.querySelector('button')!.disabled).toBe(false)
    expect(refetch).not.toHaveBeenCalled()
  } finally { await act(async () => root.unmount()) }
})

it.each(['failed result', 'refresh failure'])('stops waiting when retry has a %s', async failure => {
  state.retry.mockReturnValue({ unwrap: () => Promise.resolve({ result: failure === 'failed result' ? 'failed' : 'completed' }) })
  const refetch = vi.fn().mockRejectedValue(new Error('refresh failed'))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry-1" tasksError refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    await act(async () => container.querySelector('button')!.click())
    expect(container.textContent).toContain('Не вдалося створити або завантажити')
    expect(container.querySelector('button')!.disabled).toBe(false)
    expect(refetch).toHaveBeenCalledTimes(failure === 'failed result' ? 0 : 1)
  } finally { await act(async () => root.unmount()) }
})
