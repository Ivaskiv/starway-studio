// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configureStore } from '@reduxjs/toolkit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const backend = vi.hoisted(() => ({ responses: [] as Array<any>, tasks: [] as Array<any>, calls: [] as string[], failSave: false, hold: null as Promise<void> | null }))
vi.mock('@/services/api', async () => {
  const { createApi } = await import('@reduxjs/toolkit/query/react')
  return { api: createApi({ reducerPath: 'api', tagTypes: ['MicroTasks', 'Journal', 'GamificationProfile', 'Streak', 'Progress'], baseQuery: async (arg: any) => {
    const path = typeof arg === 'string' ? arg : arg.url
    backend.calls.push(`${arg.method ?? 'GET'} ${path}`)
    if (path === '/mentor/micro-tasks/response' && arg.method === 'POST') {
      if (backend.hold) await backend.hold
      if (backend.failSave) return { error: { status: 500, data: {} } }
      const previous = backend.responses.find(item => item.microTaskId === arg.body.microTaskId)
      const item = { id: `response-${arg.body.microTaskId}`, userId: 'u', completed: false, ...previous, ...arg.body }
      backend.responses = [...backend.responses.filter(existing => existing.microTaskId !== item.microTaskId), item]; return { data: item }
    }
    if (path === '/mentor/micro-tasks/response') return { data: structuredClone(backend.responses) }
    if (path === '/mentor/micro-tasks') return { data: structuredClone(backend.tasks) }
    if (path.endsWith('/complete')) {
      const id = path.split('/').at(-2)
      backend.tasks = backend.tasks.map(item => item.id === id ? { ...item, status: 'COMPLETED', completedAt: '2026-12-09T12:00:00Z' } : item)
      return { data: { ok: true } }
    }
    return { data: [] }
  }, endpoints: () => ({}) }) }
})
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), { isLoading: false }] }))
vi.mock('@/features/zoom/components/calendar/Calendar', () => ({ default: ({ activities, onOpenActivity }: any) => <div>{activities.map((item: any) => <button key={item.id} onClick={() => onOpenActivity(item.id)}>{`Календар ${item.id}`}</button>)}</div> }))
vi.mock('@/features/zoom/components/user/UserCreateModal', () => ({ UserCreateModal: () => null }))
import { api } from '@/services/api'
import { MicroTaskCard } from '@/features/microTask/components/MicroTaskCard'
import { MicroTaskList } from '@/features/microTask/components/MicroTaskList'
import { useMicroTasks } from '@/features/microTask/hooks/useMicroTasks'
import { UserSessionsView } from '@/features/zoom/components/user/UserSessionsView'
import type { MicroTask } from '@/features/microTask/types/types'
const task: MicroTask = { id: 'task-1', userId: 'u', title: 'Дія', source: 'aiMentor', status: 'PENDING' }
let container: HTMLDivElement, root: ReturnType<typeof createRoot>, store: ReturnType<typeof makeStore>
function makeStore() { return configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: get => get().concat(api.middleware) }) }
function view(item = task) { return <Provider store={store}><MemoryRouter><MicroTaskCard task={item} position={1} onComplete={vi.fn()} /></MemoryRouter></Provider> }
function ListHarness() {
  const { tasks, completeTask } = useMicroTasks()
  return <><p data-testid="count">{tasks.filter(item => item.status === 'COMPLETED').length}/{tasks.length}</p><MicroTaskList tasks={tasks} onComplete={id => void completeTask(id)} /></>
}
function CalendarHarness() {
  const model = { userId: 'u', activeTab: 'sessions', zoomAccess: { hasFocus: true }, mySessionsFilter: 'upcoming', visibleCalendarSessions: [], myCalendarSessions: [], mySessionsPresentation: { counts: { upcoming: 0, past: 0, cancelled: 0 }, emptyMessage: '' }, monthStart: '', monthEnd: '' }
  return <UserSessionsView model={model as never} />
}
async function settle() { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }
function button(label: string) { const result = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === label); if (!result) throw new Error(`Missing ${label}`); return result }
async function click(label: string) { await act(async () => button(label).click()); await settle() }
async function typeText(value: string) { const element = container.querySelector('textarea[id^="task-result-"]') as HTMLTextAreaElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })) }) }
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); backend.responses = []; backend.tasks = []; backend.calls = []; backend.failSave = false; backend.hold = null; container = document.createElement('div'); document.body.append(container); root = createRoot(container); store = makeStore() })
afterEach(async () => { await act(async () => root.unmount()); store.dispatch(api.util.resetApiState()); container.remove(); vi.unstubAllGlobals() })
describe('MicroTask result editor', () => {

  it('closes the compact action menu on an outside pointer press', async () => {
    await act(async () => {
      root.render(
        <Provider store={store}>
          <MemoryRouter>
            <MicroTaskCard
              task={{ ...task, source: 'manual' }}
              position={1}
              compactOwn
              onComplete={vi.fn()}
              onEdit={vi.fn()}
              onDelete={vi.fn()}
            />
          </MemoryRouter>
        </Provider>,
      )
    })
    await settle()

    const menuButton = container.querySelector<HTMLButtonElement>('[aria-label="Дії з Дія"]')!
    await act(async () => menuButton.click())
    expect(menuButton.getAttribute('aria-expanded')).toBe('true')
    expect(container.textContent).toContain('Редагувати')

    await act(async () => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })

    expect(menuButton.getAttribute('aria-expanded')).toBe('false')
    expect(container.textContent).not.toContain('Редагувати')
  })


  it('completes a persisted compact own action exactly once', async () => {
    backend.tasks = [
      { ...task, source: 'manual', persist: true },
      { ...task, id: 'task-2', title: 'Інша дія', source: 'manual', persist: true },
    ]
    const onComplete = vi.fn()

    function CompactHarness() {
      const { tasks } = useMicroTasks()
      return <>{tasks.map(item => (
        <MicroTaskCard
          key={item.id}
          task={item}
          position={1}
          compactOwn
          onComplete={onComplete}
        />
      ))}</>
    }

    const render = () => (
      <Provider store={store}>
        <MemoryRouter><CompactHarness /></MemoryRouter>
      </Provider>
    )

    await act(async () => root.render(render()))
    await vi.waitFor(() => {
      expect(container.querySelector('[aria-label="Виконати Дія"]')).not.toBeNull()
    })

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Виконати Дія"]')!.click()
    })
    await settle()
    await typeText('Власний результат')
    await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')

    await vi.waitFor(() => {
      expect(container.querySelector('[aria-label="Виконати Дія"]')?.getAttribute('aria-checked')).toBe('true')
    })

    expect(backend.calls.filter(call => call === 'PATCH /mentor/micro-tasks/task-1/complete')).toHaveLength(1)
    expect(backend.tasks.map(item => item.status)).toEqual(['COMPLETED', 'PENDING'])
    expect(backend.responses.find(item => item.microTaskId === 'task-1')).toMatchObject({
      reflection: 'Власний результат',
      completed: true,
      allowAnalysis: false,
    })
    expect(onComplete).not.toHaveBeenCalled()

    await act(async () => root.unmount())
    store.dispatch(api.util.resetApiState())
    store = makeStore()
    root = createRoot(container)
    await act(async () => root.render(render()))

    await vi.waitFor(() => {
      expect(container.querySelector('[aria-label="Виконати Дія"]')?.getAttribute('aria-checked')).toBe('true')
    })
  })

  it('displays the actual seven-day task duration', async () => {
    await act(async () => root.render(view({ ...task, daysToComplete: 7 })))
    expect(container.textContent).toContain('7 днів')
    expect(container.textContent).not.toContain('3 дні')
  })
  it.each(['list', 'calendar'] as const)('saves and completes only the selected task from the %s entry point', async mode => {
    backend.tasks = [task, { ...task, id: 'task-2', title: 'Дія Б' }]
    backend.responses = [{ id: 'r2', userId: 'u', microTaskId: 'task-2', reflection: 'Чернетка Б', completed: false, allowAnalysis: false }]
    const render = () => <Provider store={store}><MemoryRouter>{mode === 'list' ? <ListHarness /> : <CalendarHarness />}</MemoryRouter></Provider>
    await act(async () => root.render(render())); await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) }); await settle()
    if (mode === 'calendar') await click('Календар task-1')
    else await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="done-btn-task-1"]')!.click())
    if (mode === 'calendar') await click('ВИКОНАТИ ЗАВДАННЯ')
    await typeText('Результат А'); await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) }); await settle()
    expect(backend.tasks.map(item => item.status)).toEqual(['COMPLETED', 'PENDING'])
    expect(backend.calls.filter(call => call === 'GET /mentor/micro-tasks').length).toBeGreaterThanOrEqual(2)
    expect(backend.responses.find(item => item.microTaskId === 'task-1')?.reflection).toBe('Результат А')
    expect(backend.responses.find(item => item.microTaskId === 'task-2')?.reflection).toBe('Чернетка Б')
    if (mode === 'list') {
      expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('1/2')
      await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="done-btn-task-2"]')!.click())
    } else {
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Закрити"]')!.click())
      await click('Календар task-2'); await click('ВИКОНАТИ ЗАВДАННЯ')
    }
    expect((container.querySelector('textarea[id^="task-result-"]') as HTMLTextAreaElement).value).toBe('Чернетка Б')
    await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) }); await settle()
    expect(backend.tasks.map(item => item.status)).toEqual(['COMPLETED', 'COMPLETED'])
    if (mode === 'list') expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('2/2')
  })
  it('keeps responses and completion requests separate when switching between two tasks', async () => {
    backend.responses = [{ id: 'response-task-2', userId: 'u', microTaskId: 'task-2', reflection: 'Власна чернетка Б', completed: false, allowAnalysis: false }]
    await act(async () => root.render(view())); await settle()
    await click('ВИКОНАТИ ЗАВДАННЯ'); await typeText('Результат А'); await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    expect(backend.calls).toContain('PATCH /mentor/micro-tasks/task-1/complete')
    expect(backend.responses.find(item => item.microTaskId === 'task-1')).toMatchObject({ reflection: 'Результат А', completed: true })
    expect(backend.responses.find(item => item.microTaskId === 'task-2')).toMatchObject({ reflection: 'Власна чернетка Б', completed: false })
    await act(async () => root.render(view({ ...task, id: 'task-2', title: 'Дія Б' }))); await settle()
    await click('ВИКОНАТИ ЗАВДАННЯ')
    expect((container.querySelector('textarea[id^="task-result-"]') as HTMLTextAreaElement).value).toBe('Власна чернетка Б')
    await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    expect(backend.calls.filter(call => call.startsWith('PATCH '))).toEqual([
      'PATCH /mentor/micro-tasks/task-1/complete', 'PATCH /mentor/micro-tasks/task-2/complete',
    ])
    expect(backend.responses.find(item => item.microTaskId === 'task-1').reflection).toBe('Результат А')
  })
  it('saves a draft through RTK Query and restores the server value after remount', async () => {
    await act(async () => root.render(view())); await settle(); await click('ВИКОНАТИ ЗАВДАННЯ')
    expect((container.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(false)
    await typeText('Мій запис'); await act(async () => { await new Promise(resolve => setTimeout(resolve, 750)) }); await settle()
    expect(backend.responses[0]).toMatchObject({ microTaskId: 'task-1', reflection: 'Мій запис', allowAnalysis: false })
    expect(container.textContent).toContain('Збережено')
    await act(async () => root.unmount()); root = createRoot(container); store = makeStore()
    await act(async () => root.render(view())); await settle(); await click('ВИКОНАТИ ЗАВДАННЯ')
    expect((container.querySelector('textarea[id^="task-result-"]') as HTMLTextAreaElement).value).toBe('Мій запис')
  })
  it('keeps input on failure and completes only after a successful save', async () => {
    await act(async () => root.render(view())); await settle(); await click('ВИКОНАТИ ЗАВДАННЯ'); await typeText('Важливий текст')
    backend.failSave = true; await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    expect(backend.calls).not.toContain('PATCH /mentor/micro-tasks/task-1/complete')
    expect((container.querySelector('textarea[id^="task-result-"]') as HTMLTextAreaElement).value).toBe('Важливий текст')
    expect(container.textContent).toContain('Не вдалося зберегти')
    backend.failSave = false; await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    expect(backend.calls.slice(-2)).toEqual(['POST /mentor/micro-tasks/response', 'PATCH /mentor/micro-tasks/task-1/complete'])
  })
  it('shows a completed result fetched from the server', async () => {
    backend.responses = [{ id: 'r', userId: 'u', microTaskId: 'task-1', reflection: 'Збережений результат', completed: true, allowAnalysis: true }]
    await act(async () => root.render(view({ ...task, status: 'COMPLETED' }))); await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) }); await settle()
    expect(container.textContent).toContain('Збережений результат')
    expect(container.textContent).toContain('МІЙ РЕЗУЛЬТАТ')
  })
  it('keeps the existing completion action for local-only tasks without inventing a saved result', async () => {
    const complete = vi.fn()
    await act(async () => root.render(<Provider store={store}><MemoryRouter><MicroTaskCard task={{ ...task, persist: false, status: 'manual' }} position={1} onComplete={complete} /></MemoryRouter></Provider>))
    await click('ВИКОНАТИ ЗАВДАННЯ')
    expect(container.textContent).toContain('Запис результату для нього недоступний')
    await click('ПОЗНАЧИТИ ВИКОНАНИМ')
    expect(complete).toHaveBeenCalledOnce()
    expect(backend.calls).not.toContain('POST /mentor/micro-tasks/response')
  })
  it('waits for the final save before completing and records explicit consent', async () => {
    await act(async () => root.render(view())); await settle(); await click('ВИКОНАТИ ЗАВДАННЯ')
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement
    await act(async () => checkbox.click())
    let release!: () => void
    backend.hold = new Promise<void>(resolve => { release = resolve })
    await act(async () => button('ЗБЕРЕГТИ І ЗАВЕРШИТИ').click()); await settle()
    expect(backend.calls).not.toContain('PATCH /mentor/micro-tasks/task-1/complete')
    await act(async () => { backend.hold = null; release(); await Promise.resolve() }); await settle()
    expect(backend.responses[0].allowAnalysis).toBe(true)
    expect(backend.calls).toContain('PATCH /mentor/micro-tasks/task-1/complete')
  })
  it('finishes after an earlier in-flight draft without overwriting the final text', async () => {
    await act(async () => root.render(view())); await settle(); await click('ВИКОНАТИ ЗАВДАННЯ')
    let release!: () => void
    backend.hold = new Promise<void>(resolve => { release = resolve })
    await typeText('Стара чернетка')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 750)) }); await settle()
    await typeText('Остаточний результат')
    await act(async () => button('ЗБЕРЕГТИ І ЗАВЕРШИТИ').click()); await settle()
    expect(backend.calls.filter(call => call === 'POST /mentor/micro-tasks/response')).toHaveLength(1)
    expect(backend.calls).not.toContain('PATCH /mentor/micro-tasks/task-1/complete')
    await act(async () => { backend.hold = null; release(); await Promise.resolve() }); await settle()
    expect(backend.responses[0]).toMatchObject({ reflection: 'Остаточний результат', completed: true })
    expect(backend.calls.slice(-2)).toEqual(['POST /mentor/micro-tasks/response', 'PATCH /mentor/micro-tasks/task-1/complete'])
  })
  it('lets an overdue task save its result and complete through the existing API', async () => {
    await act(async () => root.render(view({ ...task, status: 'expired', title: 'Скласти список підтримки' })))
    await settle()
    await click('ВИКОНАТИ ЗАВДАННЯ')
    await typeText('Мій список підтримки')
    await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    expect(backend.responses[0]).toMatchObject({ microTaskId: 'task-1', reflection: 'Мій список підтримки', completed: true, allowAnalysis: false })
    expect(backend.calls.slice(-2)).toEqual(['POST /mentor/micro-tasks/response', 'PATCH /mentor/micro-tasks/task-1/complete'])
  })

})
