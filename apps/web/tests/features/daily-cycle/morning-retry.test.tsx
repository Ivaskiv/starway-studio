// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ retry: vi.fn(), query: undefined as any }))
vi.mock('@/features/microTask/services/microTask.api', () => ({ useUpdateMicroTaskDetailsMutation: () => [vi.fn()], useDeleteMicroTaskMutation: () => [vi.fn()], useCreateManualMicroTaskMutation: () => [vi.fn()], useGetMicroTasksQuery: () => ({ currentData: [] }) }))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useRetryMorningMicrotasksMutation: () => [state.retry] }))
vi.mock('@/features/microTask/components/MicroTaskCard', () => ({ MicroTaskCard: ({ task }: any) => <div>{task.title} {task.description}</div> }))

import { DailyCycleCompletionState } from '@/features/daily-cycle/components/DailyCycleCompletionState'

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

it.each(['completed', 'already_existing'])('generates only after selection and refetches on %s', async result => {
  vi.useFakeTimers()
  let resolve!: (value: unknown) => void
  const request = new Promise(r => { resolve = r })
  state.retry.mockReturnValue({ unwrap: () => request })
  const refetch = vi.fn().mockResolvedValue([{ id: 'task', generatedFromEntryId: 'entry/1' }])
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry/1" refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    expect(state.retry).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Як складемо план дня?')
    expect(container.textContent).toContain('Рекомендації з урахуванням доступних цілей і відповідей')
    expect(container.textContent).toContain('Додавання власних дій')
    for (const label of ['Запропонувати дії', 'Запишу самостійно', 'Зроблю пізніше']) {
      const action = [...container.querySelectorAll('button')].find(item => item.textContent?.includes(label))!
      expect(action.type).toBe('button')
      expect(action.className).toContain('min-h-11')
      expect(action.className).toContain('focus-visible:outline')
    }
    expect(container.textContent).not.toMatch(/AI|ШІ/)
    for (const label of ['НАЗАД', 'ПЕРЕЙТИ ДО ЗАВДАНЬ', 'ПЕРЕЙТИ ДО ВЕЧІРНЬОЇ СЕСІЇ']) expect(container.textContent).not.toContain(label)
    const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!
    await act(async () => { button.click(); button.click() })
    expect(button.disabled).toBe(true)
    expect(state.retry).toHaveBeenCalledTimes(1)
    expect(state.retry).toHaveBeenCalledWith('entry/1')
    await act(async () => { resolve({ result }); await request })
    expect(refetch).toHaveBeenCalledTimes(1)
  } finally { await act(async () => root.unmount()) }
})

it('accepts two active tasks from an earlier entry after retry', async () => {
  state.retry.mockReturnValue({ unwrap: () => Promise.resolve({ result: 'already_existing' }) })
  const refetch = vi.fn().mockResolvedValue(['one', 'two'].map(id => ({ id, generatedFromEntryId: 'earlier', status: 'PENDING', source: 'aiMentor' })))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="today" refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    await act(async () => Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!.click())
    expect(container.textContent).not.toContain('Не вдалося отримати рекомендації')
    expect(refetch).toHaveBeenCalledOnce()
  } finally { await act(async () => root.unmount()) }
})

it('shows an error and permits another attempt after a failed retry', async () => {
  state.retry.mockReturnValueOnce({ unwrap: () => Promise.reject(new Error('failed')) }).mockReturnValueOnce({ unwrap: () => Promise.resolve({ result: 'completed' }) })
  const refetch = vi.fn().mockResolvedValue([{ id: 'task', generatedFromEntryId: 'entry-1' }])
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry-1" refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    await act(async () => Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!.click())
    expect(container.textContent).not.toContain('Не вдалося отримати рекомендації')
    expect(Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!.disabled).toBe(false)
    expect(refetch).not.toHaveBeenCalled()
    await act(async () => Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!.click())
    expect(state.retry).toHaveBeenCalledTimes(2)
    expect(refetch).toHaveBeenCalledOnce()
  } finally { await act(async () => root.unmount()) }
})

it.each(['failed result', 'refresh failure'])('stops waiting when retry has a %s', async failure => {
  state.retry.mockReturnValue({ unwrap: () => Promise.resolve({ result: failure === 'failed result' ? 'failed' : 'completed' }) })
  const refetch = vi.fn().mockRejectedValue(new Error('refresh failed'))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry-1" refetchTasks={refetch} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} />))
    await act(async () => Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!.click())
    expect(container.textContent).not.toContain('Не вдалося отримати рекомендації')
    expect(Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes('Запропонувати дії'))!.disabled).toBe(false)
    expect(refetch).toHaveBeenCalledTimes(failure === 'failed result' ? 0 : 1)
  } finally { await act(async () => root.unmount()) }
})


it('manual choice and later do not generate, and saved recommendations are shown on reopen', async () => {
  const later = vi.fn()
  const container = document.createElement('div')
  const root = createRoot(container)
  const base = { session: 'morning' as const, embedded: true, entryId: 'entry', refetchTasks: vi.fn(), analysis: null, onFinishDay: vi.fn(), onFinalizeEvening: vi.fn(), eveningAnalysisPending: false, onReturnToJournal: later }
  try {
    await act(async () => root.render(<DailyCycleCompletionState {...base} tasks={[]} />))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Запишу самостійно'))!.click())
    expect(container.textContent).toContain('Запиши свою дію')
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Зроблю пізніше')!.click())
    expect(later).toHaveBeenCalledOnce()
    expect(state.retry).not.toHaveBeenCalled()
    await act(async () => root.unmount())
    const reopened = createRoot(container)
    await act(async () => reopened.render(<DailyCycleCompletionState {...base} tasks={[{ id: 'existing', userId: 'user', source: 'aiMentor', title: 'Збережена дія', generatedFromEntryId: 'entry' }]} />))
    expect(container.textContent).toContain('Збережена дія')
    expect(container.textContent).not.toContain('Запропонувати дії')
    expect(state.retry).not.toHaveBeenCalled()
    await act(async () => reopened.unmount())
  } finally { if (container.isConnected) container.remove() }
})


it('defers from the initial choice without generating', async () => {
  const later = vi.fn()
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<DailyCycleCompletionState session="morning" embedded tasks={[]} entryId="entry" refetchTasks={vi.fn()} analysis={null} onFinishDay={vi.fn()} onFinalizeEvening={vi.fn()} eveningAnalysisPending={false} onReturnToJournal={later} />))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Зроблю пізніше')!.click())
    expect(later).toHaveBeenCalledOnce()
    expect(state.retry).not.toHaveBeenCalled()
  } finally { await act(async () => root.unmount()) }
})
