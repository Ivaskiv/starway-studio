import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

process.env.JWT_ACCESS_SECRET = 'test-access-secret'
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret'

vi.mock('../../../../../src/db/client.js', () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
      findMany: vi.fn(async () => []),
    },
    zoomSession: {
      findFirst: vi.fn(),
    },
    checkoutSession: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    wayForPayCapture: {
      findUnique: vi.fn(),
    },
    paymentLog: {
      findUnique: vi.fn(),
    },
    productSubscription: {
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('../../../../../src/modules/subscriptions/payments/activation.js', () => ({
  activateProductSubscription: vi.fn(),
}))

vi.mock('../../../../../src/modules/subscriptions/payments/business/processing.js', () => ({
  processEcosystemPayment: vi.fn(),
}))

const mockEnqueueRuntimeOutboxItem = vi.fn()
vi.mock('../../../../../src/core/runtime/outbox.js', () => ({
  enqueueRuntimeOutboxItem: (...args: unknown[]) => mockEnqueueRuntimeOutboxItem(...args),
}))
const mockWithRuntimeAdvisoryLock = vi.fn()
vi.mock('../../../../../src/core/runtime/idempotency.js', () => ({
  withRuntimeAdvisoryLock: (...args: unknown[]) => mockWithRuntimeAdvisoryLock(...args),
}))

vi.mock('../../../../../src/modules/subscriptions/payments/callback/notifications.js', () => ({
  sendAbTestBlock12Welcome: vi.fn(),
  sendFocusPaymentSuccessTelegramMessageByOrder: vi.fn(),
  notifyUserFocusPaymentIssueDenied: vi.fn(),
  sendTrialZoomPaymentSuccessTelegramMessage: vi.fn(),
}))

vi.mock('../../../../../src/bot/handlers/coach-content/index.js', () => ({
  handleCoachAudioCommand: vi.fn(),
  handleCoachNotifyCommand: vi.fn(),
  handleCoachPaymentsCommand: vi.fn(),
  handleCoachUsersCommand: vi.fn(),
  PARTICIPANTS_UPCOMING_CALLBACK: 'coach-content:users:upcoming',
  validateCoachContentCatalog: vi.fn(),
}))

vi.mock('../../../../../src/bot/handlers/coach/analytics.js', () => ({
  analyticsHandler: vi.fn(),
}))

vi.mock('../../../../../src/bot/handlers/coach/schedule.js', () => ({
  hoursMenuHandler: vi.fn(),
  nextWeekDoneHandler: vi.fn(),
  nextWeekMenuHandler: vi.fn(),
  nextWeekNoopHandler: vi.fn(),
  scheduleMenuHandler: vi.fn(),
  scheduleToggleHandler: vi.fn(),
  toggleDayHandler: vi.fn(),
  toggleHourHandler: vi.fn(),
}))

vi.mock('../../../../../src/config/webapp.js', () => ({
  resolveTelegramWebappBaseUrl: vi.fn(() => 'https://miniapp.example'),
  resolveCoachWebAppBaseUrl: vi.fn(() => 'https://miniapp.example'),
}))

vi.mock('../../../../../src/modules/deeplinks/service.js', () => ({
  generateCoachZoomWebDeepLink: vi.fn(async () => 'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token'),
  generateCoachAgentsWebDeepLink: vi.fn(async () => 'https://miniapp.example/app/dashboard/admin/studio?tab=agents&item=agents.overview&dl=coach-agents-token'),
  COACH_AGENTS_RETURN_TARGET: '/app/dashboard/admin/studio?tab=agents&item=agents.overview',
  generateDeepLink: vi.fn(async () => ({
    token: 'coach-agents-token',
    path: '/app/dashboard/admin/studio?tab=agents&item=agents.overview',
  })),
  buildWebDeepLink: vi.fn((token: string, path?: string | null) => {
    const url = new URL(path ?? '/onboarding/continue', 'https://miniapp.example')
    url.searchParams.set('dl', token)
    return url.toString()
  }),
}))

vi.mock('../../../../../src/modules/zoom/commerce/zoom.commerce-request.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../src/modules/zoom/commerce/zoom.commerce-request.service.js')>()
  return {
    ...actual,
    getCalendarRequests: vi.fn(async () => []),
    approveRequest: vi.fn(),
    rejectRequest: vi.fn(),
  }
})

vi.mock('../../../../../src/modules/zoom/commerce/zoom.commerce-telegram.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../src/modules/zoom/commerce/zoom.commerce-telegram.js')>()
  return {
    ...actual,
    sendCoachRequestedPaymentReminder: vi.fn(async () => 'sent'),
    resolveCoachIndividualTicket: vi.fn(async () => null),
    buildIndividualTicketText: vi.fn(async (_id: string, status: string) => `card:${status}`),
  }
})

vi.mock('../../../../../src/modules/zoom/calendar/zoom.calendar.service.js', () => ({
  getCoachWeeklyDiary: vi.fn(async () => ({
    week: {
      from: '2026-09-07T00:00:00.000Z',
      to: '2026-09-13T20:59:59.999Z',
      timezone: 'Europe/Kyiv',
    },
    sessions: [],
  })),
}))

vi.mock('../../../../../src/modules/zoom/booking/zoom.availability.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../src/modules/zoom/booking/zoom.availability.service.js')>()
  return {
    ...actual,
    getIndividualAvailabilityForScheduledAt: vi.fn(async () => ({
      candidate: { available: true, reason: null },
    })),
  }
})

vi.mock('../../../../../src/modules/ai-operator/operator.service.js', () => ({
  AI_OPERATOR_ACTIONS: {},
  isCoachDialogueAwaiting: vi.fn(async () => false),
  isCoachPostEditingActive: vi.fn(async () => false),
  runCoachOperatorAction: vi.fn(),
  runCoachStartDay: vi.fn(),
  submitCoachDialogues: vi.fn(),
  submitCoachEditedPost: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/handlers/start.js', () => ({
  handleStart: vi.fn(async (ctx: { reply: (text: string, payload?: unknown) => Promise<unknown> }) => {
    await ctx.reply('user-flow')
  }),
}))

vi.mock('../../../../../src/scripts/user-sync-test-state.js', () => ({
  switchLocalTestPersona: vi.fn(async ({ telegramId, testRole }: { telegramId: string; testRole: string }) => ({
    telegramId,
    userId: 'coach-user-id',
    persistedRole: 'SUPERADMIN',
    activeRole: testRole,
  })),
}))

