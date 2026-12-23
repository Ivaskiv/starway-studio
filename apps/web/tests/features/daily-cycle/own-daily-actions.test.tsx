// @vitest-environment jsdom
import { act, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'

const server = vi.hoisted(() => {
  type Task = {
    id: string
    title: string
    description: string
    source: string
    activityDate: string
  }

  let rows: Task[] = []
  const listeners = new Set<() => void>()

  const publish = (next: Task[]) => {
    rows = next
    listeners.forEach(listener => listener())
  }

  return {
    getRows: () => rows,
    publish,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    refetch: vi.fn(),
  }
})

vi.mock('@/features/microTask/services/microTask.api', () => ({
  useGetMicroTasksQuery: () => ({
    currentData: useSyncExternalStore(server.subscribe, server.getRows),
    isLoading: false,
    isError: false,
    refetch: server.refetch,
  }),
  useCreateManualMicroTaskMutation: () => [server.create],
  useUpdateMicroTaskDetailsMutation: () => [server.update],
  useDeleteMicroTaskMutation: () => [server.remove],
  useGetMicroTaskResponsesQuery: () => ({ data: [], isError: false }),
  useSaveMicroTaskResponseMutation: () => [vi.fn()],
  useCompleteMicroTaskMutation: () => [vi.fn()],
}))
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), {}] }))

import { OwnDailyActions, SessionSuccess } from '@/features/daily-cycle/components/session/SessionSuccess'

