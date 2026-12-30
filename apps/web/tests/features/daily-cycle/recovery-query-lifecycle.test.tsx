// @vitest-environment jsdom
import { act, createElement, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ view: {} as any, sessionStatus: 'authenticated', entryPending: false, requested: undefined as any, requestedPending: false, mentorLocked: true, paid: true, cycleDays: 1, yesterday: null as any, entry: { id: 'entry-1', content: { evening: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd' }, eveningMeta: { lastQuestionIndex: 4 } } } as any, submit: vi.fn(), save: vi.fn(), manual: vi.fn(), todayRefetch: vi.fn(), requestedRefetch: vi.fn(), historyRefetch: vi.fn(), taskRefetch: vi.fn(), dates: [] as string[] }))
vi.mock('framer-motion', () => ({ AnimatePresence: ({ children }: any) => children, motion: { div: ({ children, initial, animate, exit, transition, ...props }: any) => <div {...props}>{children}</div> } }))
vi.mock('react-redux', () => ({ useSelector: (fn: any) => fn({ auth: { user: { id: 'telegram-user' } } }) }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => 'USER' }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({ useSessionOrchestrator: () => ({ appState: state.sessionStatus, authRestoreStatus: 'ready', canRunProtectedQueries: true, isSystemReady: true, systemStateData: { aiModules: [{ moduleId: 'AI_MENTOR', isLocked: state.mentorLocked, accessLevel: state.mentorLocked ? 'NONE' : 'PAID', lockReason: state.mentorLocked ? 'NO_SUBSCRIPTION' : null }], products: { owned: [], subscribed: [], templates: [] }, accessControl: { hasSubscription: true }, subscription: { isActive: state.paid } } }) }))
vi.mock('@/layout/MainLayout', () => ({ default: Outlet }))
vi.mock('@/components/miniapp/MiniAppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/features/zoom/routes/MiniAppCalendarRoute', () => ({ default: () => null }))
vi.mock('@/features/zoom/services/zoom.api', () => ({ useGetUpcomingSessionQuery: () => ({}) }))
vi.mock('@/features/auth/components/ProtectedRoute', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/features/vision/hooks/useVisionPage', () => ({ useVisionPage: () => state.view }))
vi.mock('@/features/daily-cycle/components/DailyCycleCompletionState', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/daily-cycle/components/DailyCycleCompletionState')>()
  const { Provider } = await vi.importActual<typeof import('react-redux')>('react-redux')
  const { configureStore } = await import('@reduxjs/toolkit')
  const { api } = await import('@/services/api')
  const store = configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: getDefault => getDefault().concat(api.middleware) })
  return { ...actual, DailyCycleCompletionState: (props: React.ComponentProps<typeof actual.DailyCycleCompletionState>) => <Provider store={store}><actual.DailyCycleCompletionState {...props} /></Provider> }
})
vi.mock('@/features/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'telegram-user' } }) }))
vi.mock('@/features/app/useAppFlowStore', () => ({ useAppFlowStore: () => vi.fn() }))
vi.mock('@/features/analytics/services/events.api', () => ({ useTrackFrontendEventMutation: () => [vi.fn()] }))
vi.mock('@/features/web-map/services/web-map.api', () => ({
  useUpdateGoalProgressMutation: () => [vi.fn(), { isLoading: false }], useSetPrimaryGoalMutation: () => [vi.fn(), { isLoading: false }],
  useConfirmMonthPlanMutation: () => [vi.fn(), { isLoading: false }], useGenerateMonthPlanAiDraftMutation: () => [vi.fn(), { isLoading: false }], useGetDailyQuestionQuery: () => ({}),
}))
vi.mock('@/features/vision/services/vision.api', () => ({ useGetVisionQuery: () => ({}) }))
vi.mock('@/features/vision/components/tabs/CoachTab', () => ({ CoachTab: () => <div>COACH PANEL</div> }))
vi.mock('@/features/vision/components/tabs/GoalsTab', () => ({ GoalsTab: () => <div>GOALS PANEL</div> }))
vi.mock('@/components/miniapp/BottomNav', () => ({ default: () => null }))
vi.mock('@/layout/DashboardSideRails', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppMentorSection', () => ({ default: () => <div>AI CHAT</div> }))
vi.mock('@/features/social/components/MiniAppJournalSection', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppLibrarySection', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppProfileSection', () => ({ default: () => null }))
vi.mock('@/features/social/components/MiniAppTrackerSection', () => ({ default: () => null }))
vi.mock('@/features/social/hooks/useMiniAppMentorChat', () => ({ useMiniAppMentorChat: () => ({}) }))
vi.mock('@/features/social/hooks/useMiniAppTelegram', () => ({ useMiniAppTelegram: () => ({ isBootstrappingAuth: false }) }))
vi.mock('@/features/social/hooks/useMiniAppViewModel', () => ({ useMiniAppViewModel: () => ({}) }))
vi.mock('@/features/gamification/services/gamification.api', () => ({ useGetSummaryQuery: () => ({}) }))
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), {}] }))
vi.mock('@/features/auth/services/auth.api', () => ({ useGetTelegramLinkUrlQuery: () => ({}), useGetTelegramStatusQuery: () => ({}) }))
vi.mock('@/features/notifications/services/notifications.api', () => ({ useSendSessionHandoffMutation: () => [vi.fn(), {}] }))
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({ data: { isActive: true, currentDay: 1 } }), useStartTrialMutation: () => [vi.fn(), {}] }))
vi.mock('@/features/wheel/services/wheel.api', () => ({ useGetLatestWheelAssessmentQuery: () => ({}) }))
vi.mock('@/features/user/hooks/useUserProgress', () => ({ useUserProgress: () => ({ dayNumber: 1, coreProgress: { cycleDays: state.cycleDays } }) }))
const tasks: any[] = []
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks, refresh: state.taskRefetch, createManualTask: state.manual }) }))
vi.mock('@/features/daily-cycle/hooks/useDailyCycle', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/features/daily-cycle/hooks/useDailyCycle')>(),
  useDailyCycle: () => ({ activeStep: { step: 'morning', resumeFrom: 0 }, hasUnfinishedYesterday: Boolean(state.yesterday), yesterdayEntry: state.yesterday }),
}))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useRetryDayAnalysisMutation: () => [vi.fn(), {}],
  useRetryMorningMicrotasksMutation: () => [vi.fn(), {}],
  useGetTodayEntryQuery: (_: unknown, options: { skip: boolean }) => ({ data: options.skip ? undefined : state.entry, isLoading: state.entryPending, isFetching: state.entryPending, isUninitialized: false, isSuccess: !state.entryPending, isError: false, refetch: () => { if (options.skip) throw new Error('Cannot refetch a query that has not been started yet.'); return state.todayRefetch() } }), useGetDailyEntryByDateQuery: (date: string, options: { skip: boolean }) => { if (!options.skip) state.dates.push(date); return { currentData: options.skip ? undefined : state.requested, isSuccess: !state.requestedPending, refetch: state.requestedRefetch } },
  useGetDailyHistoryQuery: () => ({ data: state.yesterday ? [state.yesterday] : undefined, refetch: state.historyRefetch }), useSaveMorningAnswerMutation: () => [vi.fn()], useSaveSessionAnswerMutation: () => [state.save], useSubmitDailyCycleMutation: () => [state.submit, {}], useSkipPreviousDayMutation: () => [vi.fn(), {}],
}))


