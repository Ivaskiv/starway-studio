import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Context, Telegram } from 'telegraf'
import type { Update, UserFromGetMe } from 'telegraf/types'

const mockZoomSessionAttendeeFindUnique = vi.fn()
const mockGetUserAccessState = vi.fn()
const mockGetUpcomingZoom = vi.fn()
const mockGetUpcomingZoomBookingView = vi.fn()
const mockGetCurrentWeekZoomOverview = vi.fn()
const mockGetOrCreateFocusInviteLink = vi.fn()
const mockLoadAbTestProgress = vi.fn()
const mockGetUserCalendarRequestsForWindow = vi.fn()
const mockGetCommerceCheckoutUrl = vi.fn()

vi.mock('@/db/client.js', () => ({
  prisma: {
    productSubscription: { findFirst: vi.fn().mockResolvedValue(null) },
    paymentLog: { findFirst: vi.fn().mockResolvedValue(null) },
    checkoutSession: { findFirst: vi.fn().mockResolvedValue(null) },
    zoomSessionAttendee: {
      findUnique: (...args: unknown[]) => mockZoomSessionAttendeeFindUnique(...args),
    },
  },
}))

vi.mock('@/modules/subscriptions/payments/focus-access.js', () => ({
  getUserAccessState: (...args: unknown[]) => mockGetUserAccessState(...args),
}))

vi.mock('@/modules/zoom/service.js', () => ({
  getCurrentWeekZoomOverview: (...args: unknown[]) => mockGetCurrentWeekZoomOverview(...args),
  getUpcomingZoom: (...args: unknown[]) => mockGetUpcomingZoom(...args),
  getUpcomingZoomBookingView: (...args: unknown[]) => mockGetUpcomingZoomBookingView(...args),
}))

vi.mock('@/modules/zoom/commerce/zoom.commerce-request.service.js', () => ({
  getUserCalendarRequestsForWindow: (...args: unknown[]) => mockGetUserCalendarRequestsForWindow(...args),
  getCommerceCheckoutUrl: (...args: unknown[]) => mockGetCommerceCheckoutUrl(...args),
}))

vi.mock('@/products/focus/payments/inviteLink.js', () => ({
  getOrCreateFocusInviteLink: (...args: unknown[]) => mockGetOrCreateFocusInviteLink(...args),
}))

vi.mock('@/products/ab-system/telegram/progress.js', () => ({
  loadAbTestProgress: (...args: unknown[]) => mockLoadAbTestProgress(...args),
}))

vi.mock('@/modules/telegram-mentor/conversation/renderers/telegramConversationRenderer.js', () => ({
  TelegramConversationRenderer: class {
    async render() {
      return true
    }

    async renderOutbound() {
      return true
    }
  },
}))

vi.mock('@/modules/subscriptions/payments/business/checkout.js', () => ({
  buildAbsystemAiUpgradeCheckoutUrl: vi.fn((userId: string) =>
    `https://example.com/checkout/${userId}?product=absystem_ai&plan=1month_upgrade`),
  buildEcosystemPaymentCheckoutSession: vi.fn(async (_product: string, plan: string) => ({
    checkoutUrl: `https://example.com/checkout/${plan}`,
  })),
}))

import { buildHomeScreen, resolveGreetingName, buildUserSessionsMessage, buildVerifiedStartEntryMessages } from '@/modules/telegram-mentor/handlers/homeScreen.builder.js'
import type { StartUserSnapshot } from '@/modules/telegram-mentor/handlers/start.js'
import type { StartContext } from '@/modules/telegram-mentor/handlers/start.shared.js'

function makeSnapshot(overrides: Partial<StartUserSnapshot>): StartUserSnapshot {
  return {
    id: 'test-user-id',
    role: 'USER',
    activeRole: 'USER',
    lifecycleState: 'NEW_USER',
    testStartedAt: null,
    testCompletedAt: null,
    offerShownAt: null,
    testResultType: null,
    updatedAt: new Date(),
    firstName: null,
    ...overrides,
  }
}

