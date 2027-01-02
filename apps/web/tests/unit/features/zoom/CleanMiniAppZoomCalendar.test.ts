// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ZoomMySessionsResponse, ZoomWeekOverview } from '@/features/zoom/types/zoom.types'
import type { ZoomCalendarSession } from '@/features/zoom/zoom.types'

let clientRoot: Root | null = null
let clientContainer: HTMLDivElement | null = null
let calendarFixture: ZoomCalendarSession[] = []

const mockDispatch = vi.fn()
const mockAuthState = {
  auth: {
    user: { id: 'user-zoom', role: 'USER' },
    role: 'USER',
    status: 'authenticated' as 'authenticated' | 'loading' | 'unauthenticated',
  },
}
const mockSessionOrchestrator = {
  authRestoreStatus: 'ready' as const,
  canRunProtectedQueries: true,
}
const mockSystemState: {
  zoomAccess: {
    state: 'FOCUS_ACTIVE' | 'NO_ACCESS'
    isActive: boolean
    hasFocus: boolean
  }
  isLoading: boolean
  isError: boolean
} = {
  zoomAccess: {
    state: 'FOCUS_ACTIVE',
    isActive: true,
    hasFocus: true,
  },
  isLoading: false,
  isError: false,
}
const mockRegisterAttendee = vi.fn((input: { sessionId: string }) => ({
  unwrap: async () => ({
    id: `attendee-${input.sessionId}`,
    sessionId: input.sessionId,
    userId: 'user-zoom',
    attended: false,
    createdAt: '2026-08-05T09:00:00.000Z',
  }),
}))
const mockSubmitBookingQuestion = vi.fn(() => ({
  unwrap: async () => ({ ok: true, id: 'booking-question', createdAt: '2026-08-05T09:00:00.000Z' }),
}))
const mockTelegramMiniAppAuth = vi.fn(() => Promise.resolve({}))
let mockUpcomingSessionData: Record<string, unknown> | null = null
const mockCurrentWeekSessions: ZoomWeekOverview['sessions'] = [
  {
    id: 'zoom-booking-session',
    expertId: null,
    scheduledAt: '2026-08-17T16:00:00.000Z',
    topic: 'Фокус-сесія',
    status: 'SCHEDULED',
    requests: [],
    postSessionReport: null,
    createdAt: '2026-08-08T08:00:00.000Z',
    updatedAt: '2026-08-08T08:00:00.000Z',
    type: 'group_practice',
    attendeesCount: 9,
    questionPreviews: [
      'Як не зриватись на вихідних',
      'Планування тижня з дітьми',
      'Повернення після відпустки',
      'Як відновити режим після паузи',
      'Як не перевантажити план',
      'Що робити, коли немає сил',
      'Як тримати один пріоритет',
      'Як повернути ранковий ритм',
      'Як завершувати почате',
    ],
    questionsCount: 9,
    remainingQuestionsCount: 6,
    isMyBooking: false,
    audioFileId: null,
    hasAudio: false,
    zoomLink: '',
  },
]
let mockMySessionsResponse: ZoomMySessionsResponse = {
  sessions: [],
  previousSessionRecap: {
    id: 'recap-zoom',
    title: 'Розбирали, чому важко тримати фокус увечері',
    startsAt: '2026-07-28T16:00:00.000Z',
    endsAt: null,
    summary: 'Основний інсайт: втома тіла плутається з втомою мотивації. Домовились на цьому тижні відстежувати це окремо.',
    recordingUrl: null,
    materialsUrl: null,
    attendanceStatus: 'ATTENDED',
    attendanceCount: 14,
    nextStep: 'Відстежити енергію ввечері',
  },
  latestWeeklyReport: {
    id: 'report-zoom',
    weekStart: '2026-07-27T00:00:00.000Z',
    weekEnd: '2026-08-03T23:59:59.000Z',
    generatedAt: '2026-08-04T06:30:00.000Z',
    summary: 'Цей weekly report не має перекривати booking entry.',
    progress: 'Виконано 3/5 задач',
    achievement: null,
    blocker: null,
    nextStep: 'Записатися на наступну практику.',
    detailsAvailable: true,
  },
}

vi.mock('@/features/subscription/components/TestPaymentButton', () => ({ TestPaymentButton: () => null }))
vi.mock('@/features/guide/GuideTour', () => ({ default: () => null }))
vi.mock('@/features/guide/assistant/GuideAssistant', () => ({ default: () => null }))
vi.mock('@/app/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: typeof mockAuthState) => unknown) => selector(mockAuthState),
}))

vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({
  useSessionOrchestrator: () => mockSessionOrchestrator,
}))

vi.mock('@/features/auth/hooks/useSystemState', () => ({
  useSystemState: () => ({ ...mockSystemState, state: { products: { owned: [], subscribed: [] } }, getModuleAccess: () => ({ isLocked: true }) }),
}))

vi.mock('@/features/gamification/services/gamification.api', () => ({
  useGetPathQuery: () => ({ data: undefined }),
}))

vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useGetDailyHistoryQuery: () => ({ data: undefined }),
}))

vi.mock('@/features/notifications/services/notifications.api', () => ({
  useGetNotificationsQuery: () => ({ data: [], isLoading: false, isError: false }),
  useMarkNotificationReadMutation: () => [vi.fn()],
}))

vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks: [] }) }))

vi.mock('@/layout/DashboardSideRails', () => ({
  default: () => createElement('aside', undefined, 'SIDE_RAILS'),
}))

vi.mock('@/features/auth/services/auth.api', () => ({
  useTelegramMiniAppAuthMutation: () => [
    mockTelegramMiniAppAuth,
  ],
}))

vi.mock('@/features/auth/services/auth.slice', () => ({
  selectAuthStatus: (state: typeof mockAuthState) => state.auth.status,
  selectCurrentUser: (state: typeof mockAuthState) => state.auth.user,
  selectUserRole: (state: typeof mockAuthState) => state.auth.role,
  setLoading: vi.fn(() => ({ type: 'auth/setLoading' })),
}))

vi.mock('@/features/auth/services/accessApi', () => ({
  useGetFocusSimulationQuery: () => ({ data: undefined }),
  useActivateFocusSimulationMutation: () => [vi.fn(), { isLoading: false, isError: false }],
  accessApi: {
    util: {
      upsertQueryData: vi.fn(() => ({ type: 'access/upsert' })),
    },
    endpoints: {
      getMySystemState: {
        initiate: vi.fn(() => ({ type: 'access/initiate' })),
      },
    },
  },
}))