describe('morning recovery query lifecycle', () => {
  const yesterday = '2026-11-22'
  beforeEach(() => {
    localStorage.clear()
    state.entryPending = false
    state.requestedPending = false
    state.requested = undefined
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-23T12:00:00'))
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    state.yesterday = { id: 'yesterday-entry', date: `${yesterday}T12:00:00.000Z`, content: { morning: { identity: 'a' }, morningMeta: { completedAt: '2026-11-22T12:00:00Z' } } }
    state.entry = { id: 'today-entry', content: { morning: { identity: 'a' }, morningMeta: { completedAt: '2026-11-23T12:00:00Z' } } }
    state.manual.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ id: 'manual' }) })
    state.todayRefetch.mockReset().mockResolvedValue({})
    state.requestedRefetch.mockReset().mockResolvedValue({})
    state.historyRefetch.mockReset().mockResolvedValue({})
    state.taskRefetch.mockReset().mockResolvedValue({})
  })
  afterEach(() => vi.useRealTimers())
  async function mount(recovery = true) {
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); const root = createRoot(container)
    const render = () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="morning" initialDateKey={recovery ? yesterday : undefined} /></MemoryRouter>)
    await act(async () => render())
    return { container, root, render }
  }
  it('returns from a completed morning through the existing close callback without submitting again', async () => {
    state.yesterday = null
    state.submit.mockClear()
    const onClose = vi.fn()
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      await act(async () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="morning" onClose={onClose} /></MemoryRouter>))
      const back = [...container.querySelectorAll('button')].find(button => button.textContent === 'Зроблю пізніше')
      expect(back).toBeDefined()
      await act(async () => back!.click())
      expect(onClose).toHaveBeenCalledOnce()
      expect(state.submit).not.toHaveBeenCalled()
      expect(state.entry.content.morning.identity).toBe('a')
    } finally {
      await act(async () => root.unmount())
    }
  })
  it('reopens a completed morning with two active tasks from an earlier entry without submitting', async () => {
    state.yesterday = null
    state.submit.mockClear()
    tasks.push(...['Попереднє завдання А', 'Попереднє завдання Б'].map((title, i) => ({ id: `earlier-${i}`, title, userId: 'telegram-user', generatedFromEntryId: 'earlier-entry', status: 'PENDING', source: 'aiMentor', dueAt: '2026-11-24T12:00:00Z' })))
    tasks.push(...Array.from({ length: 4 }, (_, i) => ({ id: `manual-${i}`, title: `Власна дія ${i}`, generatedFromEntryId: 'today-entry', status: 'PENDING', source: 'manual', taskKind: 'manual' })))
    const onOpenMicroTasks = vi.fn()
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); const root = createRoot(container)
    const render = () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="morning" onOpenMicroTasks={onOpenMicroTasks} /></MemoryRouter>)
    await act(async () => render())
    try {
      expect(container.textContent).toContain('У тебе вже є активні завдання. Продовж їх виконання')
      expect(container.textContent).toContain('Попереднє завдання А')
      expect(container.textContent).toContain('Попереднє завдання Б')
      expect(container.textContent).not.toContain('Готуємо твої мікрозавдання')
      await act(async () => { vi.advanceTimersByTime(28000) })
      expect(state.taskRefetch).not.toHaveBeenCalled()
      expect(container.textContent).not.toContain('ПОВТОРИТИ СТВОРЕННЯ')
      await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ПЕРЕЙТИ ДО ЗАВДАНЬ')!.click())
      expect(onOpenMicroTasks).toHaveBeenCalledWith('2026-11-23')
      await act(async () => render())
      expect(state.submit).not.toHaveBeenCalled()
      expect(container.textContent?.match(/Попереднє завдання А/g)).toHaveLength(1)
    } finally { await act(async () => root.unmount()); tasks.length = 0 }
  })
  it('opens the tasks route from the morning completion button', async () => {
    state.yesterday = null
    tasks.push(...['a', 'b'].map(id => ({ id, title: id, generatedFromEntryId: 'earlier-entry', status: 'PENDING', source: 'aiMentor' })))
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const paths: string[] = []
    function Trace() { const location = useLocation(); useEffect(() => { paths.push(location.pathname + location.search) }, [location]); return null }
    const container = document.createElement('div'); const root = createRoot(container)
    try {
      await act(async () => root.render(<MemoryRouter initialEntries={['/miniapp/daily-cycle']}><Trace /><DailyCycleFlow embedded initialSession="morning" /></MemoryRouter>))
      await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ПЕРЕЙТИ ДО ЗАВДАНЬ')!.click())
      expect(paths.at(-1)).toBe('/app/dashboard/tasks?date=2026-11-23')
    } finally { await act(async () => root.unmount()); tasks.length = 0 }
  })
  it('restores server answers and the unsent final answer after a pending reload', async () => {
    const saved = { identity: 'one', qualities: 'two', goals: 'three', focus: 'four', state: 'five' }
    localStorage.setItem('starway_daily_cycle_draft:telegram-user:morning:2026-11-23', JSON.stringify({ answers: { worthy: 'unsent' }, step: 5 }))
    state.entry = undefined
    state.entryPending = true
    const { container, root, render } = await mount(false)
    state.entry = { id: 'today-entry', content: { morning: saved, morningMeta: { lastQuestionIndex: 5 } } }
    state.entryPending = false
    await act(async () => render())
    expect(container.querySelector('textarea')?.value).toBe('unsent')
    expect(container.textContent).toContain('Якою я обираю бути сьогодні')
    expect(JSON.parse(localStorage.getItem('starway_daily_cycle_draft:telegram-user:morning:2026-11-23')!).answers.identity).toBe('one')
    await act(async () => root.unmount())
  })
  it('restores five server answers and resumes at question six after loading', async () => {
    state.entry = undefined
    state.entryPending = true
    const { container, root, render } = await mount(false)
    state.entry = { id: 'today-entry', content: { morning: { identity: 'one', qualities: 'two', goals: 'three', focus: 'four', state: 'five' }, morningMeta: { lastQuestionIndex: 5 } } }
    state.entryPending = false
    await act(async () => render())
    expect(container.textContent).toContain('Якою я обираю бути сьогодні')
    const draft = JSON.parse(localStorage.getItem('starway_daily_cycle_draft:telegram-user:morning:2026-11-23')!)
    expect(Object.keys(draft.answers)).toHaveLength(5)
    await act(async () => root.unmount())
  })
  it('keeps typing that occurs while the server response is pending', async () => {
    state.entry = undefined
    state.entryPending = true
    const { container, root, render } = await mount(false)
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'new typing'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    state.entry = { id: 'today-entry', content: { morning: { identity: 'older', qualities: 'server' } } }
    state.entryPending = false
    await act(async () => render())
    expect(container.querySelector('textarea')!.value).toBe('new typing')
    expect(JSON.parse(localStorage.getItem('starway_daily_cycle_draft:telegram-user:morning:2026-11-23')!).answers.qualities).toBe('server')
    state.entry = { id: 'today-entry', content: { morning: { identity: 'stale polling response' } } }
    await act(async () => render())
    expect(container.querySelector('textarea')!.value).toBe('new typing')
    await act(async () => root.unmount())
  })
  it('uses the settled date query for yesterday rather than today or stale history', async () => {
    state.yesterday = { id: 'old-history', date: `${yesterday}T12:00:00Z`, content: { morning: { identity: 'stale' } } }
    state.entry = { id: 'today-entry', content: { morning: { identity: 'today' } } }
    state.requested = undefined
    state.requestedPending = true
    const { container, root, render } = await mount()
    state.requested = { id: 'yesterday-entry', date: `${yesterday}T12:00:00Z`, content: { morning: { identity: 'yesterday' } } }
    state.requestedPending = false
    await act(async () => render())
    expect(container.querySelector('textarea')!.value).toBe('yesterday')
    await act(async () => root.unmount())
  })
  it('does not poll an unstarted today query while showing the recovery prompt', async () => {
    const { container, root } = await mount()
    expect(container.textContent).toContain('Ранок за')
    await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
    expect(state.todayRefetch).not.toHaveBeenCalled()
    expect(state.taskRefetch).not.toHaveBeenCalled()
    await act(async () => root.unmount())
  })
  it('creates one manual recovery task and refreshes recovery data before evening', async () => {
    const { container, root, render } = await mount()
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('Своє мікрозавдання'))!.click())
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Важлива дія'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('Зберегти і перейти'))!.click())
    expect(state.manual).toHaveBeenCalledTimes(1)
    expect(state.manual).toHaveBeenCalledWith(expect.objectContaining({ title: 'Важлива дія', date: yesterday }))
    expect(state.requestedRefetch).toHaveBeenCalledTimes(1)
    expect(state.historyRefetch).toHaveBeenCalledTimes(1)
    expect(state.taskRefetch).toHaveBeenCalledTimes(1)
    await act(async () => render())
    expect(state.manual).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('Ранок за')
    await act(async () => root.unmount())
  })
  it('skips the manual task and safely refreshes recovery data before evening', async () => {
    const { container, root } = await mount()
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('Жодної'))!.click())
    expect(state.manual).not.toHaveBeenCalled()
    expect(state.requestedRefetch).toHaveBeenCalledTimes(1)
    expect(state.historyRefetch).toHaveBeenCalledTimes(1)
    expect(state.taskRefetch).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('Ранок за')
    await act(async () => root.unmount())
  })
  it('keeps polling the started today query for today’s morning', async () => {
    state.yesterday = null
    const { root } = await mount(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
    expect(state.todayRefetch).toHaveBeenCalled()
    expect(state.taskRefetch).toHaveBeenCalled()
    await act(async () => root.unmount())
  })
  it('offers a choice when only manual actions exist', async () => {
    state.yesterday = null
    tasks.push(...Array.from({ length: 4 }, (_, i) => ({ id: `own-${i}`, title: `Власна дія ${i}`, generatedFromEntryId: 'today-entry', status: 'PENDING', source: 'manual', taskKind: 'manual' })))
    const { container, root } = await mount(false)
    try {
      expect(container.textContent).toContain('Запропонувати дії')
      expect(container.textContent).not.toContain('У тебе вже є активні завдання')
      await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
      expect(state.taskRefetch).toHaveBeenCalled()
    } finally { await act(async () => root.unmount()); tasks.length = 0 }
  })
  it('keeps today and its draft when unfinished yesterday arrives after an answer', async () => {
    localStorage.clear()
    state.dates = []
    state.yesterday = null
    state.entry = { id: 'today-entry', content: {} }
    state.save.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) })
    state.submit.mockReset()
    const { container, root, render } = await mount(false)
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Моя відповідь'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('ДАЛІ'))!.click())
    expect(state.save).toHaveBeenCalledTimes(1)
    expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-11-23T12:00:00.000Z', answer: 'Моя відповідь' }))
    state.yesterday = { id: 'yesterday-entry', date: `${yesterday}T12:00:00.000Z`, content: { morning: { identity: 'вчора' } } }
    await act(async () => render())
    expect(state.dates).not.toContain(yesterday)
    expect(state.save).toHaveBeenCalledTimes(1)
    expect(state.submit).not.toHaveBeenCalled()
    expect(state.manual).not.toHaveBeenCalled()
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('НАЗАД'))!.click())
    expect(container.querySelector('textarea')!.value).toBe('Моя відповідь')
    await act(async () => root.unmount())
    const recovery = await mount()
    expect(state.dates).toContain(yesterday)
    expect(recovery.container.querySelector('textarea')!.value).toBe('вчора')
    await act(async () => recovery.root.unmount())
    const today = await mount(false)
    expect(today.container.querySelector('textarea')!.value).toBe('Моя відповідь')
    expect(state.save).toHaveBeenCalledTimes(1)
    expect(state.manual).not.toHaveBeenCalled()
    await act(async () => today.root.unmount())
  })
  it('keeps the current question and answer when the server rejects an answer', async () => {
    state.yesterday = null
    state.entry = { id: 'today-entry', content: {} }
    state.save.mockReset().mockReturnValue({ unwrap: () => Promise.reject(new Error('save failed')) })
    state.submit.mockReset()
    const { container, root } = await mount(false)
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Моя відповідь'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('ДАЛІ'))!.click())
    expect(container.querySelector('textarea')!.value).toBe('Моя відповідь')
    expect(container.textContent).toContain('Не вдалося зберегти відповіді')
    expect(state.submit).not.toHaveBeenCalled()
    await act(async () => root.unmount())
  })
  it('saves the first answer when today has no entry yet', async () => {
    state.yesterday = null
    state.entry = null
    state.save.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ id: 'created-entry' }) })
    const { container, root } = await mount(false)
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Перша відповідь'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('ДАЛІ'))!.click())
    expect(state.save).toHaveBeenCalledTimes(1)
    expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ entryId: expect.any(String), answer: 'Перша відповідь', lastQuestionIndex: 1 }))
    expect(container.querySelector('textarea')!.value).toBe('')
    const second = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(second, 'Друга відповідь'); second.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(x => x.textContent?.includes('ДАЛІ'))!.click())
    expect(state.save).toHaveBeenLastCalledWith(expect.objectContaining({ entryId: 'created-entry', answer: 'Друга відповідь', lastQuestionIndex: 2 }))
    await act(async () => root.unmount())
  })
})

