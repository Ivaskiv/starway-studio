// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ view: {} as any, sessionStatus: 'authenticated', mentorLocked: true, role: 'USER', paid: true, cycleDays: 1, yesterday: null as any, entry: { id: 'entry-1', content: { evening: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd' }, eveningMeta: { lastQuestionIndex: 4 } } } as any, submit: vi.fn(), save: vi.fn(), refetch: vi.fn() }))
vi.mock('framer-motion', () => ({ AnimatePresence: ({ children }: any) => children, motion: { div: ({ children, initial, animate, exit, transition, ...props }: any) => <div {...props}>{children}</div> } }))
vi.mock('react-redux', async (original) => ({ ...await original<typeof import('react-redux')>(), useSelector: (fn: any) => fn({ auth: { user: { id: 'telegram-user' } } }) }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => true }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({ useSessionOrchestrator: () => ({ appState: state.sessionStatus, canRunProtectedQueries: true, isSystemReady: true, systemStateData: { aiModules: [{ moduleId: 'AI_MENTOR', isLocked: state.mentorLocked, accessLevel: state.mentorLocked ? 'NONE' : 'PAID', lockReason: state.mentorLocked ? 'NO_SUBSCRIPTION' : null }], products: { owned: [], subscribed: [], templates: [] }, permissions: { role: state.role }, accessControl: { hasSubscription: true }, subscription: { isActive: state.paid } } }) }))
vi.mock('@/features/vision/hooks/useVisionPage', () => ({ useVisionPage: () => state.view }))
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
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({ data: { isActive: true, currentDay: 1 } }) }))
vi.mock('@/features/wheel/services/wheel.api', () => ({ useGetLatestWheelAssessmentQuery: () => ({}) }))
vi.mock('@/features/user/hooks/useUserProgress', () => ({ useUserProgress: () => ({ dayNumber: 1, coreProgress: { cycleDays: state.cycleDays } }) }))
const tasks: any[] = []
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks: [...tasks], refresh: vi.fn(), createManualTask: vi.fn() }) }))
vi.mock('@/features/daily-cycle/hooks/useDailyCycle', () => ({ useDailyCycle: () => ({ activeStep: { step: 'morning', resumeFrom: 0 }, hasUnfinishedYesterday: Boolean(state.yesterday), yesterdayEntry: state.yesterday }) }))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useGetTodayEntryQuery: () => ({ data: state.entry, refetch: state.refetch }), useGetDailyEntryByDateQuery: () => ({ refetch: vi.fn() }),
  useGetDailyHistoryQuery: () => ({ data: state.yesterday ? [state.yesterday] : undefined, refetch: vi.fn() }), useSaveMorningAnswerMutation: () => [vi.fn()], useSaveSessionAnswerMutation: () => [state.save], useSubmitDailyCycleMutation: () => [state.submit],
}))


