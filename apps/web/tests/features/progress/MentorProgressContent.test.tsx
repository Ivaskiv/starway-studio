// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
})

const sessionState = { appState: 'authenticated' }
const routeState = { search: '' }
let webMapStatus = 'active'
const entryQuery = vi.fn(() => ({ data: undefined, isLoading: false, isFetching: false, isError: false }))
const latestWheel = vi.fn(() => ({ data: undefined, isLoading: false, isFetching: false, isError: false }))
const wheelById = vi.fn((..._args: unknown[]): { data: unknown; isError: boolean } => ({ data: undefined, isError: false }))
const wheelEligibility = vi.fn(() => ({ data: { eligibility: 'subscription_required' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() }))
const downloadWheelPdf = vi.fn(() => ({ unwrap: () => Promise.resolve() }))
const navigate = vi.fn()
vi.mock('react-router-dom', () => ({
  useSearchParams: () => [new URLSearchParams(routeState.search), vi.fn()], useLocation: () => routeState, useNavigate: () => navigate }))
vi.mock('@/features/progress/services/progress.api', () => ({ useGetEntryHistoryQuery: (...args: unknown[]) => entryQuery(...args) }))
const progressQueries = {
  summary: vi.fn(() => ({ data: { xp: { level: 4, nextLevelXp: 100, currentLevelXp: 25 }, rewards: { bitMind: 99 }, streak: { current: 6 } } })),
  trial: vi.fn(() => ({ data: { isPaid: true, isActive: false, currentDay: 9, hasDay4Mirror: false, hasDay7Mirror: false } })),
  dailyHistory: vi.fn(() => ({ data: [{ id: 'session-1' }, { id: 'session-2' }] })),
  wheelHistory: vi.fn(() => ({ data: [{ id: 'wheel-1' }] })),
  microTasks: vi.fn(() => ({ data: [{ status: 'PENDING', sphere: 'health' }, { status: 'COMPLETED', sphere: 'health' }] })),
}

vi.mock('@/features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1' } }),
}))

vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({
  useSessionOrchestrator: () => sessionState,
}))

vi.mock('@/features/auth/hooks/useSystemState', () => ({
  useSystemState: () => ({ accessControl: { hasSubscription: true }, subscription: { isActive: true } }),
}))

vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useGetDailyHistoryQuery: progressQueries.dailyHistory,
}))

vi.mock('@/features/gamification/services/gamification.api', () => ({
  useGetSummaryQuery: progressQueries.summary,
}))

vi.mock('@/features/microTask/api/api', () => ({
  useGetActiveMicroTasksQuery: progressQueries.microTasks,
}))

vi.mock('@/features/microTask/utils/sphereMeta', () => ({
  getMicroTaskSphereMeta: () => ({ emoji: '•', label: 'Здоровʼя' }),
}))

vi.mock('@/features/user/hooks/useUserProgress', () => ({
  useUserProgress: () => ({
    dayNumber: 9,
    coreProgress: { goalsDone: false },
    journeyMilestones: [
      { id: 'entry', status: 'done' },
      { id: 'wheel', status: 'done' },
      { id: 'web_map', status: webMapStatus },
      { id: 'absystem', status: 'locked' },
      { id: 'daily_cycle', status: 'locked' },
    ],
  }),
}))

vi.mock('@/features/trial/services/trial.api', () => ({
  useGetTrialStatusQuery: progressQueries.trial,
}))

