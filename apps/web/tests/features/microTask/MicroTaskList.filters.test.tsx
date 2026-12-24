// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { MicroTaskList } from '@/features/microTask/components/MicroTaskList'
import type { MicroTask } from '@/features/microTask/types/types'

vi.mock('@/features/microTask/components/MicroTaskCard', () => ({
  MicroTaskCard: ({ task }: { task: MicroTask }) => <article>{task.title}</article>,
}))

const tasks: MicroTask[] = [
  { id: '1', userId: 'u', title: 'Активна дія', status: 'PENDING', sphere: 'mind', source: 'aiMentor' },
  { id: '2', userId: 'u', title: 'Завершена рефлексія', status: 'COMPLETED', sphere: 'mind', source: 'aiMentor' },
  { id: '3', userId: 'u', title: 'Завершений фокус', status: 'COMPLETED', sphere: 'vision', source: 'aiMentor' },
  { id: '4', userId: 'u', title: 'Пропущена дія', status: 'skipped', sphere: 'mind', source: 'aiMentor' },
]

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})

const button = (label: string) => [...container.querySelectorAll('button')].find(
  item => item.textContent?.trim() === label,
)!
const displayedTasks = () => [...container.querySelectorAll('article')].map(item => item.textContent)

it('collapses Telegram filters while keeping the selected status, category and results', async () => {
  await act(async () => root.render(<MicroTaskList tasks={tasks} onComplete={() => undefined} compactFilters />))

  const toggle = button('Фільтри')
  const panel = container.querySelector(`[id="${toggle.getAttribute('aria-controls')}"]`)!
  const summary = container.querySelector('[aria-live="polite"]')!
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(panel.classList.contains('hidden')).toBe(true)
  expect(panel.classList.contains('md:block')).toBe(true)
  expect(panel.classList.contains('border')).toBe(false)
  expect(summary.textContent).toBe('Активні')
  expect(displayedTasks()).toEqual(['Активна дія'])

  await act(async () => toggle.click())
  expect(panel.classList.contains('hidden')).toBe(false)
  expect(summary.classList.contains('hidden')).toBe(true)
  expect([...panel.querySelectorAll('button')].map(item => item.textContent)).toEqual([
    'Активні', 'Виконані', 'Пропущені', 'Прострочені', 'Усі', 'Усі категорії', 'Духовність', 'Фокус',
  ])
  await act(async () => button('Виконані').click())
  await act(async () => button('Духовність').click())
  expect(displayedTasks()).toEqual(['Завершена рефлексія'])

  await act(async () => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(panel.classList.contains('hidden')).toBe(true)
  expect(summary.textContent).toBe('ВиконаніДуховність')
  expect(displayedTasks()).toEqual(['Завершена рефлексія'])

  await act(async () => toggle.click())
  expect(button('Виконані').getAttribute('aria-pressed')).toBe('true')
  expect(button('Духовність').getAttribute('aria-pressed')).toBe('true')
  await act(async () => button('Пропущені').click())
  expect(displayedTasks()).toEqual(['Пропущена дія'])
  await act(async () => button('Усі').click())
  expect(button('Усі категорії').getAttribute('aria-pressed')).toBe('true')
  expect(displayedTasks()).toHaveLength(tasks.length)
})

it('keeps the existing expanded filters when mobile disclosure is disabled', async () => {
  await act(async () => root.render(<MicroTaskList tasks={tasks} onComplete={() => undefined} />))
  expect(button('Фільтри')).toBeUndefined()
  expect(button('Активні').getAttribute('aria-pressed')).toBe('true')
  await act(async () => button('Виконані').click())
  expect(displayedTasks()).toEqual(['Завершена рефлексія', 'Завершений фокус'])
})

it('keeps all daily Mini App tasks and uses labelled icon controls', async () => {
  const regenerate = vi.fn()
  const many = Array.from({ length: 9 }, (_, index) => ({ id: `${index}`, userId: 'u', title: `Дія ${index}`, status: 'PENDING' as const, source: 'aiMentor' as const }))
  await act(async () => root.render(<MicroTaskList tasks={many} onComplete={() => undefined} compactFilters compactDay onRegenerate={regenerate} />))
  expect(displayedTasks()).toHaveLength(9)
  expect(container.textContent).not.toContain('Показано')
  expect(container.textContent).not.toContain('Сторінка')
  const filter = container.querySelector<HTMLButtonElement>('button[aria-label="Фільтри"]')!
  const refresh = container.querySelector<HTMLButtonElement>('button[aria-label="Перегенерувати"]')!
  const panel = container.querySelector(`[id="${filter.getAttribute('aria-controls')}"]`)!
  expect(container.firstElementChild?.classList.contains('space-y-2')).toBe(true)
  expect(panel.parentElement?.parentElement?.classList.contains('hidden')).toBe(true)
  expect(container.querySelector('article')
    ?.closest('[data-task-group]')
    ?.classList.contains('space-y-2')).toBe(true)

  expect(container.querySelector('article')
    ?.closest('[data-task-group]')
    ?.parentElement?.classList.contains('gap-2')).toBe(true)
  expect(filter.className).toContain('h-11')
  expect(refresh.className).toContain('w-11')
  await act(async () => { filter.click(); refresh.click() })
  expect(filter.getAttribute('aria-expanded')).toBe('true')
  expect(panel.parentElement?.parentElement?.classList.contains('hidden')).toBe(false)
  expect(regenerate).toHaveBeenCalledOnce()
})
