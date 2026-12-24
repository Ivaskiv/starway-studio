// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useRetryMorningMicrotasksMutation: () => [vi.fn()] }))
vi.mock('@/features/microTask/services/microTask.api', () => ({
  useGetMicroTasksQuery: () => ({ currentData: [], isLoading: false, isError: false }),
  useCreateManualMicroTaskMutation: () => [vi.fn()],
  useUpdateMicroTaskDetailsMutation: () => [vi.fn()],
  useDeleteMicroTaskMutation: () => [vi.fn()],
}))

vi.mock('@/features/microTask/components/MicroTaskCard', () => ({ MicroTaskCard: ({ task }: any) => <div>{task.title} {task.description}</div> }))

import { DailyCycleCompletionState } from '@/features/daily-cycle/components/DailyCycleCompletionState'
import type { MicroTask } from '@/features/microTask/types/types'

it('shows progress until persisted tasks arrive, then renders them inline', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const task: MicroTask = { id: 'task-1', userId: 'user-1', source: 'aiMentor', title: 'Зробити перший крок', description: 'Запиши дію', generatedFromEntryId: 'entry-1' }
  const onGoToTasks = vi.fn()
  const onGoToEvening = vi.fn()
  const onReturnToJournal = vi.fn()
  const render = (tasks: MicroTask[]) => root.render(<DailyCycleCompletionState onGoToTasks={onGoToTasks} onGoToEvening={onGoToEvening} onReturnToJournal={onReturnToJournal} session="morning" embedded tasks={tasks} analysis={null} onFinishDay={() => {}} onFinalizeEvening={() => {}} eveningAnalysisPending={false} />)
  try {
    await act(async () => render([]))
    expect(container.textContent).toContain('Ранкову сесію збережено')
    expect(container.textContent).toContain('Запишу самостійно')
    const buttons = Array.from(container.querySelectorAll('button')).filter(button => ['НАЗАД', 'ПЕРЕЙТИ ДО ЗАВДАНЬ', 'ПЕРЕЙТИ ДО ВЕЧІРНЬОЇ СЕСІЇ'].includes(button.textContent ?? ''))
    expect(buttons).toHaveLength(0)
    expect(container.textContent).not.toContain('РЕКОМЕНДОВАНІ ДІЇ')
    expect(container.textContent).not.toContain('Перейти до мікрозавдань')
    await act(async () => render([task]))
    expect(container.textContent).toContain('РЕКОМЕНДОВАНІ ДІЇ')
    expect(container.textContent).toContain('Зробити перший крок')
    expect(container.textContent).toContain('Запиши дію')
    expect(container.textContent).not.toContain('Готуємо твої мікрозавдання…')
    expect(container.textContent).not.toMatch(/AI|ШІ/)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