vi.mock('@/features/wheel/services/wheel.api', () => ({
  useGetWheelHistoryQuery: progressQueries.wheelHistory,
  useGetLatestWheelAssessmentQuery: (...args: unknown[]) => latestWheel(...args),
  useGetWheelAssessmentByIdQuery: (...args: unknown[]) => wheelById(...args),
  useSaveWheelFocusMutation: () => [vi.fn(), { isLoading: false }],
  useGetWheelEligibilityQuery: (...args: unknown[]) => wheelEligibility(...args),
  useDownloadWheelPdfMutation: () => [downloadWheelPdf],
  useSendWheelPdfToTelegramMutation: () => [vi.fn()],
}))
vi.mock('@/features/vision/pages/VisionPage', () => ({ default: ({ embedded }: { embedded: boolean }) => <div>{embedded ? 'WEB MAP EXISTING VIEW' : 'WEB MAP'}</div> }))
vi.mock('@/features/auth/components/ProtectedRoute', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/features/wheel/components/WheelForm', () => ({ WheelForm: ({ onUnconfirmed, onComplete }: any) => <div>WHEEL FORM<button type="button" onClick={onUnconfirmed}>UNCERTAIN</button><button type="button" onClick={() => onComplete('saved')}>SAVED</button></div> }))
vi.mock('@/features/daily-cycle/components/PdfPreviewPanel', () => ({ PdfPreviewPanel: ({ onClose }: { onClose: () => void }) => <div>PDF PREVIEW<button onClick={onClose}>ЗАКРИТИ</button></div> }))

vi.mock('@/ui', () => ({
  GlassCard: ({ children, className }: { children: React.ReactNode, className?: string }) => <section className={className}>{children}</section>,
}))

describe('MentorProgressContent', () => {
  it('opens the existing WEB map inside Goals and returns to the timeline', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = ''
    navigate.mockClear()
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    const open = container.querySelector<HTMLButtonElement>('button[aria-label="Відкрити WEB-Карту"]')!
    expect(open).toBeTruthy()
    await act(async () => open.click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/tracker?panel=web-map')
    routeState.search = '?panel=web-map'
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    expect(container.textContent).toContain('WEB MAP EXISTING VIEW')
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('ABSYSTEM'))!.click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/tracker')
    await act(async () => root.unmount())
    routeState.search = ''
  })
  it('opens mentoring guidance for each saved sphere and restores focus on close', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    const names = ['Гроші', 'Реалізація', 'Відносини', 'Енергія', 'Свобода', 'Духовність', "Здоров'я", 'Розвиток']
    latestWheel.mockReturnValue({ data: { id: 'w1', createdAt: '2026-01-15T12:00:00Z', averageScore: 3.5, scores: ids.map((categoryId, score) => ({ categoryId, score })) }, isLoading: false, isFetching: false, isError: false } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'); document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    const prompts = new Set<string>()
    for (let i = 0; i < ids.length; i++) {
      const row = container.querySelector<HTMLButtonElement>(`[data-wheel-score="${ids[i]}"] button`)!
      expect(row).toBeTruthy()
      row.focus()
      await act(async () => row.click())
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
      expect(dialog.textContent).toContain(names[i])
      expect(dialog.textContent).toContain(`${i} / 10`)
      for (const stage of ['Стан', 'Ціль', 'Вибір', 'Рішення', 'Дія']) expect(dialog.textContent).toContain(stage)
      expect(row.tagName).toBe('BUTTON')
      expect(dialog.textContent).toContain('Запитання для роздумів')
      prompts.add(dialog.querySelector('dl')!.textContent!)
      const close = dialog.querySelector<HTMLButtonElement>('button[aria-label="Закрити"]')!
      expect(close.className).toContain('h-11 w-11')
      await act(async () => close.click())
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(document.activeElement).toBe(row)
    }
    expect(prompts.size).toBe(8)
    await act(async () => container.querySelector<HTMLButtonElement>('[data-wheel-score="finance"] button')!.click())
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => root.unmount()); container.remove()
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    routeState.search = ''
  })
  it('previews the saved Wheel once and reuses it after close', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    latestWheel.mockReturnValue({ data: { id: 'persisted-id', createdAt: '2026-01-15T12:00:00Z', averageScore: 5, scores: ids.map(categoryId => ({ categoryId, score: 5 })) }, isLoading: false, isFetching: false, isError: false } as any)
    let resolve!: (value: { url: string }) => void
    downloadWheelPdf.mockReset(); downloadWheelPdf.mockReturnValue({ unwrap: () => new Promise<{ url: string }>(done => { resolve = done }) })
    vi.stubGlobal('fetch', vi.fn(async () => ({ blob: async () => new Blob(['pdf']) })))
    const createUrl = vi.fn(() => 'blob:cached')
    const revokeUrl = vi.fn()
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }))
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    const date = container.querySelector('time')!
    expect(date.closest('div')?.textContent).toContain('СЕРЕДНІЙ БАЛ')
    expect(date.getAttribute('datetime')).toContain('2026-01-15')
    expect([...date.classList].some(token => token.startsWith('bg-'))).toBe(false)
    expect(date.parentElement?.classList.contains('border-t-transparent')).toBe(true)
    expect(date.parentElement?.querySelector('[data-date-border]')).toBeTruthy()
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'ПЕРЕГЛЯНУТИ PDF')!
    await act(async () => { button.click(); button.click() })
    expect(downloadWheelPdf).toHaveBeenCalledOnce()
    expect(downloadWheelPdf).toHaveBeenCalledWith({ wheelId: 'persisted-id', createdAt: '2026-01-15T12:00:00Z', preview: true })
    await act(async () => resolve({ url: 'blob:first' }))
    expect(container.textContent).toContain('PDF PREVIEW')
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ЗАКРИТИ')!.click())
    expect(revokeUrl).toHaveBeenCalledWith('blob:first')
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ПЕРЕГЛЯНУТИ PDF')!.click())
    expect(downloadWheelPdf).toHaveBeenCalledOnce()
    expect(createUrl).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
    vi.restoreAllMocks(); vi.unstubAllGlobals()
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    downloadWheelPdf.mockReset(); downloadWheelPdf.mockReturnValue({ unwrap: () => Promise.resolve() })
    routeState.search = ''
  })
  it.each([
    [{ status: 403 }, 'Завантаження PDF потребує доступу.'],
    [{ status: 401 }, 'Увійдіть, щоб завантажити PDF.'],
    [{ status: 'FETCH_ERROR' }, 'Не вдалося завантажити PDF.'],
    [{ status: 'CUSTOM_ERROR', error: 'INVALID_WHEEL_PDF' }, 'Не вдалося завантажити PDF.'],
  ])('shows an accurate PDF error for %o', async (error, message) => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    latestWheel.mockReturnValue({ data: { id: 'saved-id', createdAt: '2026-01-15T12:00:00Z', averageScore: 5, scores: ids.map(categoryId => ({ categoryId, score: 5 })) }, isLoading: false, isFetching: false, isError: false } as any)
    downloadWheelPdf.mockReset(); downloadWheelPdf.mockReturnValue({ unwrap: () => Promise.reject(error) })
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ПЕРЕГЛЯНУТИ PDF')!.click())
    expect(container.textContent).toContain(message)
    expect(container.textContent).not.toContain('PDF підготовлено.')
    await act(async () => root.unmount())
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    downloadWheelPdf.mockReset(); downloadWheelPdf.mockReturnValue({ unwrap: () => Promise.resolve() })
    routeState.search = ''
  })
  it('opens the existing Wheel form when first-free eligibility is confirmed despite latest 403', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 403 } } as any)
    wheelEligibility.mockReturnValue({ data: { eligibility: 'first_free_available' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === 'ПРОЙТИ КОЛЕСО')!
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
    expect(container.textContent).toContain('WHEEL FORM')
    await act(async () => root.unmount())
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    wheelEligibility.mockReset(); wheelEligibility.mockReturnValue({ data: { eligibility: 'subscription_required' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    routeState.search = ''
  })
  it.each(['persisted', 'empty', 'unavailable'] as const)('reconciles an ambiguous submission: %s', async (scenario) => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    const saved = { id: 'w1', createdAt: '2026-01-15T12:00:00Z', averageScore: 5, scores: ids.map(categoryId => ({ categoryId, score: 5 })) }
    let current: any = { data: null, isLoading: false, isFetching: false, isError: false }
    const refetch = vi.fn(async () => {
      if (scenario === 'persisted') { current = { ...current, data: saved }; return { data: saved } }
      if (scenario === 'empty') return { data: null }
      return { error: { status: 403 } }
    })
    latestWheel.mockImplementation(() => ({ ...current, refetch }))
    const recheck = vi.fn(async () => ({ data: { eligibility: 'first_free_available' } }))
    wheelEligibility.mockReturnValue({ data: { eligibility: 'first_free_available' }, isLoading: false, isFetching: false, isError: false, refetch: recheck })
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ПРОЙТИ КОЛЕСО')!.click())
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'UNCERTAIN')!.click())
    if (scenario === 'persisted') expect(container.querySelectorAll('[data-wheel-score]')).toHaveLength(8)
    if (scenario === 'empty') { expect(recheck).toHaveBeenCalledOnce(); expect(container.textContent).toContain('Можна повторити спробу') }
    if (scenario === 'unavailable') { expect(container.textContent).toContain('Не вдалося підтвердити збереження'); expect(container.textContent).toContain('ПЕРЕВІРИТИ ЩЕ РАЗ'); expect(recheck).not.toHaveBeenCalled() }
    await act(async () => root.unmount())
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    wheelEligibility.mockReset(); wheelEligibility.mockReturnValue({ data: { eligibility: 'subscription_required' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    routeState.search = ''
  })
  it('refetches the canonical Wheel after confirmed submission', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const refetch = vi.fn(async () => ({ data: null }))
    latestWheel.mockReturnValue({ data: null, isLoading: false, isFetching: false, isError: false, refetch } as any)
    wheelEligibility.mockReturnValue({ data: { eligibility: 'paid_access' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ПРОЙТИ КОЛЕСО')!.click())
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'SAVED')!.click())
    expect(refetch).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    wheelEligibility.mockReset(); wheelEligibility.mockReturnValue({ data: { eligibility: 'subscription_required' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    routeState.search = ''
  })
  it('offers to retake the saved Wheel and opens the form for a paid user', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    latestWheel.mockReturnValue({ data: { id: 'saved-id', createdAt: '2026-01-15T12:00:00Z', averageScore: 5, scores: ids.map(categoryId => ({ categoryId, score: 5 })) }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() } as any)
    wheelEligibility.mockReturnValue({ data: { eligibility: 'paid_access' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    const retake = [...container.querySelectorAll('button')].find(item => item.textContent === 'ПРОЙТИ КОЛЕСО ЩЕ РАЗ')!
    expect(retake).toBeTruthy()
    await act(async () => retake.click())
    expect(container.textContent).toContain('WHEEL FORM')
    await act(async () => root.unmount())
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    wheelEligibility.mockReset(); wheelEligibility.mockReturnValue({ data: { eligibility: 'subscription_required' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
    routeState.search = ''
  })
  it('renders the latest persisted scores in a responsive chart', async () => {
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    latestWheel.mockReturnValueOnce({ data: { id: 'w1', createdAt: '2026-01-15T12:00:00.000Z', averageScore: 3.5, scores: ids.map((categoryId, score) => ({ categoryId, score })) }, isLoading: false, isFetching: false, isError: false } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const markup = renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 9 }))
    expect(markup).toContain('15.01.2026')
    expect(markup).toContain('Гроші')
    expect(markup).toContain('Розвиток')
    expect(markup).toContain('3,5')
    expect((markup.match(/data-wheel-score=/g) ?? [])).toHaveLength(8)
    expect(markup).toMatch(/data-wheel-score="finance"[^>]*>.*?Гроші.*?aria-valuenow="0"/)
    expect(markup).toMatch(/data-wheel-score="selfDevelopment"[^>]*>.*?Розвиток.*?aria-valuenow="7"/)
    expect(markup).toContain('min-[560px]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]')
    expect(markup).toMatch(/class="order-2[^\"]*"[^>]*>.*?<svg/)
    expect(markup).toMatch(/class="order-1[^\"]*"[^>]*>.*?СЕРЕДНІЙ БАЛ/)
    expect(markup).toContain('viewBox="0 0 320 320"')
    expect(markup).toContain('max-w-full')
    expect(latestWheel).toHaveBeenLastCalledWith('user-1', { skip: false })
    routeState.search = ''
  })
  it('does not assign a focus from old notes and keeps the lowest score as a fact', async () => {
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    latestWheel.mockReturnValueOnce({ data: { id: 'w1', createdAt: '2026-01-15T12:00:00Z', averageScore: 6.9, notes: 'Фокус на сфері career. Слабка сфера mind потребує системної уваги.', scores: ids.map((categoryId, index) => ({ categoryId, score: [7, 9, 9, 7, 8, 4, 5, 6][index] })), analysis: [{ title: 'Найнижча оцінка', text: '«Духовність» (4).' }], comparison: null, focusSphere: null }, isLoading: false, isFetching: false, isError: false } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const markup = renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 9 }))
    expect(markup).toContain('6,9')
    expect(markup).not.toContain('СФЕРА ФОКУСУ')
    expect(markup).toContain('«Духовність» (4).')
    expect(markup).toContain('Порівняння з’явиться після наступного проходження')
    expect(markup).not.toContain('aria-pressed="true"')
    routeState.search = ''
  })
  it('does not take an earlier wheel for a confirmation of the new pass', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=wheel'
    const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
    const old = { id: 'old', createdAt: '2026-01-15T12:00:00Z', averageScore: 5, scores: ids.map(categoryId => ({ categoryId, score: 5 })) }
    latestWheel.mockReturnValue({ data: old, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(async () => ({ data: old })) } as any)
    wheelEligibility.mockReturnValue({ data: { eligibility: 'paid_access' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(async () => ({ data: { eligibility: 'paid_access' } })) } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    await act(async () => container.querySelector<HTMLButtonElement>('[data-wheel-retake]')!.click())
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'UNCERTAIN')!.click())
    expect(container.textContent).toContain('WHEEL FORM')
    expect(container.textContent).toContain('Можна повторити спробу')
    await act(async () => root.unmount())
    routeState.search = ''
    latestWheel.mockReset(); latestWheel.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    wheelEligibility.mockReset(); wheelEligibility.mockReturnValue({ data: { eligibility: 'subscription_required' }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() })
  })
  it.each([
    [{ data: null, isLoading: false, isFetching: false, isError: false }, 'Ти ще не заповнювала Колесо балансу'],
    [{ data: undefined, isLoading: true, isFetching: true, isError: false }, 'Завантажуємо'],
    [{ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 403 } }, 'Доступ обмежено'],
    [{ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 500 } }, 'Не вдалося завантажити'],
    [{ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 'FETCH_ERROR' } }, 'Не вдалося завантажити'],
    [{ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 'CUSTOM_ERROR', error: 'INVALID_WHEEL_ASSESSMENT' } }, 'Некоректні дані'],
    [{ data: { scores: [] }, isLoading: false, isFetching: false, isError: false }, 'Некоректні дані'],
  ])('distinguishes saved Wheel read states', async (result, message) => {
    routeState.search = '?panel=wheel'
    latestWheel.mockReturnValueOnce(result as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const markup = renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 9 }))
    expect(markup).toContain(message)
    if (result.data === null) { expect(markup).toContain('ПРОЙТИ КОЛЕСО'); expect(markup).toContain('disabled'); expect(markup).not.toContain('ЗАВАНТАЖИТИ PDF') }
    else expect(markup).not.toContain('Ти ще не заповнювала')
    expect(markup).not.toContain('data-wheel-score=')
    routeState.search = ''
  })
  it('opens the Wheel panel inside Goals and returns without changing Entry navigation', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = ''
    navigate.mockClear()
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    const wheel = container.querySelector<HTMLButtonElement>('button[aria-label="Відкрити колесо балансу"]')
    expect(wheel?.type).toBe('button')
    await act(async () => wheel!.click())
    expect(navigate).toHaveBeenCalledWith('/miniapp/tracker?panel=wheel')
    expect(navigate).not.toHaveBeenCalledWith('/dashboard/wheel')
    routeState.search = '?panel=wheel'
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    expect(container.textContent).toContain('КОЛЕСО БАЛАНСУ')
    expect(entryQuery).toHaveBeenLastCalledWith(undefined, { skip: true })
    const back = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('ABSYSTEM'))!
    await act(async () => back.click())
    expect(navigate).toHaveBeenLastCalledWith('/miniapp/tracker')
    routeState.search = ''
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Відкрити історію точки запуску"]')!.click())
    expect(navigate).toHaveBeenLastCalledWith('/miniapp/tracker?panel=entry')
    await act(async () => root.unmount())
    container.remove()
  })
  it('renders one goals header before the metrics and preserves the timeline', async () => {
    routeState.search = ''
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const markup = renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 9 }))
    expect((markup.match(/ABSYSTEM/g) ?? [])).toHaveLength(1)
    expect(markup).toContain('Прогрес програми та ключові блоки')
    expect(markup).toContain('lucide-target')
    expect(markup.indexOf('ABSYSTEM')).toBeLessThan(markup.indexOf('data-compact-metrics'))
    expect((markup.match(/data-program-milestone/g) ?? [])).toHaveLength(4)
    expect(markup).toContain('aria-label="Відкрити історію точки запуску"')
  })

  it('shows persisted history without inventing analytics or report', async () => {
    routeState.search = '?panel=entry'
    entryQuery.mockReturnValueOnce({ data: { type: 'ACTION', dominantBlock: 'action', history: { answers: [{ questionId: 'q1', answerId: 'action', question: 'Питання', answer: 'Відповідь' }], focusOpenedAt: null, focusPaymentRecordedAt: null } }, isLoading: false, isFetching: false, isError: false } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const markup = renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 9 }))
    expect(markup).toContain('Точка запуску')
    expect(markup).not.toContain('Питання')
    expect(markup).not.toContain('Відповідь</p>')
    expect(markup).toContain('Дія')
    expect(markup).toContain('Збережений звіт не підтверджено')
    expect(entryQuery).toHaveBeenLastCalledWith(undefined, { skip: false })
    routeState.search = ''
  })

  it('switches between exclusive result, answers and history panels', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    routeState.search = '?panel=entry'
    const answers = Array.from({ length: 8 }, (_, i) => ({ questionId: `q${i}`, answerId: 'a', question: `Питання ${i + 1}`, answer: `Відповідь ${i + 1}` }))
    entryQuery.mockReturnValue({ data: { type: 'STATE', dominantBlock: 'state', currentResultDescription: 'Перший абзац.\n\nПовний опис.', nextAction: 'Наявна рекомендація.', history: { status: 'completed', answers, focusOpenedAt: '2026-01-01T12:00:00Z', focusPaymentRecordedAt: null } }, isLoading: false, isFetching: false, isError: false } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
    expect(container.textContent).toContain('Тест завершено')
    expect(container.textContent).toContain('Стан')
    expect(container.textContent).not.toContain('Мій тип')
    expect(container.textContent).toContain('ТВІЙ РЕЗУЛЬТАТ 8Q')
    expect(container.textContent).toContain('Що це означає для тебе')
    expect(container.textContent).toContain('Аналіз збережених відповідей недоступний')
    expect(container.textContent).toContain('Наявна рекомендація.')
    expect(container.textContent).not.toContain('Поточний опис результату')
    expect(container.textContent).toContain('Збережений звіт не підтверджено')
    expect(container.textContent?.toLowerCase()).not.toContain('інтерпретац')
    const interpretation = container.querySelector<HTMLElement>('#entry-interpretation')!
    expect(interpretation.textContent).toBe('Перший абзац.\n\nПовний опис.')
    expect(interpretation.style.webkitLineClamp).toBe('3')
    expect(container.textContent).not.toContain('Питання 1')
    const click = async (label: string) => {
      const button = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label)!
      await act(async () => button.click())
    }
    const journey = container.querySelector<HTMLElement>('[aria-label="Шлях змін"]')!
    expect(container.querySelector('#entry-result')!.compareDocumentPosition(journey) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const stages = [...journey.querySelectorAll<HTMLButtonElement>('[aria-label="Етапи шляху змін"] button')]
    expect(stages.map(stage => stage.textContent)).toEqual(['СТАН', 'ЦІЛЬ', 'ВИБІР', 'РІШЕННЯ', 'ДІЯ'])
    expect(journey.textContent).toContain('Тест 8Q завершено')
    expect(journey.querySelector('a')?.getAttribute('href')).toBe('#entry-result')
    const descriptions = ['Усвідомити свій поточний стан', 'Визначити напрям', 'Обрати те', 'Прийняти рішення', 'Втілювати рішення']
    for (const [index, stage] of stages.entries()) {
      await act(async () => stage.click())
      expect(stage.getAttribute('aria-pressed')).toBe('true')
      expect(journey.textContent).toContain(descriptions[index])
      if (index > 0) expect(journey.textContent).toContain('Прогрес ще не підтверджено')
      if (index === 1) { await click('Відкрити цілі'); expect(navigate).toHaveBeenLastCalledWith('/miniapp/tracker?panel=web-map') }
      if (index === 4) { await click('Відкрити щоденний цикл'); expect(navigate).toHaveBeenLastCalledWith('/miniapp/daily-cycle') }
    }
    await click('ЧИТАТИ ПОВНІСТЮ')
    expect(interpretation.style.webkitLineClamp).toBe('')
    await click('ЗГОРНУТИ')
    expect(interpretation.style.webkitLineClamp).toBe('3')
    await click('Відповіді')
    expect(container.querySelectorAll('#entry-answers li')).toHaveLength(8)
    expect(container.textContent).toContain('8/8')
    expect(container.querySelectorAll('#entry-answers button[aria-expanded="false"]')).toHaveLength(8)
    expect(container.textContent).not.toContain('Відповідь 1')
    const firstQuestion = container.querySelector<HTMLButtonElement>('#entry-answers button[aria-expanded]')!
    await act(async () => firstQuestion.click())
    expect(firstQuestion.getAttribute('aria-expanded')).toBe('true')
    expect(container.textContent).toContain('Відповідь 1')
    await act(async () => firstQuestion.click())
    expect(container.textContent).not.toContain('Відповідь 1')
    await click('Показати решту')
    expect(container.querySelectorAll('#entry-answers li.hidden')).toHaveLength(0)
    expect(container.textContent).not.toContain('Оригінальна аналітика')
    expect(container.textContent).not.toContain('Відкрито інформацію про FOCUS')
    await click('Історія старту')
    expect(container.textContent).toContain('Відкрито інформацію про FOCUS')
    expect(container.textContent).not.toContain('Питання 1')
    expect(container.textContent).not.toContain('Оригінальна аналітика')
    await click('Мій результат')
    expect(container.textContent).toContain('Збережений звіт не підтверджено')
    expect(container.textContent).not.toContain('Питання 1')
    await click('ABSYSTEM')
    expect(navigate).toHaveBeenCalledWith('/miniapp/tracker')
    expect(container.querySelector('.sticky')).not.toBeNull()
    await act(async () => root.unmount())
    container.remove()
    entryQuery.mockReset()
    entryQuery.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: false })
    routeState.search = ''
  })

  it('does not treat eight answers as a completed test or invent a missing result', async () => {
    routeState.search = '?panel=entry'
    entryQuery.mockReturnValueOnce({ data: { history: { status: 'active', answers: Array.from({ length: 8 }, (_, i) => ({ questionId: `q${i}`, answerId: 'a' })), focusOpenedAt: null, focusPaymentRecordedAt: null } }, isLoading: false, isFetching: false, isError: false } as any)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const markup = renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 9 }))
    expect(markup).toContain('Стартовий процес активний')
    expect(markup).not.toContain('Поточна спроба не завершена')
    expect(markup).toContain('Збережений тип результату недоступний')
    expect(markup).toContain('Прогрес ще не підтверджено')
    expect(markup).not.toContain('Тест 8Q завершено')
    expect(markup).not.toContain('Тест завершено')
    routeState.search = ''
  })

  it('distinguishes loading, missing, failure and unauthenticated states', async () => {
    routeState.search = '?panel=entry'
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    entryQuery.mockReturnValueOnce({ data: undefined, isLoading: true, isFetching: true, isError: false })
    expect(renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 0 }))).toContain('Завантажуємо історію')
    entryQuery.mockReturnValueOnce({ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 404 } } as any)
    expect(renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 0 }))).toContain('Збережений результат тесту не знайдено')
    entryQuery.mockReturnValueOnce({ data: undefined, isLoading: false, isFetching: false, isError: true, error: { status: 500 } } as any)
    expect(renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 0 }))).toContain('Не вдалося завантажити історію')
    sessionState.appState = 'auth_restoring'
    expect(renderToStaticMarkup(createElement(MiniAppTrackerSection, { currentDay: 0 }))).toContain('Для перегляду потрібен вхід')
    expect(entryQuery).toHaveBeenLastCalledWith(undefined, { skip: true })
    sessionState.appState = 'authenticated'
    routeState.search = ''
  })
  it('waits for authentication before issuing its protected progress reads', async () => {
    sessionState.appState = 'auth_restoring'
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')

    renderToStaticMarkup(createElement(MentorProgressContent))

    expect(progressQueries.summary).toHaveBeenLastCalledWith(undefined, { skip: true })
    expect(progressQueries.trial).toHaveBeenLastCalledWith(undefined, { skip: true })
    expect(progressQueries.dailyHistory).toHaveBeenLastCalledWith(undefined, { skip: true })
    expect(progressQueries.wheelHistory).toHaveBeenLastCalledWith({ userId: 'user-1', limit: 12 }, { skip: true })
    expect(progressQueries.microTasks).toHaveBeenLastCalledWith(undefined, { skip: true })
    sessionState.appState = 'authenticated'
  })

  it('keeps own persisted history reads enabled after authentication without requiring active access', async () => {
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')

    renderToStaticMarkup(createElement(MentorProgressContent))

    expect(progressQueries.dailyHistory).toHaveBeenLastCalledWith(undefined, { skip: false })
    expect(progressQueries.wheelHistory).toHaveBeenLastCalledWith({ userId: 'user-1', limit: 12 }, { skip: false })
    expect(progressQueries.microTasks).toHaveBeenLastCalledWith(undefined, { skip: false })
  })

  it('renders the compact goals surface from real progress values without treating elapsed program time as completed activity', async () => {
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')

    const markup = renderToStaticMarkup(createElement(MentorProgressContent, { compact: true }))

    expect(markup).toContain('data-mentor-progress="compact"')
    expect(markup).toContain('Рівень')
    expect(markup).toContain('>4<')
    expect(markup).toContain('Сесії')
    expect(markup).toContain('>2<')
    expect(markup).toContain('Ритм')
    expect(markup).toContain('>6<')
    expect(markup).not.toContain('BITMIND')
    expect(markup).not.toContain('Наступний крок')
    expect(markup).not.toContain('Наступна віха')
    expect(markup).toContain('WEB-Карта')
    expect((markup.match(/data-program-milestone/g) ?? [])).toHaveLength(4)
    expect((markup.match(/data-program-stages=/g) ?? [])).toHaveLength(1)
    expect(markup).not.toContain('data-program-timeline=')
    expect(markup).not.toContain('data-active-arc=')
    expect((markup.match(/data-milestone-state="active"/g) ?? [])).toHaveLength(1)
    expect((markup.match(/data-milestone-state="completed"/g) ?? [])).toHaveLength(2)
    expect((markup.match(/data-milestone-state="future"/g) ?? [])).toHaveLength(1)
    const activeMilestone = markup.split('data-milestone-state="active"')[1].split('data-program-milestone')[0]
    expect(activeMilestone).toContain('WEB-Карта')
    expect(activeMilestone).toContain('border-[var(--border)]')
    expect(activeMilestone).toContain('lucide-chevron-right')
    expect(activeMilestone).toContain('p-3')
    expect(activeMilestone).not.toContain('shadow-sm')
    expect((activeMilestone.match(/<svg/g) ?? [])).toHaveLength(2)
    expect((markup.split('data-milestone-state="completed"')[1].split('data-program-milestone')[0].match(/<svg/g) ?? [])).toHaveLength(2)
    expect(markup).not.toContain('before:bg-[rgb(var(--accent-soft-rgb))]')
    expect(markup.split('data-milestone-state="completed"')[1].split('data-program-milestone')[0]).toContain('text-[var(--semantic-success)]')
    expect(markup).not.toContain('before:left-3')
    expect(markup).not.toContain('before:-translate-x-1/2')
    expect(markup.split('data-milestone-state="completed"')[1].split('data-program-milestone')[0]).toContain('border-[var(--border)]')
    expect(markup.split('data-milestone-state="future"')[1].split('data-program-milestone')[0]).toContain('Мій день')
    expect((markup.match(/Колесо балансу/g) ?? [])).toHaveLength(1)
    expect(['Точка запуску', 'Колесо балансу', 'WEB-Карта', 'Мій день'].map(label => markup.indexOf(label))).toEqual(
      ['Точка запуску', 'Колесо балансу', 'WEB-Карта', 'Мій день'].map(label => markup.indexOf(label)).sort((a, b) => a - b),
    )
    expect(markup).toContain('grid-cols-3')
  })

  it('uses the shared journey card geometry in compact mode', async () => {
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')
    const { dashboardDesignSystem } = await import('@/styles/design-system')
    const markup = renderToStaticMarkup(createElement(MentorProgressContent, { compact: true }))
    const doc = new DOMParser().parseFromString(markup, 'text/html')
    const cards = [...doc.querySelectorAll('[data-card-id]')]

    expect(cards).toHaveLength(4)

    const sharedClasses = dashboardDesignSystem.journey.cardWrap.split(/\s+/)
    for (const [index, card] of cards.entries()) {
      expect([...card.classList]).toEqual(expect.arrayContaining(sharedClasses))
      expect(card.classList.contains('flex-1')).toBe(false)

      const node = index % 2 === 0
        ? card.nextElementSibling
        : card.previousElementSibling

      expect(node?.getAttribute('data-node-id')).toBe(card.getAttribute('data-card-id'))
    }
  })

  it('keeps the non-compact progress structure available', async () => {
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')

    const markup = renderToStaticMarkup(createElement(MentorProgressContent))

    expect(markup).toContain('Структура прогресу')
    expect(markup).toContain('Бали')
    expect(markup).not.toContain('BITMIND')
    expect(markup).toContain('Ранок: не розпочато')
    expect(markup).toContain('Вечір: не розпочато')
    expect(markup).not.toContain('data-mentor-progress="compact"')
  })

  it('shows persisted cycle activity independently of onboarding and opens the existing cycle route', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    routeState.search = ''
    navigate.mockClear()
    webMapStatus = 'done'
    const entries = [{
      id: 'daily-1', userId: 'user-1', date: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date()) + 'T12:00:00.000Z', status: 'PARTIAL',
      content: { morning: { identity: 'Відповідь' }, morningMeta: { completedAt: '2026-11-26T08:30:00Z' } },
    }]
    const taskResponse = { data: Array.from({ length: 7 }, () => ({ status: 'PENDING', sphere: 'health' })) }
    const previousDailyHistory = progressQueries.dailyHistory.getMockImplementation()!
    const previousMicroTasks = progressQueries.microTasks.getMockImplementation()!

    progressQueries.dailyHistory.mockReturnValue({ data: entries })
    progressQueries.microTasks.mockReturnValue(taskResponse)
    const { default: MiniAppTrackerSection } = await import('@/features/social/components/MiniAppTrackerSection')
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      await act(async () => root.render(createElement(MiniAppTrackerSection, { currentDay: 9 })))
      const cycle = [...container.querySelectorAll('[data-program-milestone]')].find(
        row => row.textContent?.includes('Мій день'),
      )!
      expect(cycle.getAttribute('data-milestone-state')).toBe('active')
      expect(cycle.querySelector('[data-session-status="morning"]')?.textContent?.trim()).toBe('Збережено')
      expect(cycle.textContent).toContain('Завдання на день')
      expect(cycle.textContent).toContain('Власні та рекомендовані')
      expect(cycle.querySelectorAll('[data-day-overview]')).toHaveLength(1)
      expect(cycle.textContent).not.toContain('7 активних · 0/7')
      expect(cycle.textContent).not.toContain('Ще ні')
      const webMap = [...container.querySelectorAll('[data-program-milestone]')].find(
        row => row.textContent?.includes('WEB-Карта'),
      )!
      expect(webMap.getAttribute('data-milestone-state')).toBe('completed')
      expect(webMap.textContent).toContain('Готово')
      expect(container.textContent).not.toContain('Ціль не підтверджено')
      await act(async () => cycle.querySelector<HTMLButtonElement>('button[aria-label="Почати вечір"]')!.click())
      expect(document.querySelector('[data-cycle-session="evening"]')).not.toBeNull()
      expect(navigate).not.toHaveBeenCalled()

      const taskButton = [...document.querySelectorAll('button')]
        .find(button => button.textContent === 'ПЕРЕЙТИ ДО ЗАВДАНЬ')

      expect(taskButton).toBeDefined()
      await act(async () => taskButton!.click())

      const { ROUTES } = await import('@/config/routes')
      expect(navigate.mock.calls).toEqual([
        [`${ROUTES.TASKS}?date=2026-12-17`],
      ])
      expect(document.querySelector('[data-cycle-session]')).toBeNull()
      await act(async () => cycle.querySelector<HTMLButtonElement>('button[aria-label="Відкрити ранкову сесію"]')!.click())
      expect(document.querySelector('[data-cycle-session="morning"]')).not.toBeNull()
      expect(navigate).toHaveBeenCalledTimes(1)

      const closeMorning = document.querySelector<HTMLButtonElement>(
        '[aria-labelledby="day-session-title"] button[aria-label="Закрити"]',
      )
      expect(closeMorning).not.toBeNull()
      await act(async () => closeMorning!.click())
      expect(document.querySelector('[data-cycle-session]')).toBeNull()
      await act(async () => cycle.querySelector<HTMLButtonElement>('button[aria-label="Відкрити завдання на день"]')!.click())
      expect(navigate).toHaveBeenLastCalledWith(ROUTES.TASKS)
      const openDay = [...cycle.querySelectorAll('button')].find(button => button.textContent?.trim() === 'ВІДКРИТИ МІЙ ДЕНЬ')!
      await act(async () => openDay.click())
      expect(navigate).toHaveBeenLastCalledWith('/miniapp/daily-cycle')
    } finally {
      await act(async () => root.unmount())
      progressQueries.dailyHistory.mockImplementation(previousDailyHistory)
      progressQueries.microTasks.mockImplementation(previousMicroTasks)
      webMapStatus = 'active'
      vi.unstubAllGlobals()
    }
  })
  it('isolates today by Kyiv date and user and distinguishes persisted states', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T22:30:00Z'))
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')
    const entry = (date: string, content: object, status = 'IN_PROGRESS', userId = 'user-1') => ({ id: date + userId, userId, date: `${date}T12:00:00.000Z`, status, content })
    const morning = { morning: { identity: 'а' }, morningMeta: { completedAt: '2026-12-16T08:00:00Z' } }
    const evening = { energy_in: 'а', energy_out: 'б', program: 'в', power_source: 'г', win: 'д' }
    const render = (entries: any[], flags = {}) => {
      progressQueries.dailyHistory.mockReturnValueOnce({ data: entries, ...flags } as any)
      return renderToStaticMarkup(createElement(MentorProgressContent, { compact: true, onOpenDailyCycle: vi.fn() }))
    }
    try {
      const yesterday = entry('2026-12-15', { ...morning, evening, eveningMeta: { completedAt: '2026-12-15T20:00:00Z' } }, 'COMPLETED')
      const other = entry('2026-12-16', morning, 'COMPLETED', 'other-user')
      let html = render([yesterday, other])
      expect(html).toContain('16.12.2026')
      expect(html).toMatch(/data-session-status="morning"[^>]*>\s*Не розпочато\s*<\//)
      expect(html).toContain('Почати ранок')
      expect(html).not.toContain('Ранок і вечір збережено')
      html = render([entry('2026-12-16', { morning: { identity: 'а' } })])
      expect(html).toMatch(/data-session-status="morning"[^>]*>\s*Чернетка\s*<\//)
      html = render([entry('2026-12-16', morning)])
      expect(html).toMatch(/data-session-status="morning"[^>]*>\s*Збережено\s*<\//)
      expect(html).toMatch(/data-session-status="evening"[^>]*>\s*Не розпочато\s*<\//)
      expect(html).toContain('Почати вечір')
      html = render([entry('2026-12-16', { ...morning, evening })])
      expect(html).toMatch(/data-session-status="evening"[^>]*>\s*Збережено\s*<\//)
      expect(html).toContain('День не завершено')
      expect(html).toContain('Переглянути аналіз')
      html = render([entry('2026-12-16', { ...morning, evening }, 'COMPLETED')])
      expect(html).toContain('День завершено')
      expect(html).toContain('Переглянути день')
      expect(render([entry('2026-12-16', { ...morning, evening }, 'COMPLETED_LATE')])).toContain('День завершено')
      expect(render([yesterday], { isLoading: true })).toContain('Завантажуємо')
      expect(render([yesterday], { isError: true })).toContain('Не вдалося завантажити')
      vi.setSystemTime(new Date('2026-12-16T22:30:00Z'))
      expect(render([entry('2026-12-16', morning)])).toContain('17.12.2026')
      expect(render([entry('2026-12-16', morning)])).toMatch(/data-session-status="morning"[^>]*>\s*Не розпочато\s*<\//)
    } finally { vi.useRealTimers() }
  })

  it('updates the visible date and refreshes history at the Kyiv day boundary', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-16T21:59:30Z'))
    const refetch = vi.fn()
    progressQueries.dailyHistory.mockReturnValue({ data: [], refetch } as any)
    const { default: MentorProgressContent } = await import('@/features/progress/components/MentorProgressContent')
    const container = document.createElement('div'); const root = createRoot(container)
    try {
      await act(async () => root.render(createElement(MentorProgressContent, { compact: true })))
      expect(container.textContent).toContain('16.12.2026')
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      expect(container.textContent).toContain('17.12.2026')
      expect(refetch).toHaveBeenCalledOnce()
    } finally {
      await act(async () => root.unmount())
      progressQueries.dailyHistory.mockReset().mockReturnValue({ data: [{ id: 'session-1' }, { id: 'session-2' }] })
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

})


vi.mock('@/features/daily-cycle/pages/DailyCyclePage', () => ({
  DailyCycleFlow: ({
    initialSession,
    onOpenMicroTasks,
  }: {
    initialSession: 'morning' | 'evening'
    onOpenMicroTasks?: (dateKey?: string) => void
  }) => createElement(
    'div',
    { 'data-cycle-session': initialSession },
    createElement('button', {
      type: 'button',
      onClick: () => onOpenMicroTasks?.('2026-12-17'),
    }, 'ПЕРЕЙТИ ДО ЗАВДАНЬ'),
  ),
}))