function makeStartContext(): StartContext {
  const update: Update = {
    update_id: 1,
    message: {
      message_id: 1,
      date: 0,
      chat: {
        id: 1,
        type: 'private',
        first_name: 'Test',
      },
      from: {
        id: 1,
        is_bot: false,
        first_name: 'Test',
      },
      text: '/start',
    },
  }

  const botInfo: UserFromGetMe = {
    id: 1,
    is_bot: true,
    first_name: 'test_starway_bot',
    username: 'test_starway_bot',
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
  }

  return new Context<Update>(update, new Telegram('test-token'), botInfo)
}

const fakeCtx = makeStartContext()

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
  mockGetUserAccessState.mockResolvedValue({
    state: 'NO_ACCESS',
    isActive: false,
    hasFocus: false,
    expiresAt: null,
  })
  mockGetUpcomingZoom.mockResolvedValue(null)
  mockGetUpcomingZoomBookingView.mockResolvedValue(null)
  mockGetCurrentWeekZoomOverview.mockResolvedValue({
    week: { from: '2026-09-14T00:00:00.000Z', to: '2026-09-20T23:59:59.999Z' },
    sessions: [],
  })
  mockGetUserCalendarRequestsForWindow.mockResolvedValue([])
  mockGetCommerceCheckoutUrl.mockResolvedValue(null)
  mockGetOrCreateFocusInviteLink.mockResolvedValue('https://t.me/focus-channel')
  mockZoomSessionAttendeeFindUnique.mockResolvedValue(null)
  mockLoadAbTestProgress.mockResolvedValue(null)
})