describe('existing evening questionnaire', () => {
  it('restores server-completed evening and ignores a stale unfinished refetch', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    const answers = { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd', win: 'e' }
    state.entry = { id: 'entry-1', status: 'COMPLETED', content: { evening: answers } }
    state.submit.mockReset()
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); const root = createRoot(container)
    const render = () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="evening" /></MemoryRouter>)
    await act(async () => render())
    expect(container.textContent).toContain('Вечірню сесію збережено')
    state.entry = { id: 'entry-1', status: 'IN_PROGRESS', content: { evening: { energy_in: 'a' } } }
    await act(async () => render())
    expect(container.textContent).toContain('Вечірню сесію збережено')
    expect(state.submit).not.toHaveBeenCalled()
    await act(async () => root.unmount())
  })
  it('keeps the summary and all answers when the post-save refresh fails and returns stale data on reload', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    state.entry = { id: 'entry-1', content: { evening: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd' }, eveningMeta: { lastQuestionIndex: 4 } } }
    state.save.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    state.submit.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ id: 'entry-1' }) })
    state.refetch.mockReset().mockRejectedValueOnce(new Error('refresh failed'))
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); let root = createRoot(container)
    const render = () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="evening" /></MemoryRouter>)
    await act(async () => render())
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'fifth'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Завершити вечірню сесію'))!.click())
    expect(container.textContent).toContain('Підсумок дня готовий')
    expect(state.submit).toHaveBeenCalledTimes(1)
    expect(state.submit.mock.calls[0][0].answers).toEqual({ energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd', win: 'fifth' })
    state.entry = { ...state.entry, content: { ...state.entry.content, evening: { ...state.entry.content.evening } } }
    await act(async () => render())
    expect(container.textContent).toContain('Підсумок дня готовий')
    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => render())
    expect(container.querySelector('textarea')?.value).toBe('fifth')
    const storedDraft = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.includes('telegram-user:evening:'))!)!)
    expect(storedDraft.answers).toEqual({ energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd', win: 'fifth' })
    await act(async () => root.unmount())
    localStorage.clear()
    state.submit.mockReset()
  })
  it('shows a retry message and retains answers when saving fails', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    state.entry = { id: 'entry-1', content: { evening: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd' }, eveningMeta: { lastQuestionIndex: 4 } } }
    state.save.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    state.submit.mockReset().mockReturnValue({ unwrap: () => Promise.reject(new Error('save failed')) })
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="evening" /></MemoryRouter>))
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'fifth'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Завершити вечірню сесію'))!.click())
    expect(container.textContent).toContain('Не вдалося зберегти відповіді. Спробуйте ще раз.')
    expect(container.querySelector('textarea')?.value).toBe('fifth')
    await act(async () => root.unmount())
    localStorage.clear()
    state.submit.mockReset()
  })
  it('keeps analysis through refetch and finalizes only once', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    state.sessionStatus = 'authenticated'; state.paid = true; state.cycleDays = 1
    state.save.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    let finish!: () => void
    const finalization = new Promise<void>(resolve => { finish = resolve })
    state.submit.mockImplementation((payload: { finalize?: boolean }) => ({ unwrap: () => payload.finalize ? finalization.then(() => ({ id: 'entry-1', status: 'COMPLETED' })) : Promise.resolve({ id: 'entry-1' }) }))
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); const root = createRoot(container); const complete = vi.fn()
    const render = () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="evening" onComplete={complete} /></MemoryRouter>)
    await act(async () => render())
    expect(container.textContent).toContain('Яка моя головна перемога')
    const input = container.querySelector('textarea')!
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'моя перемога\nдругий рядок'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Попереднє'))!.click())
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Далі'))!.click())
    expect(container.querySelector('textarea')!.value).toBe('моя перемога\nдругий рядок')
    await act(async () => {
      const submit = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Завершити вечірню сесію'))!
      submit.click(); submit.click()
    })
    expect(state.submit.mock.calls.filter(([payload]: any[]) => !payload.finalize)).toHaveLength(1)
    expect(container.textContent).toContain('Підсумок дня готовий')
    state.entry = { ...state.entry, content: { ...state.entry.content, evening: { ...state.entry.content.evening, win: 'моя перемога\nдругий рядок' } } }
    await act(async () => render())
    expect(container.textContent).toContain('Підсумок дня готовий')
    const confirm = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('ГОТОВО'))!
    await act(async () => { confirm.click(); confirm.click() })
    expect(state.submit.mock.calls.filter(([payload]: any[]) => payload.finalize)).toHaveLength(1)
    await act(async () => { finish(); await finalization })
    expect(complete).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('Вечірню сесію збережено')
    expect(container.textContent).not.toContain('ГОТОВО')
    await act(async () => root.unmount())
  })
  it('restores the pending analysis after the saved entry is reloaded', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    state.entry = { id: 'entry-1', content: { evening: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd', win: 'e' }, eveningMeta: { lastQuestionIndex: 4 } } }
    const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<MemoryRouter><DailyCycleFlow embedded initialSession="evening" /></MemoryRouter>))
    expect(container.textContent).toContain('Підсумок дня готовий')
    await act(async () => root.unmount())
  })
})