it('shows the saved recommendation in the authenticated Telegram daily cycle', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-23T12:00:00'))
  vi.stubGlobal('Telegram', { WebApp: { initData: 'telegram-session' } })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  const dateKey = '2026-11-23'
  const date = `${dateKey}T12:00:00Z`
  state.entryPending = false
  state.sessionStatus = 'authenticated'
  state.yesterday = null
  state.entry = {
    id: 'today-entry',
    date,
    content: { morning: { identity: 'saved' }, morningMeta: { completedAt: date } },
  }
  const taskTitles = ['Записати наступний крок', 'Запланувати час для дії']
  tasks.push(...taskTitles.map((title, index) => ({
    id: `task-${index}`, title, createdAt: date, generatedFromEntryId: state.entry.id, status: 'PENDING',
    source: index === 0 ? 'aiMentor' : 'manual',
  })))
  const paths: string[] = []
  function RouteTrace() {
    const location = useLocation()
    useEffect(() => {
      paths.push(location.pathname + location.search)
    }, [location])
    return null
  }

  const rootContainer = document.createElement('div')
  const root = createRoot(rootContainer)
  try {
    const { default: AppRouter } = await import('@/app/router/AppRouter')
    await import('@/features/daily-cycle/pages/AiMentorDashboardPage')
    const start = '/miniapp/daily-cycle?session=morning'
    await act(async () => root.render(
      <MemoryRouter initialEntries={[start]}>
        <RouteTrace />
        <Suspense fallback={null}><AppRouter /></Suspense>
      </MemoryRouter>,
    ))

    expect(rootContainer.textContent).toContain('РЕКОМЕНДОВАНІ ДІЇ')
    expect(paths).toEqual([start])
    expect(rootContainer.textContent).toContain(taskTitles[0])
    expect(rootContainer.textContent).not.toContain(taskTitles[1])
    expect(rootContainer.textContent).not.toContain('Перейти до мікрозавдань')
    for (const label of ['Ранок', 'День', 'Вечір', 'ПЕРЕЙТИ ДО ЗАВДАНЬ', 'ПЕРЕЙТИ ДО ВЕЧІРНЬОЇ СЕСІЇ', 'НАЗАД']) {
      expect([...rootContainer.querySelectorAll('button')].some(button => button.textContent === label)).toBe(true)
    }
    state.submit.mockClear()
    await act(async () => [...rootContainer.querySelectorAll('button')].find(button => button.textContent === 'ПЕРЕЙТИ ДО ВЕЧІРНЬОЇ СЕСІЇ')!.click())
    expect(rootContainer.querySelector('textarea')).not.toBeNull()
    expect(state.submit).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    tasks.length = 0
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
}, 15_000)

