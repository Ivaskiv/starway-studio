// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { configureStore } from '@reduxjs/toolkit'
import { expect, it, vi } from 'vitest'

const server = vi.hoisted(() => ({ rows: [] as any[], responses: [] as any[], requests: [] as any[] }))
vi.mock('@/services/api', async () => {
  const { createApi } = await import('@reduxjs/toolkit/query/react')
  return { api: createApi({ reducerPath: 'api', tagTypes: ['MicroTasks', 'Journal', 'Progress'], baseQuery: async (arg: any) => {
    server.requests.push(arg)
    if (arg === '/mentor/micro-tasks/response') return { data: structuredClone(server.responses) }
    if (typeof arg !== 'string' && arg.url === '/mentor/micro-tasks/response' && arg.method === 'POST') {
      const response = { id: 'response', userId: 'user', ...arg.body }
      server.responses = [...server.responses.filter(row => row.microTaskId !== response.microTaskId), response]
      return { data: response }
    }
    if (typeof arg !== 'string' && arg.url === '/mentor/micro-tasks/manual' && arg.method === 'POST') {
      const row = { id: 'created', userId: 'user', title: arg.body.title, source: 'manual', status: 'PENDING', activityDate: arg.body.date, dueAt: arg.body.dueDate }
      server.rows = [...server.rows, row]
      return { data: row }
    }
    if (typeof arg !== 'string' && arg.method === 'PATCH' && arg.url.endsWith('/complete')) {
      const id = arg.url.split('/').at(-2)
      server.rows = server.rows.map(row => row.id === id ? { ...row, status: 'COMPLETED' } : row)
      return { data: { ok: true } }
    }
    if (typeof arg !== 'string' && arg.method === 'DELETE') {
      const id = arg.url.split('/').pop()
      server.rows = server.rows.filter(row => row.id !== id)
      return { data: { ok: true } }
    }
    if (typeof arg !== 'string' && arg.method === 'PATCH') {
      const id = decodeURIComponent(arg.url.split('/').pop())
      server.rows = server.rows.map(row => row.id === id ? { ...row, ...arg.body } : row)
      return { data: { ok: true } }
    }
    return { data: structuredClone(server.rows) }
  }, endpoints: () => ({}) }) }
})
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), {}] }))
import { api } from '@/services/api'
import { useGetMicroTasksQuery } from '@/features/microTask/services/microTask.api'
import { SessionSuccess } from '@/features/daily-cycle/components/session/SessionSuccess'

it('persists recommended and own deadlines through RTK Query and reloads them', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
  server.rows = ['aiMentor', 'manual'].map((source, i) => ({ id: `task-${i}`, userId: 'user', title: `Дія ${i}`, source, activityDate: date, status: 'PENDING', dueAt: '2099-06-04T20:59:00.000Z' }))
  server.requests = []
  server.responses = []
  const container = document.createElement('div')
  const makeStore = () => configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: get => get().concat(api.middleware) })
  function Screen() { const { data = [] } = useGetMicroTasksQuery(); return <SessionSuccess session="morning" embedded onFinishDay={vi.fn()} tasks={data.filter(task => task.source === 'aiMentor')} /> }
  let store = makeStore(), root = createRoot(container)
  const settle = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
  const render = async () => { await act(async () => root.render(<Provider store={store}><MemoryRouter><Screen /></MemoryRouter></Provider>)); await settle() }
  try {
    await render()
    for (const index of [0, 1]) {
      if (index === 1) { await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.startsWith('Запишу самостійно'))!.click()); await settle() }
      await act(async () => container.querySelector<HTMLButtonElement>(`[aria-label="Дії з Дія ${index}"]`)!.click())
      await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Редагувати')!.click())
      const time = container.querySelector<HTMLInputElement>('[aria-label="Час дедлайну"]')!
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(time, '13:15'); time.dispatchEvent(new Event('input', { bubbles: true })); time.dispatchEvent(new Event('change', { bubbles: true })) })
      await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗБЕРЕГТИ')!.click())
      await settle()
    }
    const patches = server.requests.filter(arg => typeof arg !== 'string' && arg.method === 'PATCH')
    expect(patches.map(arg => [arg.url, arg.body.dueAt])).toEqual([['/mentor/micro-tasks/task-0', '2099-06-04T10:15:00.000Z'], ['/mentor/micro-tasks/task-1', '2099-06-04T10:15:00.000Z']])
    await act(async () => root.unmount())
    store.dispatch(api.util.resetApiState())
    store = makeStore(); root = createRoot(container)
    await render()
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.startsWith('Запишу самостійно'))!.click())
    expect(container.textContent).toContain('04.06, 13:15')
  } finally { await act(async () => root.unmount()); store.dispatch(api.util.resetApiState()); vi.unstubAllGlobals() }
})

