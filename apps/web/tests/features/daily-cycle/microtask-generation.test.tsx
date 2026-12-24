// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import AiMentorDashboardMicrotasksTab from '@/features/daily-cycle/components/aiMentorDashboard/AiMentorDashboardMicrotasksTab'
import { useMicrotasks } from '@/features/daily-cycle/hooks/dashboard/useMicrotasks'

const retry = vi.hoisted(() => vi.fn())
vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useRetryMorningMicrotasksMutation: () => [retry] }))
vi.mock('@/features/microTask/services/microTask.api', () => ({ useUpdateMicroTaskDetailsMutation: () => [vi.fn()] }))
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/microTask/components/MicroTaskList', () => ({ MicroTaskList: ({ tasks }: any) => <div>{tasks.map((task: any) => <p key={task.id}>{task.title}</p>)}</div> }))

const navigate = vi.fn()
const submit = vi.fn()
const refresh = vi.fn()
const date = '2026-11-28'
let answers: Record<string, string> | null = null
let tasks: any[] = []

function Screen() {
  const [intent, setIntent] = useState<any>(null)
  const [stage, setStage] = useState<any>('choice')
  const context: any = {
    submitDailyCycle: submit, refetchMicroTasks: refresh, microtaskPromptIntent: intent,
    setMicrotaskPromptIntent: setIntent, setMicrotaskPromptStage: setStage,
    microtaskNoticeTimerRef: { current: null }, regenerationTimerRef: { current: null },
    regenerationTickerRef: { current: null },
  }
  const derived: any = {
    todayDateKey: date, activeMicrotaskDateKey: date, activeMicrotaskDateLabel: date,
    microtaskContextEntry: { id: 'entry-1' }, morningAnswers: answers, hasMorningAnswers: Boolean(answers), visibleMicroTasks: tasks,
  }
  const actions = useMicrotasks(context, derived, { openDashboardTab: navigate } as any)
  const state: any = {
    ...actions, microtaskPromptIntent: intent, microtaskPromptStage: stage,
    visibleMicroTasks: tasks, hasTasksToday: tasks.length > 0, taskDaySteps: [],
    activeMicrotaskDateLabel: date, location: { pathname: '/dashboard/tasks' },
    canContinueToEvening: true, allTasksResolved: false, visibleMicroTaskProgress: { activeCount: tasks.length, completedCount: 0 },
    startMorningFromCycle: navigate, openEveningSession: navigate,
  }
  return <AiMentorDashboardMicrotasksTab state={state} />
}

describe('MicroTask generation in Daily Cycle', () => {
  let root: ReturnType<typeof createRoot>
  let container: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    answers = null; tasks = []; vi.clearAllMocks()
    refresh.mockResolvedValue({})
    submit.mockReturnValue({ unwrap: () => Promise.resolve({ id: 'entry-1' }) })
    retry.mockReturnValue({ unwrap: () => Promise.resolve({ result: 'completed' }) })
    container = document.createElement('div'); root = createRoot(container)
  })
  afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals() })
  async function clickGenerate() {
    await act(async () => root.render(<Screen />))
    const click = async (button: HTMLButtonElement) => { await act(async () => button.click()) }
    await click([...container.querySelectorAll('button')].find(button => button.textContent === 'Згенерувати')!)
    await click([...container.querySelectorAll('button')].find(button => button.textContent === 'Згенерувати')!)
  }
  it('stays on the screen when morning answers are missing', async () => {
    await clickGenerate()
    expect(navigate).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Спершу закрий ранок')
  })
  it('requests recommendations for the saved entry and refreshes without navigating', async () => {
    answers = { q1: 'answer' }
    await clickGenerate()
    expect(navigate).not.toHaveBeenCalled()
    expect(retry).toHaveBeenCalledExactlyOnceWith('entry-1')
    expect(submit).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTime(4000))
    expect(refresh).toHaveBeenCalledTimes(2)
    tasks = [{ id: 'persisted-id', title: 'Збережене завдання', source: 'aiMentor', generatedFromEntryId: 'entry-1' }]
    await act(async () => root.render(<Screen />))
    expect(container.textContent).toContain('Збережене завдання')
    await act(async () => vi.advanceTimersByTime(4000))
    expect(refresh).toHaveBeenCalledTimes(2)
  })
  it('renders persisted tasks on reopen without generating', async () => {
    tasks = [{ id: 'existing-id', title: 'Існуюче завдання' }]
    await act(async () => root.render(<Screen />))
    expect(container.textContent).toContain('Існуюче завдання')
    expect(submit).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })
  it('shows the cycle toolbar and lets an unfinished task lead to evening', async () => {
    tasks = [{ id: 'existing-id', title: 'Існуюче завдання', status: 'PENDING' }]
    await act(async () => root.render(<Screen />))
    const buttons = [...container.querySelectorAll('button')]
    for (const label of ['РАНОК', 'ДЕНЬ', 'ВЕЧІР']) expect(buttons.find(button => button.textContent?.trim() === label)).toBeDefined()
    const evening = buttons.find(button => button.textContent?.trim() === 'ВЕЧІР')!
    expect(evening.disabled).toBe(false)
    await act(async () => evening.click())
    expect(navigate).toHaveBeenCalledOnce()
    expect(container.textContent).not.toContain('Готуємо твої мікрозавдання')
    expect(container.textContent).toContain('0/1')
  })

  it('reveals persisted tasks when they arrive while the generation prompt is open', async () => {
    await act(async () => root.render(<Screen />))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Згенерувати')!.click())
    tasks = [{ id: 'existing-id', title: 'Готове завдання', status: 'PENDING' }]
    await act(async () => root.render(<Screen />))
    expect(container.textContent).toContain('Готове завдання')
    expect(container.textContent).not.toContain('Найчастіше це одне завдання на день')
    expect(submit).not.toHaveBeenCalled()
  })

})