it.each(['morning', 'evening'] as const)('opens tasks from the %s toolbar and resumes the same draft', async session => {
  const dateKey = '2026-11-23'
  const start = `/miniapp/daily-cycle?session=${session}&date=${dateKey}`
  vi.useFakeTimers()
  vi.setSystemTime(new Date(`${dateKey}T22:00:00`))
  vi.stubGlobal('Telegram', { WebApp: { initData: 'telegram-session' } })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  state.entryPending = false
  state.sessionStatus = 'authenticated'
  state.yesterday = null
  state.submit.mockClear()
  state.save.mockClear()
  state.entry = { id: 'today-entry', date: `${dateKey}T12:00:00Z`, content: {} }
  tasks.push({ id: 'already-complete', title: 'Збережене завдання', createdAt: state.entry.date, status: 'COMPLETED' })
  const paths: string[] = []
  function RouteTrace() {
    const location = useLocation()
    const navigate = useNavigate()
    useEffect(() => {
      paths.push(location.pathname + location.search)
    }, [location])
    return <button onClick={() => navigate(-1)}>History back</button>
  }

  const container = document.createElement('div')
  const root = createRoot(container)
  const button = (label: string) => [...container.querySelectorAll('button')].find(item => item.textContent === label)
  try {
    const { Provider } = await vi.importActual<typeof import('react-redux')>('react-redux')
    const { configureStore } = await import('@reduxjs/toolkit')
    const { api } = await import('@/services/api')
    const store = configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: getDefault => getDefault().concat(api.middleware) })
    const { default: AppRouter } = await import('@/app/router/AppRouter')
    await import('@/features/daily-cycle/pages/AiMentorDashboardPage')
    await act(async () => root.render(
      <Provider store={store}><MemoryRouter initialEntries={[start]}>
        <RouteTrace />
        <Suspense fallback={null}><AppRouter /></Suspense>
      </MemoryRouter></Provider>,
    ))
    const input = container.querySelector('textarea')!
    const draft = `Незбережена відповідь (${session})`
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, draft)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => button('День')!.click())
    expect(paths).toEqual([start, `/app/dashboard/tasks?date=${dateKey}`])
    expect(container.querySelector('[data-testid="day-progress"]')).not.toBeNull()

    const returnButton = button(session === 'evening' ? 'ВЕЧІР' : 'History back')
    expect(returnButton?.disabled).toBe(false)
    await act(async () => returnButton!.click())
    expect(paths).toEqual([start, `/app/dashboard/tasks?date=${dateKey}`, start])
    expect(container.querySelector('textarea')?.value).toBe(draft)
    expect(state.submit).not.toHaveBeenCalled()
    expect(state.save).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    tasks.length = 0
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
}, 30_000)
