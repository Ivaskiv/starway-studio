// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ view: {} as any, sessionStatus: 'authenticated', mentorLocked: true, paid: true, cycleDays: 1, yesterday: null as any, entry: { id: 'entry-1', content: { morning: { identity: 'Збережена відповідь' }, morningMeta: { lastQuestionIndex: 0 } } } }))
vi.mock('@/features/progress/services/progress.api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRetestHistoryQuery: () => ({
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetEntryHistoryQuery: () => ({
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
}))

vi.mock('framer-motion', () => ({ AnimatePresence: ({ children }: any) => children, motion: { div: ({ children, initial, animate, exit, transition, ...props }: any) => <div {...props}>{children}</div> } }))
vi.mock('react-redux', () => ({ useSelector: (fn: any) => fn({ auth: { user: { id: 'telegram-user' } } }) }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => true }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({ useSessionOrchestrator: () => ({ appState: state.sessionStatus, canRunProtectedQueries: true, isSystemReady: true, systemStateData: { aiModules: [{ moduleId: 'AI_MENTOR', isLocked: state.mentorLocked, accessLevel: state.mentorLocked ? 'NONE' : 'PAID', lockReason: state.mentorLocked ? 'NO_SUBSCRIPTION' : null }], products: { owned: [], subscribed: [], templates: [] }, accessControl: { hasSubscription: true }, subscription: { isActive: state.paid } } }) }))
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
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks, refresh: vi.fn(), createManualTask: vi.fn() }) }))
vi.mock('@/features/daily-cycle/hooks/useDailyCycle', () => ({ useDailyCycle: () => ({ activeStep: { step: 'morning', resumeFrom: 0 }, hasUnfinishedYesterday: Boolean(state.yesterday), yesterdayEntry: state.yesterday }) }))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useGetTodayEntryQuery: () => ({ data: state.entry, refetch: vi.fn() }), useGetDailyEntryByDateQuery: () => ({ refetch: vi.fn() }),
  useGetDailyHistoryQuery: () => ({ data: state.yesterday ? [state.yesterday] : undefined, refetch: vi.fn() }), useSaveMorningAnswerMutation: () => [vi.fn()], useSaveSessionAnswerMutation: () => [vi.fn()], useSubmitDailyCycleMutation: () => [vi.fn()],
}))

function Path() { const location = useLocation(); return <output>{location.pathname}{location.search}</output> }
function Trace({ paths }: { paths: string[] }) { const location = useLocation(); useEffect(() => { paths.push(location.pathname + location.search) }, [location, paths]); return null }
const baseView = () => ({ locked: false, loading: false, webMap: { status: 'active', goals: [], months: [] }, isDraft: false, activeTab: 'months', goals: { goals: [] }, months: { months: [] }, header: {}, progress: { userBehavior: { riskLevel: 'low', momentumLevel: 0 } }, analysis: {}, coach: {}, setTab: vi.fn() })

afterEach(() => { vi.useRealTimers(); state.yesterday = null; delete window.Telegram; localStorage.clear() })

