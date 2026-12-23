// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('@/features/social/utils/telegramWebApp', () => ({ isTelegramMiniApp: () => true }))
const edit = vi.hoisted(() => vi.fn(() => ({ unwrap: () => Promise.resolve() })))
vi.mock('@/features/microTask/services/microTask.api', () => ({ useUpdateMicroTaskDetailsMutation: () => [edit] }))
vi.mock('@/features/microTask/components/MicroTaskList', () => ({ MicroTaskList: ({ onEdit }: { onEdit: (id: string) => void }) => <div>Поточні завдання<button onClick={() => onEdit('existing')}>Редагувати</button></div> }))
import Tab from '@/features/daily-cycle/components/aiMentorDashboard/AiMentorDashboardMicrotasksTab'

it('adds one owned action without replacing existing tasks and keeps inputs after failure', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const unwrap = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'new' })
  const createManualTask = vi.fn(() => ({ unwrap }))
  const state = { location: { pathname: '/miniapp/mentor' }, visibleMicroTasks: [{ id: 'existing', title: 'Початкова назва', description: 'Початковий опис' }], visibleMicroTaskProgress: { completedCount: 0 }, hasTasksToday: true, activeMicrotaskDateKey: '2026-12-17', createManualTask, refetchMicroTasks: vi.fn(), microtaskPromptStage: 'choice' } as any
  const container = document.createElement('div'), root = createRoot(container)
  try {
    await act(async () => root.render(<Tab state={state} />))
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="manual-task-btn"]')!.click())
    const title = container.querySelector<HTMLInputElement>('#own-action-title')!
    const description = container.querySelector<HTMLTextAreaElement>('#own-action-description')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, 'Моя дія'); title.dispatchEvent(new Event('input', { bubbles: true })); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(description, 'Опис'); description.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Не вдалося зберегти')
    expect(title.value).toBe('Моя дія')
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(createManualTask).toHaveBeenLastCalledWith({ title: 'Моя дія', description: 'Опис', date: '2026-12-17', replaceExisting: false })
    expect(state.refetchMicroTasks).toHaveBeenCalledOnce()
    expect(container.textContent).toContain('Поточні завдання')
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'Редагувати')!.click())
    expect(container.querySelector<HTMLInputElement>('#own-action-title')?.value).toBe('Початкова назва')
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(edit).toHaveBeenCalledWith({ id: 'existing', title: 'Початкова назва', description: 'Початковий опис' })
    expect(createManualTask).toHaveBeenCalledTimes(2)
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals() }
})

it.each(['manual', 'aiMentor'])('edits the deadline through the task-list pencil for %s', async source => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  edit.mockClear()
  const task = { id: 'existing', title: 'Назва', description: 'Опис', source, dueAt: '2099-06-04T20:59:00.000Z' }
  const state = { location: { pathname: '/miniapp/mentor' }, visibleMicroTasks: [task], visibleMicroTaskProgress: { completedCount: 0 }, hasTasksToday: true, activeMicrotaskDateKey: '2026-12-17', refetchMicroTasks: vi.fn(), microtaskPromptStage: 'choice' } as any
  const container = document.createElement('div'), root = createRoot(container)
  try {
    await act(async () => root.render(<Tab state={state} />))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'Редагувати')!.click())
    expect(container.querySelector<HTMLInputElement>('[aria-label="Дедлайн"]')?.value).toBe('2099-06-04')
    const time = container.querySelector<HTMLInputElement>('[aria-label="Час дедлайну"]')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(time, '13:15'); time.dispatchEvent(new Event('input', { bubbles: true })); time.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(edit).toHaveBeenCalledWith({ id: 'existing', title: 'Назва', description: 'Опис', dueAt: '2099-06-04T10:15:00.000Z' })
    expect(state.refetchMicroTasks).toHaveBeenCalledOnce()
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals() }
})