import { prisma } from '../../../../../src/db/client.js'
import { handleStart } from '../../../../../src/modules/telegram-mentor/handlers/start.js'
import { processEcosystemPayment } from '../../../../../src/modules/subscriptions/payments/business/processing.js'
import { activateProductSubscription } from '../../../../../src/modules/subscriptions/payments/activation.js'
import {
  notifyUserFocusPaymentIssueDenied,
  sendAbTestBlock12Welcome,
  sendFocusPaymentSuccessTelegramMessageByOrder,
  sendTrialZoomPaymentSuccessTelegramMessage,
} from '../../../../../src/modules/subscriptions/payments/callback/notifications.js'
import {
  generateCoachAgentsWebDeepLink,
  generateCoachZoomWebDeepLink,
} from '../../../../../src/modules/deeplinks/service.js'
import { getCoachWeeklyDiary } from '../../../../../src/modules/zoom/calendar/zoom.calendar.service.js'
import { getCalendarRequests } from '../../../../../src/modules/zoom/commerce/zoom.commerce-request.service.js'
import { rejectRequest } from '../../../../../src/modules/zoom/commerce/zoom.commerce-request.service.js'
import { resolveCoachIndividualTicket, sendCoachRequestedPaymentReminder } from '../../../../../src/modules/zoom/commerce/zoom.commerce-telegram.js'
import { switchLocalTestPersona } from '../../../../../src/scripts/user-sync-test-state.js'

type InlineKeyboardButton = {
  text: string
  callback_data?: string
  web_app?: { url: string }
}

type CoachReplyPayload = {
  parse_mode?: 'HTML'
  reply_markup?: {
    remove_keyboard?: boolean
    inline_keyboard?: InlineKeyboardButton[][]
  }
}

type CoachTestContext = {
  chat: { id: number; type: 'private' }
  from: { id: number; first_name: string }
  reply: Mock<(text: string, payload?: CoachReplyPayload) => Promise<void>>
  telegram: { deleteMessage: Mock<(chatId: number, messageId: number) => Promise<void>> }
  answerCbQuery: Mock<(message?: string) => Promise<void>>
  editMessageText: Mock<(text: string, payload?: CoachReplyPayload) => Promise<void>>
  editMessageReplyMarkup: Mock<(payload: { inline_keyboard: [] }) => Promise<void>>
  callbackQuery?: { data: string }
  match?: readonly string[]
}

type RegisteredHandler = (ctx: CoachTestContext) => Promise<unknown> | unknown
type BotMatcher = string | RegExp
type CoachBotMock = {
  use: Mock<(handler: RegisteredHandler) => void>
  start: Mock<(handler: RegisteredHandler) => void>
  command: Mock<(command: BotMatcher, handler: RegisteredHandler) => void>
  hears: Mock<(matcher: BotMatcher, handler: RegisteredHandler) => void>
  action: Mock<(matcher: BotMatcher, handler: RegisteredHandler) => void>
}

let coachBotContent: typeof import('../../../../../src/bot/content/coachBot.content.js').coachBotContent
let registerCoachBotHandlers: typeof import('../../../../../src/bot/handlers/coach/register.js').registerCoachBotHandlers
let formatCoachWeeklyDiaryMessage: typeof import('../../../../../src/bot/handlers/coach/menu.js').formatCoachWeeklyDiaryMessage
let resetCoachWeeklyDigestDedupeForTests: typeof import('../../../../../src/bot/handlers/coach/menu.js').resetCoachWeeklyDigestDedupeForTests

function createTelegramBotMock(): CoachBotMock {
  return {
    use: vi.fn<(handler: RegisteredHandler) => void>(),
    start: vi.fn<(handler: RegisteredHandler) => void>(),
    command: vi.fn<(command: BotMatcher, handler: RegisteredHandler) => void>(),
    hears: vi.fn<(matcher: BotMatcher, handler: RegisteredHandler) => void>(),
    action: vi.fn<(matcher: BotMatcher, handler: RegisteredHandler) => void>(),
  }
}

function createCoachCtx(): CoachTestContext {
  return {
    chat: { id: 42, type: 'private' },
    from: { id: 99, first_name: 'Vira' },
    reply: vi.fn<(text: string, payload?: CoachReplyPayload) => Promise<void>>(async () => undefined),
    telegram: { deleteMessage: vi.fn<(chatId: number, messageId: number) => Promise<void>>(async () => undefined) },
    answerCbQuery: vi.fn<(message?: string) => Promise<void>>(async () => undefined),
    editMessageText: vi.fn<(text: string, payload?: CoachReplyPayload) => Promise<void>>(async () => undefined),
    editMessageReplyMarkup: vi.fn<(payload: { inline_keyboard: [] }) => Promise<void>>(async () => undefined),
  }
}

function getReplyCall(ctx: CoachTestContext, index: number): { text: string; payload: CoachReplyPayload } {
  const call = ctx.reply.mock.calls[index]
  if (!call) throw new Error(`Missing reply call at index ${index}`)
  const [text, payload] = call
  if (!payload) throw new Error(`Missing reply payload at index ${index}`)
  return { text, payload }
}

function getInlineKeyboard(payload: CoachReplyPayload): InlineKeyboardButton[][] {
  const keyboard = payload.reply_markup?.inline_keyboard
  if (!keyboard) throw new Error('Missing inline keyboard')
  return keyboard
}

