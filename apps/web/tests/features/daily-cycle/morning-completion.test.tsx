// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

import { DailyCycleCompletionState } from '@/features/daily-cycle/components/DailyCycleCompletionState'
import type { MicroTask } from '@/features/microTask/types/types'

it('shows progress until persisted tasks arrive, then renders them inline', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const task: MicroTask = { id: 'task-1', userId: 'user-1', source: 'aiMentor', title: 'Зробити перший крок', description: 'Запиши дію', generatedFromEntryId: 'entry-1' }
  const render = (tasks: MicroTask[]) => root.render(<DailyCycleCompletionState session="morning" embedded tasks={tasks} analysis={null} onFinishDay={() => {}} onFinalizeEvening={() => {}} eveningAnalysisPending={false} />)
  try {
    await act(async () => render([]))
    expect(container.textContent).toContain('Опрацьовуємо твої відповіді…')
    expect(container.textContent).toContain('Готуємо твої мікрозавдання…')
    expect(container.textContent).not.toContain('Твої мікрозавдання готові')
    expect(container.textContent).not.toContain('Перейти до мікрозавдань')
    await act(async () => render([task]))
    expect(container.textContent).toContain('Твої мікрозавдання готові')
    expect(container.textContent).toContain('Зробити перший крок')
    expect(container.textContent).toContain('Запиши дію')
    expect(container.textContent).not.toContain('Готуємо твої мікрозавдання…')
    expect(container.textContent).not.toMatch(/AI|ШІ/)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
