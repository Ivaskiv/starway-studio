// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'

import { MicroTaskList } from '@/features/microTask/components/MicroTaskList'
import type { MicroTask } from '@/features/microTask/types/types'

vi.mock('@/features/auth/services/deeplinks.api', () => ({
  useGenerateDeepLinkMutation: () => [vi.fn(), { isLoading: false }],
}))
vi.mock('@/features/microTask/services/microTask.api', () => ({
  useGetMicroTaskResponsesQuery: () => ({ data: [], isError: false, refetch: vi.fn() }),
  useSaveMicroTaskResponseMutation: () => [vi.fn()],
  useCompleteMicroTaskMutation: () => [vi.fn()],
}))

it('numbers sorted and filtered cards across pages and opens details without mutating the task', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const now = new Date()
  const task = (id: string, title: string, minutesAgo: number, extra: Partial<MicroTask> = {}): MicroTask => ({
    id, title, userId: 'user-1', source: 'aiMentor', status: 'PENDING',
    createdAt: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
    ...extra,
  })
  const tasks = [
    task('older', 'Третя дія', 2, { createdAt: '2020-01-01T12:00:00.000Z' }),
    task('first', 'Перша дія', 0, { sphere: 'mind', description: 'Пояснення завдання', steps: ['Пояснення завдання', 'Унікальний крок'], why: 'Створено вручну на сьогодні' }),
    task('done', 'Завершена дія', 3, { status: 'COMPLETED' }),
    task('second', 'Друга дія', 1, { sphere: 'mind' }),
  ]
  const onComplete = vi.fn()
  const onSkip = vi.fn()
  const onDelete = vi.fn()
  const onEdit = vi.fn()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const click = async (label: string) => {
    const button = [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }
  const titles = () => [...container.querySelectorAll('.tc-title')].map(element => element.textContent)

  try {
    await act(async () => root.render(
      <MemoryRouter>
        <MicroTaskList tasks={tasks} pageSize={2} onComplete={onComplete} onSkip={onSkip} onDelete={onDelete} onEdit={onEdit} />
      </MemoryRouter>,
    ))
    expect(titles()).toEqual(['1. Перша дія', '2. Друга дія'])
    const first = container.querySelector('[data-testid="task-card-first"]')!
    expect(first.textContent).toContain('Пояснення завдання')
    expect(first.textContent?.match(/Пояснення завдання/g)).toHaveLength(1)
    expect(first.textContent).toContain('Унікальний крок')
    expect(first.textContent).not.toContain('Виконати')
    const category = [...first.querySelectorAll('span')].find(item => item.textContent === 'Духовність')!
    const edit = first.querySelector<HTMLButtonElement>('[aria-label="Редагувати"]')!
    const remove = first.querySelector<HTMLButtonElement>('[aria-label="Видалити"]')!
    expect(category.closest('[data-card-header]')).not.toBeNull()
    expect(category.closest('[data-card-header]')).toBe(edit.closest('[data-card-header]'))
    expect(edit.closest('[data-card-header]')).toBe(remove.closest('[data-card-header]'))
    expect(first.querySelector('[data-card-actions]')?.className).toContain('justify-center')
    expect(first.textContent).not.toContain('Пріоритет')
    expect(first.textContent).not.toContain('AI · сьогодні')
    expect(first.textContent).not.toContain('Створено вручну на сьогодні')
    expect(container.querySelector('[data-testid="task-card-second"]')?.textContent).toContain('Духовність')

    await click('1. Перша дія')
    expect(container.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Перша дія')
    expect(container.querySelector('[role="dialog"]')?.textContent).not.toContain('Створено вручну на сьогодні')
    for (const mutation of [onComplete, onSkip, onDelete, onEdit]) expect(mutation).not.toHaveBeenCalled()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => first.querySelector<HTMLButtonElement>('[aria-label="Редагувати"]')!.click())
    expect(onEdit).toHaveBeenCalledExactlyOnceWith('first')
    await act(async () => first.querySelector<HTMLButtonElement>('[aria-label="Видалити"]')!.click())
    expect(onDelete).toHaveBeenCalledExactlyOnceWith('first')
    await act(async () => first.querySelector<HTMLButtonElement>('[data-testid="skip-btn-first"]')!.click())
    expect(onSkip).toHaveBeenCalledExactlyOnceWith('first')
    await act(async () => first.querySelector<HTMLButtonElement>('[data-testid="done-btn-first"]')!.click())
    expect(first.textContent).toContain('МІЙ РЕЗУЛЬТАТ')
    expect(onComplete).not.toHaveBeenCalled()
    await click('Наступна →')
    expect(titles()).toEqual(['3. Третя дія'])
    expect(container.querySelector('[data-testid="task-card-older"]')?.textContent).not.toContain('AI')
    await click('Виконані')
    expect(titles()).toEqual(['1. Завершена дія'])
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})


it('compact daily cards keep details, skip and action menu available', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const onSkip = vi.fn()
  const onEdit = vi.fn()
  const task: MicroTask = {
    id: 'daily-1',
    userId: 'user-1',
    title: 'Дія на день',
    source: 'aiMentor',
    status: 'PENDING',
    taskKind: 'auto',
    description: 'Опис дії',
    steps: ['Перший крок'],
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(
      <MemoryRouter>
        <MicroTaskList tasks={[task]} compactDay onComplete={vi.fn()} onSkip={onSkip} onEdit={onEdit} />
      </MemoryRouter>,
    ))

    const card = container.querySelector('[data-testid="task-card-daily-1"]')!
    expect(card.querySelector('[role="checkbox"]')).not.toBeNull()
    expect(card.textContent).toContain('Опис дії')

    const title = [...card.querySelectorAll('button')].find(button => button.textContent === 'Дія на день')!
    await act(async () => title.click())
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Перший крок')
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))

    const menu = card.querySelector<HTMLButtonElement>('[aria-label="Дії з Дія на день"]')!
    await act(async () => menu.click())
    const edit = [...card.querySelectorAll('button')].find(button => button.textContent === 'Редагувати')!
    await act(async () => edit.click())
    expect(onEdit).toHaveBeenCalledWith('daily-1')

    await act(async () => menu.click())
    const skip = [...card.querySelectorAll('button')].find(button => button.textContent === 'Пропустити')!
    await act(async () => skip.click())
    expect(onSkip).toHaveBeenCalledWith('daily-1')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