describe('registerCoachBotHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.COACH_TELEGRAM_ID
    delete process.env.TEST_COACH_MENTOR_TELEGRAM_ID
    process.env.NODE_ENV = 'test'
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'EXPERT',
      activeRole: 'EXPERT',
      id: 'coach-user-id',
      expertId: null,
    } as never)
    vi.mocked(prisma.zoomSession.findFirst).mockResolvedValue(null as never)
    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue(null as never)
    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue(null as never)
    vi.mocked(prisma.wayForPayCapture.findUnique).mockResolvedValue(null as never)
    vi.mocked(prisma.paymentLog.findUnique).mockResolvedValue(null as never)
    vi.mocked(prisma.productSubscription.findFirst).mockResolvedValue(null as never)
    vi.mocked(activateProductSubscription).mockResolvedValue({ success: true } as never)
    vi.mocked(processEcosystemPayment).mockResolvedValue({ status: 'approved' } as never)
    vi.mocked(sendAbTestBlock12Welcome).mockResolvedValue(undefined as never)
    vi.mocked(sendFocusPaymentSuccessTelegramMessageByOrder).mockResolvedValue(true as never)
    vi.mocked(notifyUserFocusPaymentIssueDenied).mockResolvedValue(true as never)
    vi.mocked(sendTrialZoomPaymentSuccessTelegramMessage).mockResolvedValue(true as never)
    mockEnqueueRuntimeOutboxItem.mockResolvedValue({ duplicate: false, dedupeKey: 'payment-issue-test' })
    mockWithRuntimeAdvisoryLock.mockImplementation(async (_input: unknown, task: () => Promise<unknown>) => ({
      acquired: true,
      value: await task(),
    }))
    vi.mocked(getCoachWeeklyDiary).mockResolvedValue({
      week: {
        from: '2026-09-07T00:00:00.000Z',
        to: '2026-09-13T20:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: [],
    })
  })

  beforeEach(async () => {
    ;({ coachBotContent } = await import('../../../../../src/bot/content/coachBot.content.js'))
    ;({ registerCoachBotHandlers } = await import('../../../../../src/bot/handlers/coach/register.js'))
    ;({
      formatCoachWeeklyDiaryMessage,
      resetCoachWeeklyDigestDedupeForTests,
    } = await import('../../../../../src/bot/handlers/coach/menu.js'))
    resetCoachWeeklyDigestDedupeForTests()
  })

  it('does not register the WEB map reply callback on the coach bot', () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    expect(telegramBot.action.mock.calls.some(([pattern]) => pattern instanceof RegExp && pattern.test('wmr:abcdefghijklmnopqrstuv'))).toBe(false)
  })

  it('renders a compact weekly summary without exposing the full schedule', () => {
    const session = (id: string, scheduledAt: string) => ({
      id,
      scheduledAt,
      topic: 'Індивідуальна сесія',
      status: 'SCHEDULED',
      type: 'individual',
      attendeesCount: 0,
      remainingSlots: 1,
      participantNames: [],
      challengerName: null,
      opponentName: null,
      challengerId: null,
      opponentId: null,
      winnerId: null,
      goalA: null,
      goalB: null,
      progressA: 0,
      progressB: 0,
      battleStatus: null,
      questionPreviews: [],
    })
    const text = formatCoachWeeklyDiaryMessage({
      week: {
        from: '2026-09-07T00:00:00.000Z',
        to: '2026-09-13T20:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: [
        session('free-first', '2026-09-08T10:00:00.000Z'),
        session('free-second', '2026-09-08T11:00:00.000Z'),
        session('free-future', '2026-09-09T10:00:00.000Z'),
        session('awaiting-first', '2026-09-08T12:00:00.000Z'),
        session('awaiting-second', '2026-09-09T11:00:00.000Z'),
        session('awaiting-third', '2026-09-10T11:00:00.000Z'),
        session('scheduled', '2026-09-09T16:00:00.000Z'),
      ],
    } as never, 'Vira', new Date('2026-09-08T09:00:00.000Z'), new Map([
      ['scheduled', { status: 'PAID' as const, participantName: 'Vira' }],
      ['awaiting-first', { status: 'APPROVED_PENDING_PAYMENT' as const, participantName: 'Vira' }],
      ['awaiting-second', { status: 'APPROVED_PENDING_PAYMENT' as const, participantName: 'Oksana' }],
      ['awaiting-third', { status: 'APPROVED_PENDING_PAYMENT' as const, participantName: 'Marta' }],
    ]), new Set(['free-first', 'free-second', 'free-future']))

    expect(text).toContain('7 сесій · 1 оплачені · 3 очікують оплати · 3 вільні для запису')
    expect(text).toMatch(/<b>СЬОГОДНІ<\/b>\s+13:00 · Вільний слот\s+14:00 · Вільний слот/)
    expect(text).not.toContain('<b>ПОТРЕБУЄ УВАГИ')
    expect(text).not.toContain('Marta')
    expect(text).not.toContain('free-future')
    expect(text).not.toContain('Оплату не підтверджено')
    expect(text).not.toContain('Клієнт: —')
    expect(text).not.toContain('<b>Разом:')
  })

  it('counts only resolver-confirmed future individual inventory as bookable', () => {
    const diary = {
      week: {
        from: '2026-09-07T00:00:00.000Z',
        to: '2026-09-13T20:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: [
        {
          id: 'past-free', scheduledAt: '2026-09-07T10:00:00.000Z', topic: 'Індивідуальна сесія', status: 'SCHEDULED', type: 'individual',
          attendeesCount: 0, remainingSlots: 1, participantNames: [], challengerName: null, opponentName: null, challengerId: null, opponentId: null, winnerId: null, goalA: null, goalB: null, progressA: 0, progressB: 0, battleStatus: null, questionPreviews: [],
        },
        {
          id: 'future-blocked', scheduledAt: '2026-09-09T10:00:00.000Z', topic: 'Індивідуальна сесія', status: 'SCHEDULED', type: 'individual',
          attendeesCount: 0, remainingSlots: 1, participantNames: [], challengerName: null, opponentName: null, challengerId: null, opponentId: null, winnerId: null, goalA: null, goalB: null, progressA: 0, progressB: 0, battleStatus: null, questionPreviews: [],
        },
        {
          id: 'future-bookable', scheduledAt: '2026-09-10T10:00:00.000Z', topic: 'Індивідуальна сесія', status: 'SCHEDULED', type: 'individual',
          attendeesCount: 0, remainingSlots: 1, participantNames: [], challengerName: null, opponentName: null, challengerId: null, opponentId: null, winnerId: null, goalA: null, goalB: null, progressA: 0, progressB: 0, battleStatus: null, questionPreviews: [],
        },
      ],
    } as never

    const text = formatCoachWeeklyDiaryMessage(
      diary,
      'Vira',
      new Date('2026-09-08T09:00:00.000Z'),
      new Map(),
      new Set(['future-bookable']),
    )

    expect(text).toContain('3 сесії · 0 оплачені · 0 очікують оплати · 1 вільні для запису')
  })

  it('uses the Ukrainian missing-name fallback for a commerce-linked individual session', () => {
    const text = formatCoachWeeklyDiaryMessage({
      week: {
        from: '2026-09-07T00:00:00.000Z',
        to: '2026-09-13T20:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: [{
        id: 'missing-client-name', scheduledAt: '2026-09-08T12:00:00.000Z',
        topic: 'Індивідуальна сесія', status: 'SCHEDULED', type: 'individual',
        attendeesCount: 0, remainingSlots: 1, participantNames: [], challengerName: null,
        opponentName: null, challengerId: null, opponentId: null, winnerId: null,
        goalA: null, goalB: null, progressA: 0, progressB: 0, battleStatus: null,
        questionPreviews: [],
      }],
    } as never, 'Vira', new Date('2026-09-08T09:00:00.000Z'), new Map([
      ['missing-client-name', { status: 'APPROVED_PENDING_PAYMENT' as const, participantName: null }],
    ]))

    expect(text).toContain('Ім&#39;я не вказано')
    expect(text).not.toContain(' · — · ')
  })

  it('renders weekly operational diary on /start without generic filler or duplicate reads', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-08T12:00:00.000Z'))
    vi.mocked(getCoachWeeklyDiary).mockResolvedValue({
      week: {
        from: '2026-09-07T00:00:00.000Z',
        to: '2026-09-13T20:59:59.999Z',
        timezone: 'Europe/Kyiv',
      },
      sessions: [
        {
          id: 'monday-group',
          scheduledAt: '2026-09-07T15:00:00.000Z',
          topic: 'Фокус',
          status: 'COMPLETED',
          type: 'group_practice',
          attendeesCount: 12,
          remainingSlots: 38,
          participantNames: [],
          challengerName: null,
          opponentName: null,
          challengerId: null,
          opponentId: null,
          winnerId: null,
          goalA: null,
          goalB: null,
          progressA: 0,
          progressB: 0,
          battleStatus: null,
          questionPreviews: [],
        },
        {
          id: 'today-individual',
          scheduledAt: '2026-09-08T16:00:00.000Z',
          topic: 'Індивідуальна',
          status: 'SCHEDULED',
          type: 'individual',
          attendeesCount: 1,
          remainingSlots: 0,
          participantNames: ['V3'],
          challengerName: null,
          opponentName: null,
          challengerId: null,
          opponentId: null,
          winnerId: null,
          goalA: null,
          goalB: null,
          progressA: 0,
          progressB: 0,
          battleStatus: null,
          questionPreviews: ['Я готова до змін!'],
        },
        {
          id: 'today-battle',
          scheduledAt: '2026-09-08T17:00:00.000Z',
          topic: 'Перші конвертації',
          status: 'ACTIVE',
          type: 'battle_review',
          attendeesCount: 2,
          remainingSlots: 0,
          participantNames: ['Vira', 'V3'],
          challengerName: 'Vira',
          opponentName: 'V3',
          challengerId: 'coach-user-id',
          opponentId: 'user-v3',
          winnerId: null,
          goalA: 'Перші конвертації',
          goalB: null,
          progressA: 7,
          progressB: 5,
          battleStatus: 'active',
          questionPreviews: [],
        },
        {
          id: 'thursday-group',
          scheduledAt: '2026-09-10T14:00:00.000Z',
          topic: 'Щотижнева сесія балансу',
          status: 'COMPLETED',
          type: 'battle_review',
          attendeesCount: 2,
          remainingSlots: 0,
          participantNames: ['Vira', 'V3'],
          challengerName: 'Vira',
          opponentName: 'V3',
          challengerId: 'coach-user-id',
          opponentId: 'user-v3',
          winnerId: null,
          goalA: null,
          goalB: null,
          progressA: 0,
          progressB: 0,
          battleStatus: 'completed',
          questionPreviews: [],
        },
      ],
    })
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    expect(ctx.reply).toHaveBeenNthCalledWith(1, '\u2060', {
      parse_mode: 'HTML',
      reply_markup: { remove_keyboard: true },
    })
    const { text, payload } = getReplyCall(ctx, 1)
    const keyboard = getInlineKeyboard(payload)
    expect(text).toContain('Вітаю, Vira! 👋')
    expect(text).toContain('<b>ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ</b>')
    expect(text).toContain('07.09–13.09')
    expect(text).toContain('4 сесії · 0 оплачені · 0 очікують оплати · 0 вільні')
    expect(text).toMatch(/<b>СЬОГОДНІ<\/b>\s+19:00 · V3 · Потребує дії\s+20:00 · Vira vs V3 · Підтверджена/)
    expect(text).not.toContain('Групова практика «Фокус»')
    expect(text).not.toContain('<b>ЧТ 10.09</b>')
    expect(text).not.toContain('<b>Разом:')
    expect(text).not.toContain(coachBotContent.start.upcomingTitle)
    expect(text).not.toContain(coachBotContent.start.subtitle)

    expect(text).not.toContain('Статус: ')
    expect(keyboard).toEqual([
      [
        expect.objectContaining({ text: 'ZOOM КАЛЕНДАР' }),
      ],
      [
        expect.objectContaining({ text: 'СПОВІЩЕННЯ' }),
      ],
      [
        expect.objectContaining({ text: 'УЧАСНИКИ' }),
        expect.objectContaining({ text: 'BATTLE' }),
      ],
      [
        expect.objectContaining({ text: 'АНАЛІТИКА' }),
        expect.objectContaining({ text: 'ЩЕ' }),
      ],
    ])
    expect(payload.reply_markup).not.toHaveProperty('keyboard')
    expect(keyboard.flat().map((button) => button.text)).toEqual([
      'ZOOM КАЛЕНДАР',
      'СПОВІЩЕННЯ',
      'УЧАСНИКИ',
      'BATTLE',
      'АНАЛІТИКА',
      'ЩЕ',
    ])
    expect(keyboard.flat().map((button) => button.web_app?.url)).toEqual([
      'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token&zoomRole=coach',
      'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token&zoomRole=coach#notifications',
      'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token&zoomRole=coach#participants',
      'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token&zoomRole=coach#battle',
      'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token&zoomRole=coach#analytics',
      'https://miniapp.example/miniapp/zoom-calendar?dl=coach-zoom-token&zoomRole=coach#more',
    ])
    expect(generateCoachZoomWebDeepLink).toHaveBeenCalledWith('coach-user-id')
    expect(getCoachWeeklyDiary).toHaveBeenCalledTimes(1)
    expect(getCoachWeeklyDiary).toHaveBeenCalledWith({
      userId: 'coach-user-id',
      expertId: 'coach-user-id',
    })

    const flat = JSON.stringify(keyboard)
    expect(flat).not.toContain('Продовжити')
    expect(flat).not.toContain('План дня')
    expect(flat).not.toContain('ФОКУС')
    expect(flat).not.toContain(coachBotContent.menu.settings)
    vi.useRealTimers()
  })

  it('renders an empty-week summary without fake day rows', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-08T12:00:00.000Z'))
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    const { text } = getReplyCall(ctx, 1)
    expect(text).toContain('Вітаю, Vira! 👋')
    expect(text).toContain('<b>ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ</b>')
    expect(text).toContain('07.09–13.09')
    expect(text).toContain('0 сесій · 0 оплачені · 0 очікують оплати · 0 вільні')
    expect(text).toMatch(/<b>СЬОГОДНІ<\/b>\s+Сьогодні сесій немає\./)
    expect(text).not.toContain('<b>Разом:')
    expect(JSON.stringify(getInlineKeyboard(getReplyCall(ctx, 1).payload))).not.toContain('РОЗГЛЯНУТИ ЗАЯВКУ')
    expect(getCoachWeeklyDiary).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it.each([0, 1, 2, 3, 4])('separates %i attention item(s) from the main coach digest', async (count) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-08T12:00:00.000Z'))
    try {
      const statuses = ['REQUESTED', 'APPROVED_PENDING_PAYMENT', 'EXPIRED', 'REQUESTED'] as const
      vi.mocked(getCoachWeeklyDiary).mockResolvedValue({
        week: { from: '2026-09-07T00:00:00.000Z', to: '2026-09-13T20:59:59.999Z', timezone: 'Europe/Kyiv' },
        sessions: statuses.slice(0, count).map((_, index) => ({
          id: `attention-session-${index}`, scheduledAt: `2026-09-09T${String(14 + index).padStart(2, '0')}:00:00.000Z`, topic: 'Індивідуальна сесія',
          status: 'SCHEDULED', type: 'individual', attendeesCount: 0, remainingSlots: 1,
          participantNames: [], challengerName: null, opponentName: null, challengerId: null, opponentId: null,
          winnerId: null, goalA: null, goalB: null, progressA: 0, progressB: 0, battleStatus: null, questionPreviews: [],
        })),
      } as never)
      vi.mocked(getCalendarRequests).mockResolvedValue(statuses.slice(0, count).map((status, index) => ({
        id: `attention-request-${index}`, zoomSessionId: `attention-session-${index}`, requesterUserId: `attention-user-${index}`, status,
      })) as never)
      vi.mocked(prisma.user.findMany).mockResolvedValue(statuses.slice(0, count).map((_, index) => ({
        id: `attention-user-${index}`, firstName: `Учасниця ${index + 1}`, lastName: null, email: null,
      })) as never)
      const telegramBot = createTelegramBotMock()
      registerCoachBotHandlers(telegramBot as never)
      const ctx = createCoachCtx()
      await (telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler)(ctx)

      expect(ctx.reply).toHaveBeenCalledTimes(count === 0 ? 2 : 3)
      const main = getReplyCall(ctx, 1)
      expect(main.text).not.toContain('<b>ПОТРЕБУЄ УВАГИ')
      expect(getInlineKeyboard(main.payload).flat().map((button) => button.text)).toEqual([
        'ZOOM КАЛЕНДАР', 'СПОВІЩЕННЯ', 'УЧАСНИКИ', 'BATTLE', 'АНАЛІТИКА', 'ЩЕ',
      ])
      if (count === 0) return

      const attention = getReplyCall(ctx, 2)
      const visibleCount = Math.min(count, 3)
      const statusLabels = ['Очікує рішення коуча', 'Очікує оплати', 'Час оплати вичерпано', 'Очікує рішення коуча']
      expect(attention.text).toContain(`<b>ПОТРЕБУЄ УВАГИ · ${count}</b>`)
      for (let index = 0; index < visibleCount; index += 1) {
        expect(attention.text).toContain(`${index + 1}. 09.09 ${String(17 + index).padStart(2, '0')}:00 · Учасниця ${index + 1}`)
        expect(attention.text).toContain(statusLabels[index])
      }
      expect(attention.text).not.toContain(`4. 09.09 20:00 · Учасниця 4`)
      const attentionButtons = getInlineKeyboard(attention.payload).flat()
      expect(attentionButtons.filter((button) => button.text.startsWith('ВІДКРИТИ ') && button.text !== 'ВІДКРИТИ КАЛЕНДАР').map((button) => button.text)).toEqual(
        Array.from({ length: visibleCount }, (_, index) => `ВІДКРИТИ ${index + 1} · 09.09 ${String(17 + index).padStart(2, '0')}:00`),
      )
      expect(attentionButtons.some((button) => button.text === 'ВІДКРИТИ КАЛЕНДАР')).toBe(count === 4)
      expect(attentionButtons.every((button) => !button.callback_data)).toBe(true)
      const attentionUrls = attentionButtons.map((button) => new URL(button.web_app?.url ?? ''))
      attentionUrls.slice(0, visibleCount).forEach((url, index) => {
        expect(url.pathname).toBe('/miniapp/zoom-calendar')
        expect(url.searchParams.get('sessionId')).toBe(`attention-session-${index}`)
        expect(url.searchParams.get('scheduledAt')).toBe(`2026-09-09T${String(14 + index).padStart(2, '0')}:00:00.000Z`)
      })
      if (count === 4) {
        const genericCalendar = attentionUrls.at(-1)
        expect(genericCalendar?.searchParams.get('sessionId')).toBeNull()
        expect(genericCalendar?.searchParams.get('scheduledAt')).toBeNull()
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the existing payment-reminder callback protected and stale-safe', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const callback = telegramBot.action.mock.calls.find(([pattern]) =>
      pattern instanceof RegExp && pattern.test('coach:payrem:request-pay-1'))?.[1] as RegisteredHandler

    expect(callback).toBeTypeOf('function')
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'EXPERT', activeRole: 'EXPERT', id: 'coach-user-id', expertId: 'expert-1',
    } as never)
    vi.mocked(sendCoachRequestedPaymentReminder).mockResolvedValueOnce('unavailable')
    const staleCtx = { ...createCoachCtx(), match: ['coach:payrem:request-pay-1', 'request-pay-1'] }

    await callback(staleCtx)

    expect(sendCoachRequestedPaymentReminder).toHaveBeenCalledWith({ requestId: 'request-pay-1', expertId: 'expert-1' })
    expect(staleCtx.answerCbQuery).toHaveBeenCalledWith('Оплата або слот уже неактивні')

    vi.mocked(sendCoachRequestedPaymentReminder).mockClear()
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'USER', activeRole: 'USER', id: 'other-user', expertId: null,
    } as never)
    const unauthorizedCtx = { ...createCoachCtx(), match: ['coach:payrem:request-pay-1', 'request-pay-1'] }

    await callback(unauthorizedCtx)

    expect(sendCoachRequestedPaymentReminder).not.toHaveBeenCalled()
    expect(unauthorizedCtx.answerCbQuery).toHaveBeenCalledWith('Немає доступу')
  })

  it('lets a super admin or staff of the same expert decide on an individual ticket and updates the card', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const data = `czi:r:${'a'.repeat(22)}`
    const callback = telegramBot.action.mock.calls.find(([pattern]) =>
      pattern instanceof RegExp && pattern.test(data))?.[1] as RegisteredHandler
    vi.mocked(resolveCoachIndividualTicket).mockResolvedValue({ requestId: 'request-1', expertId: 'expert-1' })
    const press = async (role: string, expertId: string | null) => {
      vi.mocked(rejectRequest).mockClear()
      vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: `${role}-id`, role, activeRole: role, expertId } as never)
      const ctx = { ...createCoachCtx(), callbackQuery: { data }, editMessageText: vi.fn(async () => true) }
      await callback(ctx as never)
      return ctx
    }

    for (const [role, expertId] of [['SUPERADMIN', null], ['EXPERT', 'expert-1']] as const) {
      const ctx = await press(role, expertId)
      expect(rejectRequest).toHaveBeenCalledWith('request-1', 'expert-1')
      expect(ctx.editMessageText).toHaveBeenCalledWith('card:rejected', expect.objectContaining({ reply_markup: { inline_keyboard: [] } }))
    }

    const foreign = await press('EXPERT', 'expert-2')
    expect(rejectRequest).not.toHaveBeenCalled()
    expect(foreign.answerCbQuery).toHaveBeenCalledWith('Цей запит веде інший коуч.', { show_alert: true })
  })

  it('opens agents menu with authenticated deeplink to admin studio agents tab', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const hearsCall = telegramBot.hears.mock.calls.find(([matcher]) =>
      matcher instanceof RegExp && matcher.test(coachBotContent.menu.agents),
    )
    const handler = hearsCall?.[1] as RegisteredHandler
    const ctx = createCoachCtx()

    await handler(ctx)

    expect(generateCoachAgentsWebDeepLink).toHaveBeenCalledWith('coach-user-id')

    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining(coachBotContent.system.agentsTitle),
      expect.objectContaining({
        reply_markup: expect.objectContaining({
          inline_keyboard: [[expect.objectContaining({
            text: coachBotContent.system.agentsCta,
            web_app: expect.objectContaining({
              url: 'https://miniapp.example/app/dashboard/admin/studio?tab=agents&item=agents.overview&dl=coach-agents-token',
            }),
          })]],
        }),
      }),
    )
  })

  it('does not register the old text-only calendar menu mediator', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const hearsCall = telegramBot.hears.mock.calls.find(([matcher]) =>
      matcher instanceof RegExp && matcher.test(coachBotContent.menu.calendar),
    )

    expect(hearsCall).toBeUndefined()
  })

  it('allows configured coach telegram id even when DB role lookup is absent', async () => {
    process.env.COACH_TELEGRAM_ID = '99'
    vi.mocked(prisma.user.findFirst)
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    expect(ctx.reply).toHaveBeenCalledTimes(2)
    expect(getReplyCall(ctx, 1).text).toContain('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ')
  })

  it('shows the compact more entry for SUPERADMIN', async () => {
    vi.mocked(prisma.user.findFirst)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    const { payload } = getReplyCall(ctx, 1)
    expect(JSON.stringify(getInlineKeyboard(payload))).toContain(
      'ЩЕ'
    )
    expect(JSON.stringify(getInlineKeyboard(payload))).not.toContain(
      coachBotContent.menu.settings
    )
  })

  it('registers superadmin settings back callback and returns to the coach workspace', async () => {
    vi.mocked(prisma.user.findFirst)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'SUPERADMIN',
        id: 'coach-superadmin-id',
        expertId: null,
      } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const [, callbackHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => matcher === 'coach:settings:back'
    ) as [string, RegisteredHandler]
    const ctx = createCoachCtx()

    await callbackHandler(ctx)

    expect(ctx.answerCbQuery).toHaveBeenCalledTimes(1)
    expect(ctx.reply).toHaveBeenCalledWith(
        expect.stringContaining('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ'),
      expect.objectContaining({
        reply_markup: expect.objectContaining({
          inline_keyboard: expect.any(Array),
        }),
      }),
    )
  })

  it('keeps coach callback namespace separate from user callbacks', () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const actionMatchers = telegramBot.action.mock.calls.map(([matcher]) => String(matcher))
    expect(actionMatchers.some((matcher) => matcher.includes('coach:'))).toBe(true)
    expect(actionMatchers.some((matcher) => matcher.includes('user:'))).toBe(false)
  })

  it('routes USER test persona through the existing user /start owner', async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'SUPERADMIN',
      activeRole: 'USER',
      id: 'coach-user-id',
      expertId: null,
    } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    expect(handleStart).toHaveBeenCalledWith(ctx)
    expect(ctx.reply).toHaveBeenNthCalledWith(1, '\u2060', {
      parse_mode: 'HTML',
      reply_markup: {
        remove_keyboard: true,
      },
    })
    expect(ctx.reply).toHaveBeenNthCalledWith(2, 'user-flow')
  })

  it('keeps ADMIN test persona inside coach workspace without superadmin settings', async () => {
    vi.mocked(prisma.user.findFirst)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'ADMIN',
        id: 'coach-admin-id',
        expertId: null,
      } as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'ADMIN',
        id: 'coach-admin-id',
        expertId: null,
      } as never)
      .mockResolvedValueOnce({
        role: 'SUPERADMIN',
        activeRole: 'ADMIN',
        id: 'coach-admin-id',
        expertId: null,
      } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    const { payload } = getReplyCall(ctx, 1)
    const keyboard = JSON.stringify(getInlineKeyboard(payload))
    expect(keyboard).not.toContain(coachBotContent.menu.settings)
    expect(getReplyCall(ctx, 1).text).toContain('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ')
  })

  it('shows test-role menu in dev and switches the active persona', async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'SUPERADMIN',
      activeRole: 'EXPERT',
      id: 'coach-user-id',
      expertId: null,
    } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const hearsCall = telegramBot.hears.mock.calls.find(([matcher]) =>
      matcher instanceof RegExp && matcher.test('/test-role'),
    )
    const commandHandler = hearsCall?.[1] as RegisteredHandler
    const ctx = createCoachCtx()

    await commandHandler(ctx)

    expect(ctx.reply).toHaveBeenCalledWith(
      'Test role: EXPERT',
      expect.objectContaining({
        reply_markup: expect.objectContaining({
          inline_keyboard: expect.arrayContaining([
            expect.arrayContaining([
              expect.objectContaining({ text: 'USER', callback_data: 'coach:test-role:USER' }),
              expect.objectContaining({ text: 'EXPERT', callback_data: 'coach:test-role:EXPERT' }),
            ]),
          ]),
        }),
      }),
    )

    const [, actionHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^coach:test-role:(USER|EXPERT|ADMIN|SUPERADMIN)$/u'
    ) as [unknown, RegisteredHandler]
    const callbackCtx = {
      ...createCoachCtx(),
      match: ['coach:test-role:SUPERADMIN', 'SUPERADMIN'],
    }

    await actionHandler(callbackCtx)

    expect(switchLocalTestPersona).toHaveBeenCalledWith({
      telegramId: '99',
      testRole: 'SUPERADMIN',
    })
    expect(callbackCtx.answerCbQuery).toHaveBeenCalledWith('Активна роль: SUPERADMIN')
  })

  it('keeps /test-role available for persisted SUPERADMIN even when activeRole is USER', async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'SUPERADMIN',
      activeRole: 'USER',
      id: 'coach-user-id',
      expertId: null,
    } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const hearsCall = telegramBot.hears.mock.calls.find(([matcher]) =>
      matcher instanceof RegExp && matcher.test('/test-role'),
    )
    const commandHandler = hearsCall?.[1] as RegisteredHandler
    const ctx = createCoachCtx()

    await commandHandler(ctx)

    expect(ctx.reply).toHaveBeenCalledWith(
      'Test role: USER',
      expect.objectContaining({
        reply_markup: expect.objectContaining({
          inline_keyboard: expect.any(Array),
        }),
      }),
    )
  })

  it('denies /test-role for persisted ADMIN even in dev', async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      role: 'ADMIN',
      activeRole: 'ADMIN',
      id: 'coach-admin-id',
      expertId: null,
    } as never)

    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    const hearsCall = telegramBot.hears.mock.calls.find(([matcher]) =>
      matcher instanceof RegExp && matcher.test('/test-role'),
    )
    const commandHandler = hearsCall?.[1] as RegisteredHandler
    const ctx = createCoachCtx()

    await commandHandler(ctx)

    expect(ctx.reply).toHaveBeenCalledWith(
      'Тестова роль недоступна для цього акаунта.',
      expect.objectContaining({ parse_mode: 'HTML' }),
    )
  })

  it('does not register /test-role in production runtime', async () => {
    process.env.NODE_ENV = 'production'
    vi.resetModules()

    const { registerCoachBotHandlers: registerCoachBotHandlersProd } = await import('../../../../../src/bot/handlers/coach/register.js')
    const telegramBot = createTelegramBotMock()

    registerCoachBotHandlersProd(telegramBot as never)

    expect(
      telegramBot.hears.mock.calls.some(([matcher]) =>
        matcher instanceof RegExp && matcher.test('/test-role'),
      )
    ).toBe(false)
    expect(
      telegramBot.action.mock.calls.some(([matcher]) =>
        String(matcher) === '/^coach:test-role:(USER|EXPERT|ADMIN|SUPERADMIN)$/u',
      )
    ).toBe(false)
  })

  it('grants focus from the current token-based OPS callback', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-1',
      orderReference: 'focus_order_1',
    } as never)

    const [, grantHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:grant_focus:/'
    ) as [unknown, RegisteredHandler]

    const ctx = {
      ...createCoachCtx(),
      callbackQuery: { data: 'admin:grant_focus:checkout-token-1' },
    }

    await grantHandler(ctx)

    expect(prisma.checkoutSession.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { token: 'checkout-token-1' },
      select: expect.objectContaining({
        userId: true,
        orderReference: true,
      }),
    }))
    expect(activateProductSubscription).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'user-1',
      orderReference: 'focus_order_1',
      source: 'coach_manual',
    }))
    expect(sendFocusPaymentSuccessTelegramMessageByOrder).toHaveBeenCalledWith({
      userId: 'user-1',
      orderReference: 'focus_order_1',
    })
    expect(ctx.answerCbQuery).toHaveBeenCalledTimes(1)
  })

  it('does not resend focus success message when access is already active', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-1',
      orderReference: 'focus_order_1',
    } as never)
    vi.mocked(activateProductSubscription).mockResolvedValue({
      success: true,
      message: 'already_active',
    } as never)

    const [, grantHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:grant_focus:/'
    ) as [unknown, RegisteredHandler]

    const ctx = {
      ...createCoachCtx(),
      callbackQuery: { data: 'admin:grant_focus:checkout-token-1' },
    }

    await grantHandler(ctx)

    expect(sendFocusPaymentSuccessTelegramMessageByOrder).not.toHaveBeenCalled()
    expect(ctx.answerCbQuery).toHaveBeenCalledTimes(1)
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining('Доступ до ФОКУСУ вже був активний.'),
      expect.objectContaining({ parse_mode: 'HTML' }),
    )
  })

  it('grants focus from the legacy userId/orderReference OPS callback', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue({
      userId: 'legacy-user',
      orderReference: 'focus_legacy_order',
    } as never)

    const [, grantHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:grant_focus:/'
    ) as [unknown, RegisteredHandler]

    const ctx = {
      ...createCoachCtx(),
      callbackQuery: { data: 'admin:grant_focus:legacy-user:focus_legacy_order' },
    }

    await grantHandler(ctx)

    expect(prisma.checkoutSession.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        userId: 'legacy-user',
        orderReference: 'focus_legacy_order',
      },
      select: expect.objectContaining({
        userId: true,
        orderReference: true,
      }),
    }))
    expect(activateProductSubscription).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'legacy-user',
      orderReference: 'focus_legacy_order',
      source: 'coach_manual',
    }))
  })

  it('resolves a confirmed Focus payment without changing access or notifying the user', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-paid',
      orderReference: 'focus_paid_order',
      productCode: 'focus',
      amount: 1500,
      currency: 'UAH',
    } as never)
    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue({
      id: 'checkout-paid',
      userId: 'user-paid',
      orderReference: 'focus_paid_order',
      productCode: 'focus',
      amount: 1500,
      currency: 'UAH',
    } as never)
    vi.mocked(prisma.paymentLog.findUnique).mockResolvedValue({
      userId: 'user-paid',
      status: 'SUCCESS',
      processedAt: new Date(),
    } as never)

    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]

    const ctx = {
      ...createCoachCtx(),
      callbackQuery: { data: 'admin:deny_focus:checkout-paid-token' },
    }

    await denyHandler(ctx)

    expect(activateProductSubscription).not.toHaveBeenCalled()
    expect(notifyUserFocusPaymentIssueDenied).not.toHaveBeenCalled()
    expect(ctx.editMessageText).toHaveBeenCalledWith(
      '✅ Оплата підтверджена. Доступ не змінювали.',
      { reply_markup: { inline_keyboard: [] } },
    )
    expect(ctx.answerCbQuery).toHaveBeenCalledWith('Оплату підтверджено')
  })

  it('treats a signed, matching WayForPay capture as confirmed payment evidence', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-capture', orderReference: 'focus_capture_order', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue({
      id: 'checkout-capture', userId: 'user-capture', orderReference: 'focus_capture_order', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(prisma.wayForPayCapture.findUnique).mockResolvedValue({
      providerStatus: 'Approved', signedAmount: 1500, currency: 'UAH',
    } as never)
    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]
    const ctx = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:checkout-capture-token' } }

    await denyHandler(ctx)

    expect(notifyUserFocusPaymentIssueDenied).not.toHaveBeenCalled()
    expect(ctx.editMessageText).toHaveBeenCalledWith(
      '✅ Оплата підтверджена. Доступ не змінювали.',
      { reply_markup: { inline_keyboard: [] } },
    )
  })

  it('reports an unconfirmed Focus payment, notifies the user once, and keeps the payment state unchanged', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-unconfirmed', orderReference: 'focus_unconfirmed_order', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue({
      id: 'checkout-unconfirmed', userId: 'user-unconfirmed', orderReference: 'focus_unconfirmed_order', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(notifyUserFocusPaymentIssueDenied).mockResolvedValue(true as never)
    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]
    const ctx = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:checkout-unconfirmed-token' } }

    await denyHandler(ctx)

    expect(notifyUserFocusPaymentIssueDenied).toHaveBeenCalledWith('user-unconfirmed')
    expect(activateProductSubscription).not.toHaveBeenCalled()
    expect(ctx.editMessageText).toHaveBeenCalledWith(
      expect.stringContaining('Користувача повідомлено; стан доступу не змінювали.'),
      { reply_markup: { inline_keyboard: [] } },
    )
  })

  it('rejects an unauthorized OPS actor before resolving the payment', async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null as never)
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]
    const ctx = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:checkout-token' } }

    await denyHandler(ctx)

    expect(ctx.answerCbQuery).toHaveBeenCalledWith('Немає доступу')
    expect(prisma.checkoutSession.findUnique).not.toHaveBeenCalled()
  })

  it('resolves a stale callback visibly without changing payment state or notifying the user', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]
    const ctx = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:missing-token' } }

    await denyHandler(ctx)

    expect(notifyUserFocusPaymentIssueDenied).not.toHaveBeenCalled()
    expect(activateProductSubscription).not.toHaveBeenCalled()
    expect(ctx.editMessageText).toHaveBeenCalledWith(
      '⚠️ Checkout не знайдено або вже недійсний. Стан доступу не змінювали.',
      { reply_markup: { inline_keyboard: [] } },
    )
  })

  it('makes repeated or concurrent callbacks idempotent by the canonical checkout identity', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-repeat', orderReference: 'focus_repeat_order', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue({
      id: 'checkout-repeat', userId: 'user-repeat', orderReference: 'focus_repeat_order', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    mockEnqueueRuntimeOutboxItem.mockResolvedValueOnce({ duplicate: false, dedupeKey: 'first' })
    mockWithRuntimeAdvisoryLock
      .mockImplementationOnce(async (_input: unknown, task: () => Promise<unknown>) => ({
        acquired: true,
        value: await task(),
      }))
      .mockResolvedValueOnce({ acquired: false, value: null })
    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]
    const first = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:checkout-repeat-token' } }
    const second = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:checkout-repeat-token' } }

    await Promise.all([denyHandler(first), denyHandler(second)])

    expect(notifyUserFocusPaymentIssueDenied).toHaveBeenCalledTimes(1)
    expect(mockEnqueueRuntimeOutboxItem).toHaveBeenCalledTimes(1)
    expect(second.editMessageText).toHaveBeenCalledWith(
      'ℹ️ Цю перевірку вже опрацьовано. Стан доступу не змінювали.',
      { reply_markup: { inline_keyboard: [] } },
    )
  })

  it('reports notification failure as a partial OPS outcome instead of full success', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-notify-failure', orderReference: 'focus_notify_failure', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(prisma.checkoutSession.findFirst).mockResolvedValue({
      id: 'checkout-notify-failure', userId: 'user-notify-failure', orderReference: 'focus_notify_failure', productCode: 'focus', amount: 1500, currency: 'UAH',
    } as never)
    vi.mocked(notifyUserFocusPaymentIssueDenied).mockRejectedValue(new Error('telegram unavailable'))
    const [, denyHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:deny_focus:/'
    ) as [unknown, RegisteredHandler]
    const ctx = { ...createCoachCtx(), callbackQuery: { data: 'admin:deny_focus:checkout-notify-failure-token' } }

    await denyHandler(ctx)

    expect(ctx.editMessageText).toHaveBeenCalledWith(
      expect.stringContaining('користувача не вдалося повідомити.'),
      { reply_markup: { inline_keyboard: [] } },
    )
    expect(ctx.answerCbQuery).toHaveBeenCalledWith('Оплату не підтверджено — повідомлення не доставлено')
  })

  it('activates only trial zoom from the trial-specific OPS callback', async () => {
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)

    vi.mocked(prisma.checkoutSession.findUnique).mockResolvedValue({
      userId: 'user-1',
      orderReference: 'trial_zoom_order_1',
      productCode: 'trial_zoom',
      amount: 1,
      currency: 'UAH',
    } as never)
    vi.mocked(prisma.paymentLog.findUnique).mockResolvedValue({
      id: 'pay-1',
      status: 'SUCCESS',
    } as never)

    const [, grantHandler] = telegramBot.action.mock.calls.find(
      ([matcher]) => String(matcher) === '/^admin:grant_trial_zoom:/'
    ) as [unknown, RegisteredHandler]

    const ctx = {
      ...createCoachCtx(),
      callbackQuery: { data: 'admin:grant_trial_zoom:checkout-token-1' },
    }

    await grantHandler(ctx)

    expect(processEcosystemPayment).toHaveBeenCalledWith(
      'trial_zoom',
      'single',
      'user-1',
      expect.objectContaining({
        amount: 1,
        currency: 'UAH',
        orderReference: 'trial_zoom_order_1',
      }),
    )
    expect(activateProductSubscription).not.toHaveBeenCalled()
    expect(sendTrialZoomPaymentSuccessTelegramMessage).toHaveBeenCalledWith({
      userId: 'user-1',
      orderReference: 'trial_zoom_order_1',
    })
  })
})