it('creates, edits, restores and deletes own multiline actions without replacing existing tasks', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())

  const existing = {
    id: 'existing',
    title: 'Попередня власна дія',
    description: '',
    source: 'manual',
    activityDate: date,
    createdAt: `${date}T08:00:00.000Z`,
  }

  server.publish([
    existing,
    {
      ...existing,
      id: 'recommended',
      title: 'Рекомендована дія',
      source: 'auto',
    },
    {
      ...existing,
      id: 'old',
      title: 'Дія іншого дня',
      activityDate: '2000-01-01',
    },
  ])

  const initial = 'Перевірити STARWAY.\nВиправити дефекти.'
  const edited = 'Перевірити STARWAY.\nЗавершити тестування.'

  server.refetch.mockImplementation(() => ({
    unwrap: async () => server.getRows(),
  }))

  server.create
    .mockImplementationOnce(() => ({
      unwrap: async () => { throw new Error('offline') },
    }))
    .mockImplementation(({ title, date: activityDate }) => ({
      unwrap: async () => {
        const task = {
          id: 'new',
          title,
          description: '',
          source: 'manual',
          activityDate,
          createdAt: `${date}T09:00:00.000Z`,
        }
        server.publish([task, ...server.getRows()])
        return task
      },
    }))

  server.update.mockImplementation(({ id, title, description }) => ({
    unwrap: async () => {
      server.publish(server.getRows().map(task =>
        task.id === id ? { ...task, title, description } : task
      ))
    },
  }))

  server.remove.mockImplementation(id => ({
    unwrap: async () => {
      server.publish(server.getRows().filter(task => task.id !== id))
    },
  }))

  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  const field = (label: string) => {
    const element = container.querySelector<HTMLTextAreaElement>(
      `textarea[aria-label="${label}"]`
    )
    expect(element).not.toBeNull()
    return element!
  }

  const write = async (label: string, value: string) => {
    const element = field(label)
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype, 'value'
      )!.set!.call(element, value)

      element.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  const clickLabel = async (label: string) => {
    const button = [...container.querySelectorAll('button')]
      .find(item => item.getAttribute('aria-label') === label)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }

  const clickText = async (label: string) => {
    const button = [...container.querySelectorAll('button')]
      .find(item => item.textContent?.trim() === label)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }

  const submit = async () => {
    const button = container.querySelector<HTMLButtonElement>(
      'form button[type="submit"]'
    )!
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
  }

  try {
    await act(async () => root.render(<MemoryRouter><OwnDailyActions /></MemoryRouter>))

    await clickText('Запиши свою дію…')
    expect(field('Власна дія на день').rows).toBe(3)
    expect(container.textContent).toContain(existing.title)
    expect(container.textContent).not.toContain('Рекомендована дія')
    expect(container.textContent).not.toContain('Дія іншого дня')

    await write('Власна дія на день', initial)
    await submit()

    expect(field('Власна дія на день').value).toBe(initial)
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    expect(server.getRows().filter(task => task.id === 'new')).toHaveLength(0)

    await submit()

    expect(server.create).toHaveBeenLastCalledWith({
      title: initial,
      date,
      dueDate: expect.any(String),
      replaceExisting: false,
    })
    expect(container.querySelector('textarea[aria-label="Власна дія на день"]')).toBeNull()
    expect(container.textContent).toContain(initial)
    expect(container.textContent!.indexOf(existing.title))
      .toBeLessThan(container.textContent!.indexOf(initial))
    expect(container.querySelectorAll('[data-testid^="task-card-"]')).toHaveLength(2)
    expect(container.textContent).toContain('Дію збережено')
    expect(server.refetch).toHaveBeenCalledOnce()

    await clickLabel(`Дії з ${initial}`)
    await clickText('Редагувати')
    expect(field('Назва дії').value).toBe(initial)

    await write('Назва дії', edited)
    await clickText('ЗБЕРЕГТИ')

    expect(server.update).toHaveBeenCalledWith({
      id: 'new',
      title: edited,
      description: '',
    })
    expect(container.textContent).toContain(edited)
    expect(container.textContent).not.toContain(initial)

    expect(server.getRows().filter(task => task.id === 'new')).toHaveLength(1)
    expect(server.create).toHaveBeenCalledTimes(2)

    await act(async () => root.render(null))
    await act(async () => root.render(<MemoryRouter><OwnDailyActions /></MemoryRouter>))

    expect(container.textContent).toContain(edited)
    expect(container.textContent).toContain(existing.title)

    await clickLabel(`Дії з ${edited}`)
    await clickText('Видалити')
    expect(server.remove).not.toHaveBeenCalled()

    await clickText('СКАСУВАТИ')
    expect(container.textContent).toContain(edited)
    expect(server.remove).not.toHaveBeenCalled()

    await clickLabel(`Дії з ${edited}`)
    await clickText('Видалити')
    await clickText('ВИДАЛИТИ')

    expect(server.remove).toHaveBeenCalledExactlyOnceWith('new')
    expect(container.textContent).not.toContain(edited)
    expect(container.textContent).toContain(existing.title)
    expect(server.getRows().some(task => task.id === 'recommended')).toBe(true)

    await act(async () => root.render(null))
    await act(async () => root.render(<MemoryRouter><OwnDailyActions /></MemoryRouter>))

    expect(container.textContent).not.toContain(edited)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it.each(['manual', 'aiMentor'])('edits and restores a persisted %s deadline in Kyiv time', async source => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
  server.publish([{ id: 'target', title: 'Дія', description: '', source, activityDate: date, dueAt: '2099-06-04T20:59:00.000Z' } as any])
  server.update.mockReset().mockImplementation(({ id, title, description, dueAt }) => ({ unwrap: async () => {
    server.publish(server.getRows().map(task => task.id === id ? { ...task, title, description, dueAt } : task))
  } }))
  const container = document.createElement('div')
  const root = createRoot(container)
  function Screen() {
    const rows = useSyncExternalStore(server.subscribe, server.getRows)
    return <MemoryRouter><SessionSuccess session="morning" embedded onFinishDay={vi.fn()} tasks={rows.filter(task => task.source === 'aiMentor') as any} /></MemoryRouter>
  }
  const render = async () => act(async () => root.render(<Screen />))
  const setInput = async (label: string, value: string) => {
    const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) })
  }
  try {
    await render()
    if (source === 'manual') await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Запишу самостійно'))!.click())
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Дії з Дія"]')!.click())
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Редагувати')!.click())
    expect(container.querySelector<HTMLInputElement>('[aria-label="Дедлайн"]')?.value).toBe('2099-06-04')
    expect(container.querySelector<HTMLInputElement>('[aria-label="Час дедлайну"]')?.value).toBe('23:59')
    await setInput('Дедлайн', '2001-01-01')
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗБЕРЕГТИ')!.click())
    expect(container.textContent).toContain('Вкажи коректну майбутню дату й час')
    expect(server.update).not.toHaveBeenCalled()
    await setInput('Дедлайн', '2099-06-05')
    await setInput('Час дедлайну', '13:15')
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗБЕРЕГТИ')!.click())
    expect(server.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'target', dueAt: '2099-06-05T10:15:00.000Z' }))
    expect(container.textContent).toContain('05.06, 13:15')
    await act(async () => root.unmount())
    const reopened = createRoot(container)
    await act(async () => reopened.render(<Screen />))
    if (source === 'manual') await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Запишу самостійно'))!.click())
    expect(container.textContent).toContain('05.06, 13:15')
    await act(async () => reopened.unmount())
  } finally { vi.unstubAllGlobals() }
})