it('preserves the add draft across editing and completes via the saved-result workflow', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
  server.rows = [{ id: 'existing', userId: 'user', title: 'Існуюча дія', source: 'manual', status: 'PENDING', activityDate: date, dueAt: '2099-06-04T20:59:00.000Z' }]
  server.requests = []; server.responses = []
  const container = document.createElement('div')
  document.body.append(container)
  const makeStore = () => configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: get => get().concat(api.middleware) })
  let store = makeStore(), root = createRoot(container)
  const settle = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
  const render = async () => { await act(async () => root.render(<Provider store={store}><MemoryRouter><SessionSuccess session="morning" embedded onFinishDay={vi.fn()} /></MemoryRouter></Provider>)); await settle() }
  const click = async (label: string) => { const buttons = [...container.querySelectorAll('button')]; const button = buttons.find(item => item.textContent?.trim() === label) ?? buttons.find(item => item.textContent?.trim().startsWith(label)); expect(button).toBeDefined(); await act(async () => button!.click()); await settle() }
  const change = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => { const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; await act(async () => { Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })) }) }
  try {
    await render()
    expect(container.querySelector('textarea[aria-label="Власна дія на день"]')).toBeNull()
    await click('Запишу самостійно')
    await click('Запиши свою дію…')
    expect(container.querySelector<HTMLInputElement>('[aria-label="Час дедлайну"]')?.value).toBe('23:59')
    await change(container.querySelector<HTMLTextAreaElement>('[aria-label="Власна дія на день"]')!, 'Чернетка дії')
    await change(container.querySelector<HTMLInputElement>('[aria-label="Дедлайн"]')!, '2099-06-05')
    await change(container.querySelector<HTMLInputElement>('[aria-label="Час дедлайну"]')!, '20:00')
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Дії з Існуюча дія"]')!.click())
    await click('Редагувати')
    expect(container.querySelector('textarea[aria-label="Власна дія на день"]')).toBeNull()
    await click('СКАСУВАТИ')
    await click('Запиши свою дію…')
    expect(container.querySelector<HTMLTextAreaElement>('[aria-label="Власна дія на день"]')?.value).toBe('Чернетка дії')
    expect(container.querySelector<HTMLInputElement>('[aria-label="Дедлайн"]')?.value).toBe('2099-06-05')
    expect(container.querySelector<HTMLInputElement>('[aria-label="Час дедлайну"]')?.value).toBe('20:00')
    await click('+ ДОДАТИ ТА ЗБЕРЕГТИ')
    expect(server.rows.find(row => row.id === 'created')?.dueAt).toBe('2099-06-05T17:00:00.000Z')
    expect(container.textContent).toContain('05.06, 20:00')
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Виконати Чернетка дії"]')!.click())
    expect(server.rows.find(row => row.id === 'created')?.status).toBe('PENDING')
    await click('ЗБЕРЕГТИ І ЗАВЕРШИТИ')
    expect(server.rows.find(row => row.id === 'created')?.status).toBe('COMPLETED')
    const calls = server.requests.filter(arg => typeof arg !== 'string').map(arg => `${arg.method} ${arg.url}`)
    expect(calls.indexOf('POST /mentor/micro-tasks/response')).toBeLessThan(calls.indexOf('PATCH /mentor/micro-tasks/created/complete'))
    await act(async () => root.unmount()); store.dispatch(api.util.resetApiState())
    store = makeStore(); root = createRoot(container); await render()
    await click('Запишу самостійно')
    expect(container.querySelector('[aria-label="Виконати Чернетка дії"]')?.getAttribute('aria-checked')).toBe('true')
    expect(container.querySelector('[data-testid="task-card-created"] p')?.className).toContain('line-through')
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Дії з Чернетка дії"]')!.click())
    await click('Видалити')
    expect(server.rows.some(row => row.id === 'created')).toBe(true)
    await click('СКАСУВАТИ')
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Дії з Чернетка дії"]')!.click())
    await click('Видалити'); await click('ВИДАЛИТИ')
    expect(server.rows.some(row => row.id === 'created')).toBe(false)
  } finally { await act(async () => root.unmount()); store.dispatch(api.util.resetApiState()); container.remove(); vi.unstubAllGlobals() }
})