describe('WEB map daily cycle navigation', () => {
  it.each([true, false])('opens the existing questions when AI Coach locked = %s, resumes answers and keeps the paywall', async (mentorLocked) => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const telegram = { WebApp: { initData: 'signed-telegram-data', initDataUnsafe: { start_param: 'ai' } } }
    Object.assign(window, { Telegram: telegram })
    state.view = baseView(); state.sessionStatus = 'authenticated'; state.mentorLocked = mentorLocked; state.paid = true; state.cycleDays = 1
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const { default: MiniAppPage } = await import('@/features/social/pages/MiniAppPage')
    const container = document.createElement('div'); const root = createRoot(container)
    const render = () => root.render(<MemoryRouter initialEntries={['/miniapp/tracker?panel=web-map']}><Routes><Route path="/miniapp/tracker" element={<VisionPage embedded />} /><Route path="/miniapp/daily-cycle" element={<MiniAppPage />} /></Routes><Path /></MemoryRouter>)
    await act(async () => render())
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes('ЩОДЕННІ ДІЇ'))!.click())
    expect(container.querySelector('output')?.textContent).toBe('/miniapp/daily-cycle')
    if (!container.textContent?.includes('Хто я сьогодні?')) await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes('Ранок'))!.click())
    expect(container.textContent).toContain('Хто я сьогодні?')
    expect((container.querySelector('input, textarea') as HTMLInputElement).value).toBe('Збережена відповідь')
    state.sessionStatus = 'auth_restoring'
    await act(async () => render())
    expect(container.querySelector('output')?.textContent).toBe('/miniapp/daily-cycle')
    state.sessionStatus = 'authenticated'
    await act(async () => render())
    expect(container.querySelector('output')?.textContent).toBe('/miniapp/daily-cycle')
    expect(container.textContent).toContain('Хто я сьогодні?')
    expect((container.querySelector('input, textarea') as HTMLInputElement).value).toBe('Збережена відповідь')
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes('Вечір'))!.click())
    expect(container.textContent).toContain('Що мене сьогодні наповнило енергією?')
    expect(container.textContent).not.toContain('AI CHAT')
    expect(container.textContent).not.toContain('AI-асистент доступний з підпискою')
    expect(window.Telegram).toBe(telegram)
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes('Мікрозавдання'))!.click())
    expect(container.querySelector('output')?.textContent).toBe('/app/dashboard/ai-mentor?section=microtasks')
    await act(async () => root.unmount())
    state.paid = false; state.cycleDays = 3
    const blocked = createRoot(container)
    await act(async () => blocked.render(<MemoryRouter initialEntries={['/miniapp/daily-cycle']}><MiniAppPage /></MemoryRouter>))
    expect(container.textContent).not.toContain('Хто я сьогодні?')
    await act(async () => blocked.unmount())
  })
  it('keeps the existing website route', async () => {
    state.view = baseView()
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<MemoryRouter initialEntries={['/miniapp/tracker']}><VisionPage embedded /><Path /></MemoryRouter>))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes('ЩОДЕННІ ДІЇ'))!.click())
    expect(container.querySelector('output')?.textContent).toBe('/app/dashboard/cycle?section=cycle')
    await act(async () => root.unmount())
  })
  it('returns to the selected WEB map month and reopens the saved daily answer', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    Object.assign(window, { Telegram: { WebApp: { initData: 'signed-telegram-data' } } })
    state.sessionStatus = 'authenticated'; state.paid = true; state.cycleDays = 1
    state.view = baseView()
    state.view.months = { months: [], selectedMonth: { month: 5, year: 2026 }, selectMonth: vi.fn() }
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const { default: MiniAppPage } = await import('@/features/social/pages/MiniAppPage')
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<MemoryRouter initialEntries={['/miniapp/tracker?panel=web-map']}><Routes><Route path="/miniapp/tracker" element={<VisionPage embedded />} /><Route path="/miniapp/daily-cycle" element={<MiniAppPage />} /></Routes><Path /></MemoryRouter>))
    const click = async (label: string) => act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes(label))!.click())
    await click('ЩОДЕННІ ДІЇ')
    expect(container.textContent).toContain('Хто я сьогодні?')
    const answer = container.querySelector('input, textarea') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(answer, 'Нова незавершена відповідь')
      answer.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(answer.value).toBe('Нова незавершена відповідь')
    const draftKey = Object.keys(localStorage).find(key => key.startsWith('starway_daily_cycle_draft:telegram-user:morning:'))!
    expect(JSON.parse(localStorage.getItem(draftKey)!).answers.identity).toBe('Нова незавершена відповідь')
    await click('НАЗАД')
    expect(container.querySelector('output')?.textContent).toBe('/miniapp/tracker?panel=web-map')
    expect(state.view.setTab).toHaveBeenCalledWith('months')
    expect(state.view.months.selectMonth).toHaveBeenCalledWith(5, 2026)
    await click('ЩОДЕННІ ДІЇ')
    expect(container.querySelector('output')?.textContent).toBe('/miniapp/daily-cycle')
    expect((container.querySelector('input, textarea') as HTMLInputElement).value).toBe('Нова незавершена відповідь')
    expect(container.textContent).not.toContain('AI CHAT')
    await act(async () => root.unmount())
  })
  it.each(['/miniapp/daily-cycle', '/miniapp/profile?panel=subscription'])('returns to a safe parent from direct link %s', async (url) => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    Object.assign(window, { Telegram: { WebApp: { initData: 'signed-telegram-data' } } })
    state.sessionStatus = 'authenticated'; state.paid = true; state.cycleDays = 1
    const { default: MiniAppPage } = await import('@/features/social/pages/MiniAppPage')
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<MemoryRouter initialEntries={[url]}><MiniAppPage /><Path /></MemoryRouter>))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent?.includes('НАЗАД'))!.click())
    expect(container.querySelector('output')?.textContent).toBe(url.includes('daily-cycle') ? '/miniapp/tracker?panel=web-map' : '/miniapp/profile')
    await act(async () => root.unmount())
  })
  it('identifies the automatic task navigation when recovery morning was completed', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-22T10:00:00'))
    Object.assign(window, { Telegram: { WebApp: { initData: 'signed-telegram-data' } } })
    state.sessionStatus = 'authenticated'; state.paid = true; state.cycleDays = 1
    state.yesterday = { id: 'yesterday', date: '2026-11-21T12:00:00', content: { morning: { identity: 'saved' }, morningMeta: { completedAt: '2026-11-21T10:00:00Z' } } }
    const { default: MiniAppPage } = await import('@/features/social/pages/MiniAppPage')
    const container = document.createElement('div'); const root = createRoot(container); const paths: string[] = []
    await act(async () => root.render(<MemoryRouter initialEntries={['/miniapp/daily-cycle']}><MiniAppPage /><Trace paths={paths} /></MemoryRouter>))
    expect(paths).toContain('/app/dashboard/ai-mentor?section=microtasks&date=2026-11-21')
    await act(async () => root.unmount())
  })
})