it('shows morning tasks only when the query returns tasks for the completed entry', async () => {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  state.entry = { id: 'entry-1', content: { morningMeta: { completedAt: '2026-11-27T08:00:00Z' } } }
  tasks.splice(0, tasks.length, { id: 'other', title: 'Чужий день', generatedFromEntryId: 'entry-2', createdAt: new Date().toISOString() })
  const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
  const container = document.createElement('div'); const root = createRoot(container)
  const { Provider } = await import('react-redux')
  const { configureStore } = await import('@reduxjs/toolkit')
  const { api } = await import('@/services/api')
  const store = configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: getDefault => getDefault().concat(api.middleware) })
  const render = () => root.render(<Provider store={store}><MemoryRouter><DailyCycleFlow embedded initialSession="morning" /></MemoryRouter></Provider>)
  try {
    await act(async () => render())
    expect(container.textContent).toContain('Готуємо твої мікрозавдання…')
    expect(container.textContent).not.toContain('Твої мікрозавдання готові')
    tasks.push({ id: 'matching', title: 'Підтверджена дія', generatedFromEntryId: 'entry-1' })
    await act(async () => render())
    expect(container.textContent).toContain('Твої мікрозавдання готові')
    expect(container.textContent).toContain('Підтверджена дія')
    expect(container.textContent).not.toContain('Чужий день')
  } finally {
    tasks.length = 0
    await act(async () => root.unmount())
  }
})

it('offers recovery after a completed morning without matching tasks', async () => {
  vi.useFakeTimers()
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  state.entry = { id: 'entry-1', content: { morning: { identity: 'збережена відповідь' }, morningMeta: { completedAt: '2026-11-27T08:00:00Z' } } }
  const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
  const { Provider } = await import('react-redux')
  const { configureStore } = await import('@reduxjs/toolkit')
  const { api } = await import('@/services/api')
  const store = configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: getDefault => getDefault().concat(api.middleware) })
  const container = document.createElement('div'); const root = createRoot(container)
  try {
    await act(async () => root.render(<Provider store={store}><MemoryRouter><DailyCycleFlow embedded initialSession="morning" /></MemoryRouter></Provider>))
    expect(container.textContent).toContain('Готуємо твої мікрозавдання')
    await act(async () => { await vi.advanceTimersByTimeAsync(24000) })
    expect(container.textContent).toContain('ПОВТОРИТИ СТВОРЕННЯ ЗАВДАНЬ')
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
  }
})


it('does not apply the local day limit to a server administrator', async () => {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  state.cycleDays = 3; state.paid = false; state.role = 'ADMIN'; state.entry = { id: 'entry-1', content: {} }
  const { DailyCycleFlow } = await import('@/features/daily-cycle/pages/DailyCyclePage')
  const { Provider } = await import('react-redux')
  const { configureStore } = await import('@reduxjs/toolkit')
  const { api } = await import('@/services/api')
  const store = configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: get => get().concat(api.middleware) })
  const container = document.createElement('div'); const root = createRoot(container)
  try {
    await act(async () => root.render(<Provider store={store}><MemoryRouter><DailyCycleFlow embedded /></MemoryRouter></Provider>))
    expect(container.textContent).not.toContain('Доступно з активним тріалом або підпискою.')
    expect(container.textContent).not.toContain('Твій цикл поставлено на паузу')
    state.role = 'USER'
    await act(async () => root.render(<Provider store={store}><MemoryRouter><DailyCycleFlow embedded /></MemoryRouter></Provider>))
    expect(container.textContent).toContain('Доступно з активним тріалом або підпискою.')
  } finally {
    state.cycleDays = 1; state.paid = true; state.role = 'USER'
    await act(async () => root.unmount())
    store.dispatch(api.util.resetApiState())
  }
})