describe('buildHomeScreen — /start funnel regression', () => {
  it('uses one main card with a consistent heading and one greeting across lifecycle states', async () => {
    expect(buildVerifiedStartEntryMessages(makeSnapshot({ lifecycleState: 'FOCUS_PAID' }))).toEqual([])
    for (const lifecycleState of ['NEW_USER', 'TEST_NOT_STARTED', 'TEST_IN_PROGRESS', 'TEST_DONE', 'OFFER_SHOWN', 'FOCUS_PAID', 'ZOOM_MEMBER', 'POST_ZOOM_1', 'UPSELL', 'EXPIRED'] as const) {
      const screen = await buildHomeScreen(makeSnapshot({ lifecycleState, firstName: 'Надія' }), fakeCtx)
      expect(screen.text.startsWith('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')).toBe(true)
      expect(screen.text.match(/Надія/g)?.length ?? 0).toBeLessThanOrEqual(1)
    }
  })
  it('does not present a self-loop as a journey action when the Mini App URL is unavailable', async () => {
    vi.stubEnv('TELEGRAM_WEBAPP_BASE_URL', 'ftp://example.invalid')
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'state' })
    const screen = await buildHomeScreen(makeSnapshot({ lifecycleState: 'TEST_DONE' }), fakeCtx)
    expect(JSON.stringify(screen.reply_markup)).not.toContain('return_main_menu')
    expect(JSON.stringify(screen.reply_markup)).not.toContain('МІЙ ШЛЯХ')
  })
  it.each(['TEST_DONE', 'OFFER_SHOWN', 'FOCUS_PAID', 'ZOOM_MEMBER', 'POST_ZOOM_1', 'UPSELL', 'EXPIRED'] as const)(
    'keeps the saved result and actual access status for %s', async (lifecycleState) => {
      mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'goal' })
      const screen = await buildHomeScreen(makeSnapshot({ lifecycleState, testResultType: 'goal' }), fakeCtx)
      expect(screen.text).toContain('<b>ЦІЛЬ</b>')
      expect(screen.text).toContain('Зараз активного доступу до Zoom-практик немає.')
    },
  )
  it.each(['PREMIUM', 'FREE_WEEK1'] as const)('offers the available Zoom calendar as the primary action for %s', async (state) => {
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'goal' })
    mockGetUserAccessState.mockResolvedValue({ state, isActive: true, hasFocus: false, expiresAt: null })
    const screen = await buildHomeScreen(makeSnapshot({ lifecycleState: 'FOCUS_PAID', testResultType: 'goal' }), fakeCtx)
    expect(screen.reply_markup.inline_keyboard[0][0]).toMatchObject({ web_app: { url: expect.stringContaining('/miniapp/zoom-calendar') } })
  })
  it.each(['NO_ACCESS', 'FOCUS_ACTIVE'] as const)('renders a personalized result with one name for %s', async (state) => {
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'goal' })
    mockGetUserAccessState.mockResolvedValue({ state, isActive: state === 'FOCUS_ACTIVE', hasFocus: state === 'FOCUS_ACTIVE', expiresAt: null })
    const screen = await buildHomeScreen(makeSnapshot({ lifecycleState: 'FOCUS_PAID', firstName: 'Надія', testResultType: 'goal' }), fakeCtx)
    expect(screen.text).toContain('<b>ЦІЛЬ</b>')
    expect(screen.text.match(/Надія/g)).toHaveLength(1)
  })
  it('does not add entry cards that could bypass a new user onboarding state', () => {
    expect(buildVerifiedStartEntryMessages(makeSnapshot({ lifecycleState: 'NEW_USER' }))).toEqual([])
  })

  it('uses persisted Individual payment terms with the existing checkout URL in My Sessions', async () => {
    mockGetUserCalendarRequestsForWindow.mockResolvedValue([{
      id: 'commerce-1',
      zoomSessionId: 'session-1',
      status: 'APPROVED_PENDING_PAYMENT',
      amount: 1,
      currency: 'UAH',
      scheduledAt: new Date('2026-09-20T13:00:00.000Z'),
      zoomSession: {
        id: 'session-1',
        scheduledAt: new Date('2026-09-20T13:00:00.000Z'),
        topic: 'Індивідуальна сесія',
        status: 'SCHEDULED',
        type: 'PRIVATE',
      },
    }])
    mockGetCommerceCheckoutUrl.mockResolvedValue('https://checkout.example/existing')

    const message = await buildUserSessionsMessage('test-user-id')

    expect(message.buttons[0]).toEqual([{
      text: 'ОПЛАТИТИ СЕСІЮ — 1 ГРН',
      url: 'https://checkout.example/existing',
    }])
    expect(mockGetCommerceCheckoutUrl).toHaveBeenCalledWith('commerce-1', 'test-user-id')
  })

  it('NEW_USER: shows welcome and test CTA', async () => {
    const snapshot = makeSnapshot({ lifecycleState: 'NEW_USER', firstName: 'Віра' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('Віра')
    expect(JSON.stringify(screen.reply_markup)).toMatch(/тест/i)
  })

  it('TEST_DONE without Focus preserves the saved result and offers one non-Zoom next step', async () => {
    vi.stubEnv('TRIAL_ZOOM_ENABLED', 'true')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'state',
    })
    const snapshot = makeSnapshot({ lifecycleState: 'TEST_DONE', testResultType: 'action' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)
    const repeatedScreen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')
    expect(screen.text).toContain('Минулого разу твій тест показав <b>СТАН</b>:')
    expect(screen.text).toContain('Зараз ти живеш більше на автоматі.')
    expect(screen.text).toContain('Зараз активного доступу до Zoom-практик немає.')
    expect(screen.text).toContain('Твій результат тесту збережено. Щоб розпочати програму «ФОКУС», обери формат участі.')
    expect(screen.text).not.toContain('Після активації ФОКУСУ відкриються практики та запис через календар Zoom.')
    expect(screen.text).not.toContain('Найближча групова Zoom-практика')
    expect(screen.reply_markup.inline_keyboard).toEqual([
      [{ text: 'ОБРАТИ ФОРМАТ У ФОКУСІ', callback_data: 'open_focus_payment' }],
      [{ text: 'МІЙ ШЛЯХ', web_app: { url: 'http://localhost:5173/miniapp/profile?panel=journey&v=dev' } }],
      [{ text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_STATE' }],
      [{ text: 'ПРОБНИЙ ZOOM — 1 ГРН', callback_data: 'trial_zoom' }],
    ])
    const buttonLabels = screen.reply_markup.inline_keyboard.flat().map((button) => button.text)
    expect(buttonLabels).not.toContain('ZOOM КАЛЕНДАР')
    expect(buttonLabels).not.toContain('ЗАПИСАТИСЯ')
    expect(buttonLabels).not.toContain('ПЕРЕГЛЯНУТИ РЕЗУЛЬТАТ')
    expect(buttonLabels).not.toContain('ПРОЙТИ ТЕСТ ЩЕ РАЗ')
    expect(buttonLabels).not.toContain('КАНАЛ ФОКУСУ')
    expect(buttonLabels.join('')).not.toMatch(/[\p{Extended_Pictographic}]/u)
    expect(repeatedScreen.reply_markup.inline_keyboard).toEqual(screen.reply_markup.inline_keyboard)
    expect(mockGetUpcomingZoomBookingView).not.toHaveBeenCalled()
  })

  it('does not offer the trial Zoom button unless TRIAL_ZOOM_ENABLED is set, in any runtime', async () => {
    vi.stubEnv('TRIAL_ZOOM_ENABLED', '')
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'state' })
    const screen = await buildHomeScreen(makeSnapshot({ lifecycleState: 'TEST_DONE' }), fakeCtx)
    const labels = screen.reply_markup.inline_keyboard.flat().map((button) => button.text)

    expect(labels).not.toContain('ПРОБНИЙ ZOOM — 1 ГРН')
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('resolveGreetingName drops technical placeholders and keeps real names', () => {
    expect(resolveGreetingName('Nadya & КОМАНДА')).toBeNull()
    expect(resolveGreetingName('telegram-guest-1')).toBeNull()
    expect(resolveGreetingName('')).toBeNull()
    expect(resolveGreetingName(null)).toBeNull()
    expect(resolveGreetingName('Віра')).toBe('Віра')
    expect(resolveGreetingName('Anne-Marie')).toBe('Anne-Marie')
    expect(resolveGreetingName("O'Neil")).toBe("O'Neil")
  })

  it('keeps the NO_ACCESS Zoom entry compact even when an upcoming Group practice exists', async () => {
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'goal',
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-1',
      scheduledAt: new Date('2026-09-28T16:00:00.000Z'),
      isMyBooking: false,
    })

    const screen = await buildHomeScreen(
      makeSnapshot({ lifecycleState: 'TEST_DONE', firstName: '<Віра>' }),
      fakeCtx,
    )

    expect(screen.text).toContain('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')
    expect(screen.text).not.toContain('&lt;Віра&gt;')
    expect(screen.text).not.toContain('28 вересня о 19:00 за Києвом')
  })

  it('keeps the trial Zoom CTA out of the production home screen', async () => {
    const previousNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'goal',
    })

    try {
      const screen = await buildHomeScreen(
        makeSnapshot({ lifecycleState: 'TEST_DONE', testResultType: 'goal' }),
        fakeCtx,
      )

      expect(screen.reply_markup.inline_keyboard.flat().map((button) => button.text))
        .not.toContain('ПРОБНИЙ ZOOM — 1 ГРН')
    } finally {
      process.env.NODE_ENV = previousNodeEnv
    }
  })

  it('OFFER_SHOWN keeps offer CTA separate from TEST_DONE', async () => {
    const snapshot = makeSnapshot({ lifecycleState: 'OFFER_SHOWN', testResultType: 'action' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('У тебе вже є <b>результат</b> тесту')
    const flat = JSON.stringify(screen.reply_markup)
    expect(flat).toMatch(/open_focus_payment/)
    expect(flat).toMatch(/ab_test:show_result/)
  })

  it('FOCUS_PAID: uses the canonical active Focus action without a purchase CTA', async () => {
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'goal',
    })
    mockGetUserAccessState.mockResolvedValue({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-11-15T00:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-1',
      scheduledAt: new Date('2026-08-03T16:00:00Z'),
      requests: { zoomLink: 'https://zoom.example/1' },
      isMyBooking: false,
      myQuestion: null,
      attendeesCount: 0,
    })

    const snapshot = makeSnapshot({ lifecycleState: 'FOCUS_PAID', testResultType: 'goal' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('Зараз у тебе активна підписка ФОКУС до')
    expect(screen.text).toContain('Ти ще не записувалась на неї.')
    expect(screen.reply_markup.inline_keyboard).toEqual([
      [{ text: 'ВІДКРИТИ РОЗКЛАД ZOOM', web_app: { url: expect.stringMatching(/\/miniapp\/zoom-calendar\?zoomRole=user$/) } }],
      [{ text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_GOAL' }],
      [{ text: 'МІЙ ШЛЯХ', web_app: { url: expect.stringContaining('/miniapp/profile?panel=journey') } }],
      [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
    ])
    expect(JSON.stringify(screen.reply_markup)).not.toContain('open_focus_payment')
  })

  it('FOCUS_PAID with internal test Focus access shows active Focus instead of NO_ACCESS copy', async () => {
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'state' })
    mockGetUserAccessState.mockResolvedValue({
      state: 'TEST_FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: null,
    })

    const screen = await buildHomeScreen(makeSnapshot({ lifecycleState: 'FOCUS_PAID' }), fakeCtx)

    expect(screen.text).toContain('Зараз у тебе активна підписка ФОКУС.')
    expect(screen.text).not.toContain('активного доступу до Zoom-практик немає')
    expect(JSON.stringify(screen.reply_markup)).toContain('ВІДКРИТИ РОЗКЛАД ZOOM')
    expect(JSON.stringify(screen.reply_markup)).not.toContain('open_focus_payment')
  })

  it('FOCUS_PAID with PREMIUM trial access keeps trial semantics instead of active Focus copy', async () => {
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'state',
    })
    mockGetUserAccessState.mockResolvedValue({
      state: 'PREMIUM',
      isActive: false,
      hasFocus: false,
      expiresAt: new Date('2026-08-30T12:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-trial-home',
      scheduledAt: new Date('2026-08-27T16:00:00Z'),
      requests: { zoomLink: 'https://zoom.example/trial-home' },
      isMyBooking: false,
      myQuestion: null,
      attendeesCount: 0,
    })

    const snapshot = makeSnapshot({ lifecycleState: 'FOCUS_PAID' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('Минулого разу твій тест показав <b>СТАН</b>:')
    expect(screen.text).toContain('Зараз ти живеш більше на автоматі.')
    expect(screen.text).toContain('Ти вже перейшла від результату до Zoom-практики і зараз можеш обрати найближчу зустріч.')
    expect(screen.text).toContain('Зараз у тебе активний пробний доступ до Zoom до 30 серпня 2026 р.')
    expect(screen.text).toContain('Найближча групова Zoom-практика — 27 серпня о 19:00 за Києвом.')
    expect(screen.text).toContain('Ти ще не записувалась на неї.')
    expect(screen.reply_markup.inline_keyboard).toEqual([
      [{ text: 'ВІДКРИТИ РОЗКЛАД ZOOM', web_app: { url: expect.stringMatching(/\/miniapp\/zoom-calendar\?zoomRole=user$/) } }],
      [
        { text: 'ОБРАТИ ФОРМАТ У ФОКУСІ', callback_data: 'open_focus_payment' },
        { text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_STATE' },
      ],
    ])
  })

  it('ZOOM_MEMBER with unresolved summary: renders booked Focus home', async () => {
    mockGetUserAccessState.mockResolvedValue({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-11-15T00:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-2',
      scheduledAt: new Date('2026-08-03T16:00:00Z'),
      requests: { zoomLink: 'https://zoom.example/2' },
      isMyBooking: true,
      myQuestion: null,
      attendeesCount: 0,
    })
    mockZoomSessionAttendeeFindUnique.mockResolvedValue({ id: 'attendee-1' })

    const snapshot = makeSnapshot({ lifecycleState: 'ZOOM_MEMBER' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('Ти вже записана.')
    expect(JSON.stringify(screen.reply_markup)).toMatch(/КАНАЛ ФОКУСУ/)
  })

  it('POST_ZOOM_1: stays Focus-only and does not mix in ABSystem copy', async () => {
    const snapshot = makeSnapshot({ lifecycleState: 'POST_ZOOM_1' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).not.toContain('Переходимо в AI Mentor режим')
    expect(screen.text).toContain('Практика завершилась')
    expect(screen.text).toContain('Zoom')
    expect(screen.text).not.toContain('ABSystem')
    const flat = JSON.stringify(screen.reply_markup)
    expect(flat).toMatch(/focus:next_zoom/)
    expect(flat).not.toMatch(/post_zoom:absystem_cta/)
  })

  it('UPSELL: keeps Focus-only CTA instead of mixed ABSystem upgrade copy', async () => {
    const zoomSnapshot = makeSnapshot({ lifecycleState: 'POST_ZOOM_1' })
    const upsellSnapshot = makeSnapshot({ lifecycleState: 'UPSELL' })

    const zoomScreen = await buildHomeScreen(zoomSnapshot, fakeCtx)
    const upsellScreen = await buildHomeScreen(upsellSnapshot, fakeCtx)

    expect(upsellScreen.text).not.toEqual(zoomScreen.text)
    expect(upsellScreen.text).toContain('ФОКУС')
    expect(upsellScreen.text).not.toContain('ABSystem')
    expect(JSON.stringify(upsellScreen.reply_markup)).toMatch(/focus:next_zoom/)
  })

  it('EXPIRED: shows Focus renewal copy and restore CTA, distinct from POST_ZOOM_1/UPSELL', async () => {
    const snapshot = makeSnapshot({ lifecycleState: 'EXPIRED' })
    const screen = await buildHomeScreen(snapshot, fakeCtx)

    expect(screen.text).toContain('Твій доступ до ФОКУСУ завершився')
    const flat = JSON.stringify(screen.reply_markup)
    expect(flat).toMatch(/open_focus_payment/)
    expect(flat).toMatch(/ПРОДОВЖИТИ ПІДПИСКУ/)
  })

  it('every known lifecycleState produces non-empty text and at least one button', async () => {
    const states: StartUserSnapshot['lifecycleState'][] = [
      'NEW_USER',
      'TEST_NOT_STARTED',
      'TEST_IN_PROGRESS',
      'TEST_DONE',
      'OFFER_SHOWN',
      'FOCUS_PAID',
      'ZOOM_MEMBER',
      'POST_ZOOM_1',
      'UPSELL',
      'EXPIRED',
    ]

    for (const state of states) {
      if (state === 'FOCUS_PAID' || state === 'ZOOM_MEMBER') {
        mockGetUserAccessState.mockResolvedValue({
          state: 'FOCUS_ACTIVE',
          isActive: true,
          hasFocus: true,
          expiresAt: new Date('2026-11-15T00:00:00Z'),
        })
        mockGetUpcomingZoomBookingView.mockResolvedValue({
          id: 'zoom-loop',
          scheduledAt: new Date('2026-08-03T16:00:00Z'),
          requests: { zoomLink: 'https://zoom.example/loop' },
          isMyBooking: state === 'ZOOM_MEMBER',
          myQuestion: null,
          attendeesCount: 0,
        })
      } else {
        mockGetUserAccessState.mockResolvedValue({
          state: 'NO_ACCESS',
          isActive: false,
          hasFocus: false,
          expiresAt: null,
        })
        mockGetUpcomingZoom.mockResolvedValue(null)
      }

      mockZoomSessionAttendeeFindUnique.mockResolvedValue(
        state === 'ZOOM_MEMBER' ? { id: 'attendee-loop' } : null,
      )

      const snapshot = makeSnapshot({
        lifecycleState: state,
        testResultType: state === 'TEST_DONE' ? 'action' : null,
      })
      const screen = await buildHomeScreen(snapshot, fakeCtx)
      expect(screen.text.trim().length, `state ${state} produced empty text`).toBeGreaterThan(0)
      expect(
        screen.reply_markup.inline_keyboard.length,
        `state ${state} produced zero buttons`,
      ).toBeGreaterThan(0)
    }
  })
})