vi.mock('@/features/subscription/services/billing.api', () => ({
  useCreateProductPaymentMutation: () => [
    vi.fn(() => ({ unwrap: async () => ({ status: 'already_active' }) })),
    { isLoading: false },
  ],
  useReportFocusPaymentIssueMutation: () => [
    vi.fn(() => ({ unwrap: async () => ({}) })),
    { isLoading: false },
  ],
}))

vi.mock('@/features/subscription/utils/openExternalPaymentUrl', () => ({
  openExternalPaymentUrl: vi.fn(),
}))

vi.mock('@/features/zoom/services/zoom.api', () => ({
  useGetWeekOverviewQuery: () => ({
    data: {
      week: {
        from: '2026-08-17T00:00:00.000Z',
        to: '2026-08-23T23:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: mockCurrentWeekSessions,
      audios: [],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetPublicWeekOverviewQuery: () => ({
    data: {
      week: {
        from: '2026-08-17T00:00:00.000Z',
        to: '2026-08-23T23:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: mockCurrentWeekSessions,
      audios: [],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetMySessionsQuery: () => ({
    data: mockMySessionsResponse,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetUpcomingSessionQuery: () => ({
    data: mockUpcomingSessionData,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetPublicUpcomingSessionQuery: () => ({
    data: mockCurrentWeekSessions[0] ?? null,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useRegisterAttendeeMutation: () => [
    mockRegisterAttendee,
    { isLoading: false },
  ],
  useSubmitBookingQuestionMutation: () => [
    mockSubmitBookingQuestion,
    { isLoading: false },
  ],
  useGetAttendeesQuery: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useSaveSelfReportedAttendanceMutation: () => [vi.fn(), { isLoading: false }],
}))

vi.mock('@/features/zoom/zoom.utils', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/features/zoom/zoom.utils')>(),
  getSessionDateLabel: vi.fn((scheduledAt: string) => scheduledAt),
  getSessionMeta: vi.fn(() => 'Meta'),
  getNormalizedSessionType: vi.fn((session: { type?: string | null }) =>
    String(session.type ?? '').toLowerCase(),
  ),
}))

vi.mock('@/features/zoom/zoom.api', () => ({
  useGetCalendarSessionsQuery: () => ({ data: calendarFixture, isLoading: false, isError: false, isSuccess: true, refetch: vi.fn() }),
  useGetLeaderboardQuery: () => ({ data: [] }),
  useAcceptBattleMutation: () => [vi.fn()],
  useDeclineBattleMutation: () => [vi.fn()],
  useLogBattleProgressMutation: () => [vi.fn()],
  useGetPendingSwapsQuery: () => ({ data: [] }),
  useAcceptSwapMutation: () => [vi.fn()],
  useDeclineSwapMutation: () => [vi.fn()],
  useCreateUserIndividualRequestMutation: () => [vi.fn(), { isLoading: false }],
  useGetIndividualAvailabilityQuery: () => ({ data: [], isFetching: false, isError: false, refetch: vi.fn() }),
  useGetIndividualAvailabilitySummaryQuery: () => ({ data: [] }),
  useCancelZoomCommerceRequestMutation: () => [vi.fn(), { isLoading: false }],
  useBookSlotMutation: () => [vi.fn(), { isLoading: false }],
  useUnbookSlotMutation: () => [vi.fn(), { isLoading: false }],
  useBookPrivateSlotMutation: () => [vi.fn(), { isLoading: false }],
  useCancelPrivateBookingMutation: () => [vi.fn(), { isLoading: false }],
  useCreateSwapRequestMutation: () => [vi.fn(), { isLoading: false }],
  useCompleteZoomSessionMutation: () => [vi.fn(), { isLoading: false }],
  useLazyGetZoomCompletionDraftQuery: () => [vi.fn(), { isFetching: false }],
  useInitiateBattleMutation: () => [vi.fn(), { isLoading: false }],
  useGetEligibleOpponentsQuery: () => ({ data: [] }),
  useGetAvailablePrivateSlotsQuery: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useCreateZoomSessionMutation: () => [vi.fn(), { isLoading: false }],
  useUpdateZoomSessionMutation: () => [vi.fn(), { isLoading: false }],
  useCancelZoomSessionMutation: () => [vi.fn(), { isLoading: false }],
  useSaveSelfReportedAttendanceMutation: () => [vi.fn(), { isLoading: false }],
}))

vi.mock('@/features/admin/services/ownership.api', () => ({
  useGetUsersQuery: () => ({ data: [], isLoading: false, isError: false }),
}))

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      util: {
        ...actual.api.util,
        invalidateTags: vi.fn(() => ({ type: 'api/invalidate' })),
      },
    },
  }
})

afterEach(() => {
  if (clientRoot) act(() => clientRoot?.unmount())
  clientRoot = null
  clientContainer?.remove()
  clientContainer = null
  calendarFixture = []
  vi.useRealTimers()
  mockSystemState.zoomAccess = { state: 'FOCUS_ACTIVE', isActive: true, hasFocus: true }
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  mockAuthState.auth.status = 'authenticated'
  mockAuthState.auth.user = { id: 'user-zoom', role: 'USER' }
  mockSessionOrchestrator.authRestoreStatus = 'ready'
  mockSessionOrchestrator.canRunProtectedQueries = true
  if (typeof window !== 'undefined') {
    delete (window as typeof window & { Telegram?: unknown }).Telegram
  }
  if (typeof document !== 'undefined') {
    document.body.innerHTML = ''
  }
})

let resolveZoomAccessState: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveZoomAccessState
let hasConfirmedFocusAccess: typeof import('@/features/zoom/utils/zoomCalendar.utils').hasConfirmedFocusAccess
let readDirectZoomBookingParams: typeof import('@/features/zoom/utils/zoomCalendar.utils').readDirectZoomBookingParams
let isDirectZoomBookingRequest: typeof import('@/features/zoom/utils/zoomCalendar.utils').isDirectZoomBookingRequest
let shouldPrimeDirectBooking: typeof import('@/features/zoom/utils/zoomCalendar.utils').shouldPrimeDirectBooking
let pickNextZoomSession: typeof import('@/features/zoom/utils/zoomCalendar.utils').pickNextZoomSession
let resolveZoomHubPrimaryAction: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveZoomHubPrimaryAction
let resolveZoomHubPrimaryActionClassName: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveZoomHubPrimaryActionClassName
let getKyivWeekRange: typeof import('@/features/zoom/utils/zoomDateTime.utils').getKyivWeekRange
let resolveNearestZoomSession: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveNearestZoomSession
let resolveNearestSessionDateLabel: typeof import('@/features/zoom/utils/zoomCalendarRoute.utils').resolveNearestSessionDateLabel
let shouldRenderPaymentGate: typeof import('@/features/zoom/utils/zoomCalendar.utils').shouldRenderPaymentGate
let getVisibleWeekSessions: typeof import('@/features/zoom/utils/zoomCalendar.utils').getVisibleWeekSessions
let resolveZoomHubEmptyState: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveZoomHubEmptyState
let resolveZoomSessionTitle: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveZoomSessionTitle
let MINIAPP_ACCENT_BUTTON_CLASSNAME: typeof import('@/features/zoom/utils/zoomCalendarRoute.utils').MINIAPP_ACCENT_BUTTON_CLASSNAME
let resolveUpcomingZoomSessions: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveUpcomingZoomSessions
let resolveNextZoomBoundaryAt: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveNextZoomBoundaryAt
let resolvePreviousZoomRecapTitle: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolvePreviousZoomRecapTitle
let resolvePreviousZoomRecapDateLabel: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolvePreviousZoomRecapDateLabel
let resolvePreviousZoomRecapPreview: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolvePreviousZoomRecapPreview
let resolveZoomCalendarEntryMode: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveZoomCalendarEntryMode
let resolveNextSessionQuestionSummary: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveNextSessionQuestionSummary
let performBookingScreenRegistration: typeof import('@/features/zoom/utils/zoomCalendarRoute.utils').performBookingScreenRegistration
let resolveTelegramMiniAppAuthInitData: typeof import('@/features/zoom/utils/zoomCalendar.utils').resolveTelegramMiniAppAuthInitData

const LEGACY_PREPARE_LABELS = [
  ['П', 'і', 'д', 'г', 'о', 'т', 'у', 'в', 'а', 'т', 'и', 'с', 'я'].join(''),
  ['П', 'і', 'д', 'г', 'о', 'т', 'у', 'в', 'а', 'т', 'и', 'с', 'ь'].join(''),
]

function calendarSession(overrides: Partial<ZoomCalendarSession> = {}): ZoomCalendarSession {
  return {
    id: 'group-next', scheduledAt: '2030-09-23T14:00:00.000Z', topic: 'Майбутня практика',
    status: 'SCHEDULED', type: 'group_practice', isMyBooking: true,
    attendeesCount: 1, remainingSlots: 49, zoomLink: '', canEdit: false,
    ...overrides,
  }
}

async function mountCalendar(entry = '/miniapp/zoom-calendar?intent=booking') {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2030-09-23T12:00:00.000Z'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const { default: RouteComponent } = await import('@/features/zoom/routes/MiniAppCalendarRoute')
  clientContainer = document.createElement('div')
  document.body.appendChild(clientContainer)
  clientRoot = createRoot(clientContainer)
  await act(async () => {
    clientRoot?.render(createElement(MemoryRouter, { initialEntries: [entry] }, createElement(RouteComponent)))
  })
  return clientContainer
}

async function clickButton(container: HTMLElement, label: string) {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)
  expect(button, `button ${label}`).toBeDefined()
  await act(async () => { button!.click() })
}

// The USER calendar is the single list of sessions: open details from the calendar card itself.
async function openHistoryRow(container: HTMLElement, topic: string) {
  // Only today is expanded by default: expand collapsed days first.
  for (const toggle of container.querySelectorAll<HTMLButtonElement>('[data-zoom-week-day] button[aria-expanded="false"]')) {
    await act(async () => { toggle.click() })
  }
  const row = [...container.querySelectorAll<HTMLElement>('[data-zoom-week-day] button, [data-zoom-week-day] [role="button"]')]
    .find((item) => item.textContent?.includes(topic))
  expect(row, `calendar card ${topic}`).toBeDefined()
  await act(async () => { row!.click() })
  expect(container.querySelector('[aria-label="Закрити деталі сесії"]')).not.toBeNull()
}

beforeAll(async () => {
  vi.stubGlobal('localStorage', {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  })

  ;({
    resolveZoomAccessState,
    hasConfirmedFocusAccess,
    readDirectZoomBookingParams,
    isDirectZoomBookingRequest,
    shouldPrimeDirectBooking,
    pickNextZoomSession,
    resolveZoomHubPrimaryAction,
    resolveZoomHubPrimaryActionClassName,
    resolveNearestZoomSession,
    shouldRenderPaymentGate,
    getVisibleWeekSessions,
    resolveZoomHubEmptyState,
    resolveZoomSessionTitle,
    resolveUpcomingZoomSessions,
    resolveNextZoomBoundaryAt,
    resolvePreviousZoomRecapTitle,
    resolvePreviousZoomRecapDateLabel,
    resolvePreviousZoomRecapPreview,
    resolveZoomCalendarEntryMode,
    resolveNextSessionQuestionSummary,
    resolveTelegramMiniAppAuthInitData,
  } = await import('@/features/zoom/utils/zoomCalendar.utils'))
  ;({ getKyivWeekRange } = await import('@/features/zoom/utils/zoomDateTime.utils'))
  ;({ resolveNearestSessionDateLabel, MINIAPP_ACCENT_BUTTON_CLASSNAME, performBookingScreenRegistration } = await import('@/features/zoom/utils/zoomCalendarRoute.utils'))
})

describe('resolveZoomAccessState', () => {
  it('keeps access in loading state until protected auth is ready', () => {
    expect(
      resolveZoomAccessState({
        authRestoreStatus: 'restoring',
        canRunProtectedQueries: false,
        isAccessLoading: false,
        zoomAccess: {
          state: 'NO_ACCESS',
          isActive: false,
          hasFocus: false,
        },
      }),
    ).toBe('loading')
  })

  it('returns active only for confirmed active focus access', () => {
    expect(
      resolveZoomAccessState({
        authRestoreStatus: 'ready',
        canRunProtectedQueries: true,
        isAccessLoading: false,
        zoomAccess: {
          state: 'FOCUS_ACTIVE',
          isActive: true,
          hasFocus: true,
        },
      }),
    ).toBe('active')
  })

  it('returns inactive after auth is ready and focus access is absent', () => {
    expect(
      resolveZoomAccessState({
        authRestoreStatus: 'ready',
        canRunProtectedQueries: true,
        isAccessLoading: false,
        zoomAccess: {
          state: 'NO_ACCESS',
          isActive: false,
          hasFocus: false,
        },
      }),
    ).toBe('inactive')
  })

  it('treats PREMIUM zoom access as active for the single-session trial flow', () => {
    expect(
      resolveZoomAccessState({
        authRestoreStatus: 'ready',
        canRunProtectedQueries: true,
        isAccessLoading: false,
        zoomAccess: {
          state: 'PREMIUM',
          isActive: false,
          hasFocus: false,
        },
      }),
    ).toBe('active')
  })

  it('treats FREE_WEEK1 access as active for the first-week free Zoom hub', () => {
    expect(
      resolveZoomAccessState({
        authRestoreStatus: 'ready',
        canRunProtectedQueries: true,
        isAccessLoading: false,
        zoomAccess: {
          state: 'FREE_WEEK1',
          isActive: true,
          hasFocus: false,
        },
      }),
    ).toBe('active')
  })

  it('recognizes refreshed FOCUS_ACTIVE response for canonical cache sync', () => {
    expect(
      hasConfirmedFocusAccess({
        zoomAccess: {
          state: 'FOCUS_ACTIVE',
          isActive: true,
          hasFocus: true,
        },
      }),
    ).toBe(true)
  })

  it('recognizes refreshed PREMIUM access for the trial Zoom session', () => {
    expect(
      hasConfirmedFocusAccess({
        zoomAccess: {
          state: 'PREMIUM',
          isActive: false,
          hasFocus: false,
        },
      }),
    ).toBe(true)
  })

  it('recognizes refreshed FREE_WEEK1 access for the first-week funnel', () => {
    expect(
      hasConfirmedFocusAccess({
        zoomAccess: {
          state: 'FREE_WEEK1',
          isActive: true,
          hasFocus: false,
        },
      }),
    ).toBe(true)
  })

  it('does not map FREE_WEEK1 to the payment gate', () => {
    const accessState = resolveZoomAccessState({
      authRestoreStatus: 'ready',
      canRunProtectedQueries: true,
      isAccessLoading: false,
      zoomAccess: {
        state: 'FREE_WEEK1',
        isActive: true,
        hasFocus: false,
      },
    })

    expect(shouldRenderPaymentGate(accessState)).toBe(false)
  })
})

describe('direct zoom booking params', () => {
  it('reads sessionId and action from a direct booking url', () => {
    expect(readDirectZoomBookingParams('?sessionId=zoom-42&action=book')).toEqual({
      action: 'book',
      sessionId: 'zoom-42',
    })
  })

  it('recognizes only explicit direct booking requests', () => {
    expect(isDirectZoomBookingRequest({
      action: 'book',
      sessionId: 'zoom-42',
    })).toBe(true)

    expect(isDirectZoomBookingRequest({
      action: 'book',
      sessionId: null,
    })).toBe(false)
  })

  it('primes direct booking only for an unresolved direct session', () => {
    expect(
      shouldPrimeDirectBooking({
        isDirectBooking: true,
        isAlreadyBooked: false,
        primedDirectSessionId: null,
        questionSubmittedSessionId: null,
        sessionId: 'zoom-42',
      }),
    ).toBe(true)

    expect(
      shouldPrimeDirectBooking({
        isDirectBooking: true,
        isAlreadyBooked: true,
        primedDirectSessionId: null,
        questionSubmittedSessionId: null,
        sessionId: 'zoom-42',
      }),
    ).toBe(false)

    expect(
      shouldPrimeDirectBooking({
        isDirectBooking: true,
        isAlreadyBooked: false,
        primedDirectSessionId: 'zoom-42',
        questionSubmittedSessionId: null,
        sessionId: 'zoom-42',
      }),
    ).toBe(false)

    expect(
      shouldPrimeDirectBooking({
        isDirectBooking: true,
        isAlreadyBooked: false,
        primedDirectSessionId: null,
        questionSubmittedSessionId: null,
        sessionId: 'zoom-42',
      }),
    ).toBe(true)
  })
})

describe('zoom hub next session', () => {
  it('uses semantic on-accent text for dark accent CTA buttons', () => {
    expect(MINIAPP_ACCENT_BUTTON_CLASSNAME).toContain('text-[var(--on-accent)]')
    expect(MINIAPP_ACCENT_BUTTON_CLASSNAME).not.toContain('text-[var(--bg-primary)]')
  })

  it('keeps header count and featured card on the same filtered upcoming result', () => {
    const resolved = resolveUpcomingZoomSessions({
      currentWeekSessions: [
        {
          id: 'ended',
          expertId: null,
          scheduledAt: '2026-08-03T15:00:00.000Z',
          topic: 'Ended session',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
          durationMinutes: 60,
        } as ZoomWeekOverview['sessions'][number] & { durationMinutes: number },
      ],
      upcomingSession: {
        id: 'next-monday',
        expertId: null,
        scheduledAt: '2026-08-10T15:00:00.000Z',
        topic: 'Next Monday',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
      },
      mySessions: [],
      now: new Date('2026-08-04T09:00:00.000Z'),
    })

    expect(resolved.visibleSessionCount).toBe(1)
    expect(resolved.nextSession?.id).toBe('next-monday')
  })

  it('formats the previous practice title from persisted topic or falls back to the date', () => {
    expect(
      resolvePreviousZoomRecapTitle({
        id: 'recap-1',
        title: 'Повернення до ритму',
        startsAt: '2026-08-03T15:00:00.000Z',
        endsAt: null,
        summary: null,
        recordingUrl: null,
        materialsUrl: null,
        attendanceStatus: 'ATTENDED',
        attendanceCount: 7,
        nextStep: 'Зафіксувати один конкретний крок.',
      }),
    ).toBe('Повернення до ритму')

    expect(
      resolvePreviousZoomRecapTitle({
        id: 'recap-2',
        title: '   ',
        startsAt: '2026-08-03T15:00:00.000Z',
        endsAt: null,
        summary: null,
        recordingUrl: null,
        materialsUrl: null,
        attendanceStatus: 'BOOKED',
        attendanceCount: 0,
        nextStep: null,
      }),
    ).toBe('Zoom-розбір за 3 серпня')
  })

  it('shows only confirmed recap content and uses the pending materials fallback', () => {
    expect(resolvePreviousZoomRecapDateLabel('2026-08-03T15:00:00.000Z')).toBe('3 серпня · 18:00')

    expect(
      resolvePreviousZoomRecapPreview({
        id: 'recap-1',
        title: 'Повернення до ритму',
        startsAt: '2026-08-03T15:00:00.000Z',
        endsAt: null,
        summary: 'Один короткий підсумок.',
        recordingUrl: null,
        materialsUrl: null,
        attendanceStatus: 'ATTENDED',
        attendanceCount: 7,
        nextStep: 'Зафіксувати один конкретний крок.',
      }),
    ).toBe('Один короткий підсумок.')

    expect(
      resolvePreviousZoomRecapPreview({
        id: 'recap-2',
        title: 'Повернення до ритму',
        startsAt: '2026-08-03T15:00:00.000Z',
        endsAt: null,
        summary: null,
        recordingUrl: null,
        materialsUrl: null,
        attendanceStatus: 'ATTENDED',
        attendanceCount: 0,
        nextStep: null,
      }),
    ).toBe('Матеріали цього розбору ще готуються.')
  })

  it('reads booking entry mode only from the route search params', () => {
    expect(resolveZoomCalendarEntryMode('?intent=booking')).toBe('booking')
    expect(resolveZoomCalendarEntryMode('?intent=home')).toBe('default')
    expect(resolveZoomCalendarEntryMode('')).toBe('default')
  })

  it('renders real booking DTO in My sessions and calendar', async () => {
    calendarFixture = [calendarSession()]
    const dom = await mountCalendar()
    expect(dom.textContent).not.toContain('Мої сесії')
    expect(dom.querySelector('[data-user-my-session-row]')).toBeNull()
    expect(dom.querySelector('[data-zoom-week-day]')?.textContent).toContain('Майбутня практика')
    expect(dom.textContent).toContain('час за Києвом')
  })

  it('reuses existing verified initData bootstrap only for unauthenticated direct miniapp entry', () => {
    expect(resolveTelegramMiniAppAuthInitData('unauthenticated', ' signed-init-data ')).toBe('signed-init-data')
    expect(resolveTelegramMiniAppAuthInitData('loading', 'signed-init-data')).toBeNull()
    expect(resolveTelegramMiniAppAuthInitData('authenticated', 'signed-init-data')).toBeNull()
    expect(resolveTelegramMiniAppAuthInitData('unauthenticated', '   ')).toBeNull()
  })

  it('shows an honest empty state for empty development data', async () => {
    vi.stubEnv('DEV', true)
    calendarFixture = []
    const dom = await mountCalendar()
    expect(dom.querySelectorAll('[data-user-my-session-row]')).toHaveLength(0)
    expect(dom.textContent).not.toContain('Майбутня практика')
    expect(mockRegisterAttendee).not.toHaveBeenCalled()
  })

  it('keeps future and past bookings in their history tabs and opens their own details', async () => {
    calendarFixture = [
      calendarSession(),
      calendarSession({ id: 'group-past', scheduledAt: '2030-09-16T14:00:00.000Z', topic: 'Минула практика', status: 'COMPLETED' }),
    ]
    const dom = await mountCalendar()
    await openHistoryRow(dom, 'Майбутня практика')
    expect(dom.querySelector('[aria-label="Закрити деталі сесії"]')?.parentElement?.textContent).toContain('Майбутня практика')
    expect(dom.querySelector('[aria-label="Закрити деталі сесії"]')?.parentElement?.textContent).toContain('17:00')
    await act(async () => { (dom.querySelector('[aria-label="Закрити деталі сесії"]') as HTMLButtonElement).click() })
    await act(async () => { (dom.querySelector('[aria-label="Минулі: 1"]') as HTMLButtonElement).click() })
    expect(dom.querySelector('[aria-label="Минулі: 1"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(dom.querySelector('[aria-label="Майбутні: 1"]')?.getAttribute('aria-pressed')).toBe('false')
  })

  it('shows the current empty state for empty production data', async () => {
    vi.stubEnv('PROD', true)
    calendarFixture = []
    const dom = await mountCalendar()
    expect(dom.querySelectorAll('[data-user-my-session-row]')).toHaveLength(0)
    expect(dom.textContent).not.toContain('Майбутня практика')
    expect(mockRegisterAttendee).not.toHaveBeenCalled()
  })

  it('keeps the calendar viewable without Focus and blocks booking mutation', async () => {
    mockSystemState.zoomAccess = { state: 'NO_ACCESS', isActive: false, hasFocus: false }
    calendarFixture = [calendarSession({ isMyBooking: false })]
    const dom = await mountCalendar()
    expect(dom.textContent).toContain('Майбутня практика')
    expect(dom.textContent).not.toContain('АКТИВУВАТИ ДОСТУП І ЗАПИСАТИСЯ')
    expect(mockRegisterAttendee).not.toHaveBeenCalled()
  })

  it('uses the existing booking mutation with the exact real session id and refetches once', async () => {
    const refetchCurrentWeek = vi.fn(async () => undefined)
    const refetchUpcoming = vi.fn(async () => undefined)
    const refetchMySessions = vi.fn(async () => undefined)

    await expect(
      performBookingScreenRegistration({
        sessionId: 'zoom-booking-session',
        registerAttendee: mockRegisterAttendee,
        refetchCurrentWeek,
        refetchUpcoming,
        refetchMySessions,
      }),
    ).resolves.toBe('booked')

    expect(mockRegisterAttendee).toHaveBeenCalledTimes(1)
    expect(mockRegisterAttendee).toHaveBeenCalledWith({ sessionId: 'zoom-booking-session' })
    expect(refetchCurrentWeek).toHaveBeenCalledTimes(1)
    expect(refetchUpcoming).toHaveBeenCalledTimes(1)
    expect(refetchMySessions).toHaveBeenCalledTimes(1)
  })

  it('keeps live booking fields from authenticated upcoming session instead of erasing them with secondary sources', () => {
    const resolved = resolveUpcomingZoomSessions({
      currentWeekSessions: [],
      upcomingSession: {
        id: 'zoom-live',
        expertId: null,
        scheduledAt: '2026-08-17T16:00:00.000Z',
        topic: 'Live Zoom',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-10T08:00:00.000Z',
        updatedAt: '2026-08-10T08:00:00.000Z',
        attendeesCount: 1,
        questionPreviews: [],
        questionsCount: 1,
        remainingQuestionsCount: 0,
        isMyBooking: true,
        myQuestion: {
          text: 'Як втримати ритм після практики?',
          position: 1,
        },
      },
      mySessions: [],
      now: new Date('2026-08-10T09:00:00.000Z'),
    })

    expect(resolved.nextSession).toMatchObject({
      id: 'zoom-live',
      attendeesCount: 1,
      isMyBooking: true,
      questionsCount: 1,
      remainingQuestionsCount: 0,
      myQuestion: {
        text: 'Як втримати ритм після практики?',
        position: 1,
      },
    })
  })

  it('does not return the empty-question state when live booking already has a queue or myQuestion', () => {
    expect(
      resolveNextSessionQuestionSummary({
        id: 'zoom-with-my-question',
        expertId: null,
        scheduledAt: '2026-08-17T16:00:00.000Z',
        topic: 'Live Zoom',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-10T08:00:00.000Z',
        updatedAt: '2026-08-10T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 1,
        questionPreviews: [],
        questionsCount: 1,
        remainingQuestionsCount: 0,
        isMyBooking: true,
        myQuestion: {
          text: 'Як втримати ритм після практики?',
          position: 1,
        },
        audioFileId: null,
        hasAudio: false,
        zoomLink: '',
      } as ZoomWeekOverview['sessions'][number]),
    ).toEqual({
      state: 'own',
      questionsCount: 1,
    })
  })

  it('returns the own-question-missing state when there are queued questions but no myQuestion', () => {
    expect(
      resolveNextSessionQuestionSummary({
        id: 'zoom-with-queue',
        expertId: null,
        scheduledAt: '2026-08-17T16:00:00.000Z',
        topic: 'Live Zoom',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-10T08:00:00.000Z',
        updatedAt: '2026-08-10T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 2,
        questionPreviews: [],
        questionsCount: 2,
        remainingQuestionsCount: 0,
        isMyBooking: true,
        myQuestion: null,
        audioFileId: null,
        hasAudio: false,
        zoomLink: '',
      } as ZoomWeekOverview['sessions'][number]),
    ).toEqual({
      state: 'missing-own',
      questionsCount: 2,
    })
  })

  it('returns the true empty-question state only when there are no queued questions', () => {
    expect(
      resolveNextSessionQuestionSummary({
        id: 'zoom-empty',
        expertId: null,
        scheduledAt: '2026-08-17T16:00:00.000Z',
        topic: 'Live Zoom',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-10T08:00:00.000Z',
        updatedAt: '2026-08-10T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 1,
        questionPreviews: [],
        questionsCount: 0,
        remainingQuestionsCount: 0,
        isMyBooking: true,
        myQuestion: null,
        audioFileId: null,
        hasAudio: false,
        zoomLink: '',
      } as ZoomWeekOverview['sessions'][number]),
    ).toEqual({
      state: 'empty',
      questionsCount: 0,
    })
  })

  it('opens the booked session details with the own question', async () => {
    calendarFixture = [calendarSession({ myQuestion: { text: 'Моє власне питання', position: 1 } })]
    const dom = await mountCalendar('/miniapp/zoom-calendar')
    await openHistoryRow(dom, 'Майбутня практика')
    expect(dom.textContent).toContain('Твоє питання: Моє власне питання')
    expect(dom.textContent).toContain('№1 у черзі')
    expect(dom.textContent).not.toContain('Учасники ще не залишили питання до цієї практики.')
  })

  it('shows only the own question from the canonical USER DTO in details', async () => {
    calendarFixture = [calendarSession({ myQuestion: { text: 'Моє приватне питання', position: 1 }, questionPreviews: [] })]
    const dom = await mountCalendar()
    await openHistoryRow(dom, 'Майбутня практика')
    expect(dom.textContent).toContain('Моє приватне питання')
    expect(dom.textContent).not.toContain('Чуже приватне питання')
    expect(calendarFixture[0].questionPreviews).toEqual([])
  })

  it('hides ended sessions and returns an honest empty state when nothing upcoming remains', () => {
    const resolved = resolveUpcomingZoomSessions({
      currentWeekSessions: [
        {
          id: 'ended-only',
          expertId: null,
          scheduledAt: '2026-08-03T15:00:00.000Z',
          topic: 'Ended only',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
          durationMinutes: 60,
        } as ZoomWeekOverview['sessions'][number] & { durationMinutes: number },
      ],
      upcomingSession: null,
      mySessions: [],
      now: new Date('2026-08-04T09:00:00.000Z'),
    })

    expect(resolved.visibleSessionCount).toBe(0)
    expect(resolved.nextSession).toBeNull()
    expect(
      resolveZoomHubEmptyState({
        hasZoomHubAccess: true,
        shouldShowDirectSessionOnly: false,
        nextSession: resolved.nextSession,
        previousSessionRecap: null,
      }),
    ).toEqual({
      title: 'Наступний Zoom уже готується',
      description: 'Розклад оновлюється автоматично. Щойно наступний Zoom-розбір буде доступний, ми повідомимо тебе в боті.',
      accessNote: 'Твій доступ активний.',
    })
  })

  it('returns an exact Monday-Sunday Kyiv range instead of a rolling 15-day window', () => {
    const week = getKyivWeekRange(new Date('2026-08-02T12:00:00.000Z'))

    expect(week).toEqual({
      from: '2026-07-26T21:00:00.000Z',
      to: '2026-08-02T20:59:59.999Z',
      timezone: 'Europe/Kyiv',
    })
  })

  it('picks the closest actionable upcoming session and skips completed ones', () => {
    const next = pickNextZoomSession([
      {
        id: 'completed',
        expertId: null,
        scheduledAt: '2026-08-01T10:00:00.000Z',
        topic: 'Completed',
        status: 'COMPLETED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 1,
        isMyBooking: true,
        audioFileId: null,
        hasAudio: false,
        zoomLink: '',
      },
      {
        id: 'next',
        expertId: null,
        scheduledAt: '2026-08-03T16:00:00.000Z',
        topic: 'Next',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 0,
        isMyBooking: false,
        audioFileId: null,
        hasAudio: false,
        zoomLink: '',
      },
    ], new Date('2026-08-02T12:00:00.000Z'))

    expect(next?.id).toBe('next')
  })

  it('keeps the nearest future session visible when the current week is empty', () => {
    const next = resolveNearestZoomSession({
      currentWeekSessions: [],
      upcomingSession: {
        id: 'future',
        expertId: null,
        scheduledAt: '2026-08-03T16:00:00.000Z',
        topic: 'Nearest future',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
      },
      mySessions: [],
      now: new Date('2026-08-02T12:00:00.000Z'),
    })

    expect(next?.id).toBe('future')
  })

  it('formats a same-day nearest session as today in Kyiv time', () => {
    expect(
      resolveNearestSessionDateLabel(
        '2026-08-03T15:00:00.000Z',
        new Date('2026-08-03T13:00:00.000Z'),
      ),
    ).toBe('Сьогодні · 18:00 (час за Києвом)')
  })

  it('formats a next-day nearest session as tomorrow in Kyiv time', () => {
    expect(
      resolveNearestSessionDateLabel(
        '2026-08-04T15:00:00.000Z',
        new Date('2026-08-03T13:00:00.000Z'),
      ),
    ).toBe('Завтра · 18:00 (час за Києвом)')
  })

  it('formats a later nearest session as an absolute Kyiv date and time', () => {
    expect(
      resolveNearestSessionDateLabel(
        '2026-08-06T15:00:00.000Z',
        new Date('2026-08-03T13:00:00.000Z'),
      ),
    ).toBe('6 серпня · 18:00 (час за Києвом)')
  })

  it('keeps an active session as nearest until its effective end', () => {
    const activeNow = {
      id: 'active-now',
      expertId: null,
      scheduledAt: '2026-08-03T14:30:00.000Z',
      topic: 'Active now',
      status: 'ACTIVE',
      requests: [],
      postSessionReport: null,
      createdAt: '2026-08-01T08:00:00.000Z',
      updatedAt: '2026-08-01T08:00:00.000Z',
      type: 'GROUP',
      attendeesCount: 1,
      isMyBooking: true,
      audioFileId: null,
      hasAudio: false,
      zoomLink: '',
      durationMinutes: 120,
    } as ZoomWeekOverview['sessions'][number] & { durationMinutes: number }

    const next = resolveNearestZoomSession({
      currentWeekSessions: [
        activeNow,
        {
          id: 'next-up',
          expertId: null,
          scheduledAt: '2026-08-03T17:00:00.000Z',
          topic: 'Next up',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 0,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      ],
      upcomingSession: null,
      mySessions: [],
      now: new Date('2026-08-03T15:00:00.000Z'),
    })

    expect(next?.id).toBe('active-now')
  })

  it('excludes an ended active session and picks the next future one', () => {
    const endedActive = {
      id: 'ended-active',
      expertId: null,
      scheduledAt: '2026-08-03T12:00:00.000Z',
      topic: 'Ended active',
      status: 'ACTIVE',
      requests: [],
      postSessionReport: null,
      createdAt: '2026-08-01T08:00:00.000Z',
      updatedAt: '2026-08-01T08:00:00.000Z',
      type: 'GROUP',
      attendeesCount: 1,
      isMyBooking: true,
      audioFileId: null,
      hasAudio: false,
      zoomLink: '',
      durationMinutes: 60,
    } as ZoomWeekOverview['sessions'][number] & { durationMinutes: number }

    const next = resolveNearestZoomSession({
      currentWeekSessions: [
        endedActive,
        {
          id: 'future-next',
          expertId: null,
          scheduledAt: '2026-08-03T17:00:00.000Z',
          topic: 'Future next',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 0,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      ],
      upcomingSession: {
        id: 'ended-upcoming',
        expertId: null,
        scheduledAt: '2026-08-03T12:00:00.000Z',
        topic: 'Ended upcoming',
        status: 'ACTIVE',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
      },
      mySessions: [],
      now: new Date('2026-08-03T15:00:00.000Z'),
    })

    expect(next?.id).toBe('future-next')
  })

  it('maps isRegistered booking state onto the nearest session card', () => {
    const next = resolveNearestZoomSession({
      currentWeekSessions: [],
      upcomingSession: {
        id: 'booked',
        expertId: null,
        scheduledAt: '2026-08-03T16:00:00.000Z',
        topic: 'Booked future',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
      },
      mySessions: [
        {
          id: 'booked',
          expertId: null,
          scheduledAt: '2026-08-03T16:00:00.000Z',
          topic: 'Booked future',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          isRegistered: true,
          attendeeId: 'att-1',
        },
      ],
      now: new Date('2026-08-02T12:00:00.000Z'),
    })

    expect(next?.isMyBooking).toBe(true)
    expect(
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: next ?? null,
      }),
    ).toMatchObject({
      action: 'none',
      label: 'ТИ ЗАПИСАНА',
    })
  })

  it('returns uppercase booking CTA for an available unbooked session', () => {
    expect(
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'available',
          expertId: null,
          scheduledAt: '2026-08-05T16:00:00.000Z',
          topic: 'Available',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 0,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      }),
    ).toMatchObject({
      action: 'book',
      label: 'ЗАПИСАТИСЬ НА СЕРЕДА',
    })
  })

  it('returns booked CTA without rebooking before the join window opens', () => {
    expect(
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'booked',
          expertId: null,
          scheduledAt: '2026-08-05T16:00:00.000Z',
          topic: 'Booked',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: true,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      }),
    ).toMatchObject({
      action: 'none',
      label: 'ТИ ЗАПИСАНА',
    })
  })

  it('returns join CTA with the canonical zoom action when the session is active', () => {
    expect(
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'joinable',
          expertId: null,
          scheduledAt: '2026-08-03T15:00:00.000Z',
          topic: 'Joinable',
          status: 'ACTIVE',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: true,
          audioFileId: null,
          hasAudio: false,
          zoomLink: 'https://zoom.example/join',
        },
        now: new Date('2026-08-03T15:30:00.000Z'),
      }),
    ).toMatchObject({
      action: 'join',
      label: 'ПРИЄДНАТИСЯ',
    })
  })

  it('does not return an active CTA for completed or cancelled sessions', () => {
    const completed = resolveZoomHubPrimaryAction({
      accessState: 'active',
      session: {
        id: 'completed',
        expertId: null,
        scheduledAt: '2026-08-03T10:00:00.000Z',
        topic: 'Completed',
        status: 'COMPLETED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 1,
        isMyBooking: true,
        audioFileId: null,
        hasAudio: false,
        zoomLink: 'https://zoom.example/completed',
      },
    })
    const cancelled = resolveZoomHubPrimaryAction({
      accessState: 'active',
      session: {
        id: 'cancelled',
        expertId: null,
        scheduledAt: '2026-08-03T10:00:00.000Z',
        topic: 'Cancelled',
        status: 'CANCELLED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 1,
        isMyBooking: false,
        audioFileId: null,
        hasAudio: false,
        zoomLink: 'https://zoom.example/cancelled',
      },
    })

    expect(completed.action).toBe('none')
    expect(cancelled.action).toBe('none')
    expect(completed.label).not.toBe('ПРИЄДНАТИСЯ')
    expect(cancelled.label).not.toBe('ПРИЄДНАТИСЯ')
  })

  it('uses readable contrast classes for book, booked, join and access CTAs', () => {
    expect(resolveZoomHubPrimaryActionClassName('book')).toContain('text-[var(--on-accent)]')
    expect(resolveZoomHubPrimaryActionClassName('join')).toContain('text-white')
    expect(resolveZoomHubPrimaryActionClassName('open_access')).toContain('text-[var(--on-accent)]')
    expect(resolveZoomHubPrimaryActionClassName('none')).toContain('text-white')
    expect(resolveZoomHubPrimaryActionClassName('none')).toContain('bg-white/[0.08]')
  })

  it('removes the legacy prepare CTA label from the active runtime contract', () => {
    const labels = [
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'available',
          expertId: null,
          scheduledAt: '2026-08-05T16:00:00.000Z',
          topic: 'Available',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 0,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      }).label,
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'booked',
          expertId: null,
          scheduledAt: '2026-08-05T16:00:00.000Z',
          topic: 'Booked',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: true,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      }).label,
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'joinable',
          expertId: null,
          scheduledAt: '2026-08-03T15:00:00.000Z',
          topic: 'Joinable',
          status: 'ACTIVE',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: true,
          audioFileId: null,
          hasAudio: false,
          zoomLink: 'https://zoom.example/join',
        },
        now: new Date('2026-08-03T15:30:00.000Z'),
      }).label,
    ]

    for (const legacyLabel of LEGACY_PREPARE_LABELS) {
      expect(labels).not.toContain(legacyLabel)
    }
  })

  it('renders the nearest session only once by removing it from the week list', () => {
    const nearest: ZoomWeekOverview['sessions'][number] = {
      id: 'nearest',
      expertId: null,
      scheduledAt: '2026-08-03T16:00:00.000Z',
      topic: 'Nearest future',
      status: 'SCHEDULED',
      requests: [],
      postSessionReport: null,
      createdAt: '2026-08-01T08:00:00.000Z',
      updatedAt: '2026-08-01T08:00:00.000Z',
      type: 'GROUP',
      attendeesCount: 1,
      isMyBooking: true,
      audioFileId: null,
      hasAudio: false,
      zoomLink: '',
    }

    const weekSessions = getVisibleWeekSessions([
      nearest,
      {
        id: 'other',
        expertId: null,
        scheduledAt: '2026-08-04T16:00:00.000Z',
        topic: 'Other session',
        status: 'SCHEDULED',
        requests: [],
        postSessionReport: null,
        createdAt: '2026-08-01T08:00:00.000Z',
        updatedAt: '2026-08-01T08:00:00.000Z',
        type: 'GROUP',
        attendeesCount: 0,
        isMyBooking: false,
        audioFileId: null,
        hasAudio: false,
        zoomLink: '',
      },
    ], nearest, new Date('2026-08-03T12:00:00.000Z'))

    expect(weekSessions.map((session) => session.id)).toEqual(['other'])
  })

  it('does not show empty copy while a next session exists', () => {
    expect(
      resolveZoomHubEmptyState({
        hasZoomHubAccess: true,
        shouldShowDirectSessionOnly: false,
        nextSession: {
          id: 'nearest',
          expertId: null,
          scheduledAt: '2026-08-03T16:00:00.000Z',
          topic: 'Nearest future',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: true,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
        previousSessionRecap: null,
      }),
    ).toBeNull()
  })

  it('shows the canonical empty copy when no upcoming session exists', () => {
    expect(
      resolveZoomHubEmptyState({
        hasZoomHubAccess: true,
        shouldShowDirectSessionOnly: false,
        nextSession: null,
        previousSessionRecap: null,
      }),
    ).toEqual({
      title: 'Наступний Zoom уже готується',
      description: 'Розклад оновлюється автоматично. Щойно наступний Zoom-розбір буде доступний, ми повідомимо тебе в боті.',
      accessNote: 'Твій доступ активний.',
    })
  })

  it('returns the next boundary once for automatic refetch after session rollover', () => {
    const nextBoundary = resolveNextZoomBoundaryAt([
      {
        scheduledAt: '2026-08-03T15:00:00.000Z',
        status: 'SCHEDULED',
        durationMinutes: 60,
      },
      {
        scheduledAt: '2026-08-10T15:00:00.000Z',
        status: 'SCHEDULED',
        durationMinutes: 60,
      },
    ], new Date('2026-08-04T09:00:00.000Z'))

    expect(nextBoundary?.toISOString()).toBe('2026-08-10T15:00:00.000Z')
  })

  it('uses the canonical group title only for blank topics', () => {
    expect(resolveZoomSessionTitle('')).toBe('Груповий Zoom-розбір')
    expect(resolveZoomSessionTitle(undefined)).toBe('Груповий Zoom-розбір')
  })

  it('preserves a normal real title unchanged', () => {
    expect(resolveZoomSessionTitle('Груповий Zoom-розбір')).toBe('Груповий Zoom-розбір')
    expect(resolveZoomSessionTitle('ФОКУС · Zoom-розбір')).toBe('ФОКУС · Zoom-розбір')
  })

  it('resolves a booked scheduled session to the canonical booked CTA', () => {
    expect(
      resolveZoomHubPrimaryAction({
        accessState: 'active',
        session: {
          id: 'booked',
          expertId: null,
          scheduledAt: '2026-08-03T16:00:00.000Z',
          topic: 'Booked',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 1,
          isMyBooking: true,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      }),
    ).toMatchObject({
      action: 'none',
      label: 'ТИ ЗАПИСАНА',
    })
  })

  it('resolves open_access CTA when access is inactive even if a session exists', () => {
    expect(
      resolveZoomHubPrimaryAction({
        accessState: 'inactive',
        session: {
          id: 'locked',
          expertId: null,
          scheduledAt: '2026-08-03T16:00:00.000Z',
          topic: 'Locked',
          status: 'SCHEDULED',
          requests: [],
          postSessionReport: null,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
          type: 'GROUP',
          attendeesCount: 0,
          isMyBooking: false,
          audioFileId: null,
          hasAudio: false,
          zoomLink: '',
        },
      }).action,
    ).toBe('open_access')
  })
})
