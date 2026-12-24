import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../../src/db/client.ts', () => ({
  prisma: {
    user: {
      findFirst: vi.fn(async () => ({ role: 'EXPERT', id: 'coach-user-id' })),
      create: vi.fn(),
      update: vi.fn(),
    },
    zoomSession: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(),
    },
    checkoutSession: {
      findUnique: vi.fn(async () => null),
      findFirst: vi.fn(async () => null),
    },
    paymentLog: {
      findUnique: vi.fn(async () => null),
    },
    productSubscription: {
      findFirst: vi.fn(async () => null),
    },
  },
}))

vi.mock('../../../../../src/modules/subscriptions/payments/activation.ts', () => ({
  activateProductSubscription: vi.fn(async () => ({ success: true })),
}))

vi.mock('../../../../../src/modules/subscriptions/payments/business/processing.ts', () => ({
  processEcosystemPayment: vi.fn(async () => ({ status: 'approved' })),
}))

vi.mock('../../../../../src/modules/subscriptions/payments/callback/notifications.ts', () => ({
  sendAbTestBlock12Welcome: vi.fn(async () => undefined),
  sendFocusPaymentSuccessTelegramMessageByOrder: vi.fn(async () => true),
  notifyUserFocusPaymentIssueDenied: vi.fn(async () => true),
  sendTrialZoomPaymentSuccessTelegramMessage: vi.fn(async () => true),
}))

vi.mock('../../../../../src/bot/handlers/coach-content/index.js', () => ({
  handleCoachAudioCommand: vi.fn(),
  handleCoachNotifyCommand: vi.fn(),
  handleCoachPaymentsCommand: vi.fn(),
  handleCoachUsersCommand: vi.fn(),
  PARTICIPANTS_UPCOMING_CALLBACK: 'coach-content:users:upcoming',
  validateCoachContentCatalog: vi.fn(),
}))

vi.mock('../../../../../src/bot/handlers/coach/analytics.ts', () => ({
  analyticsHandler: vi.fn(),
}))

vi.mock('../../../../../src/bot/handlers/coach/schedule.ts', () => ({
  hoursMenuHandler: vi.fn(),
  nextWeekDoneHandler: vi.fn(),
  nextWeekMenuHandler: vi.fn(),
  nextWeekNoopHandler: vi.fn(),
  scheduleMenuHandler: vi.fn(),
  scheduleToggleHandler: vi.fn(),
  toggleDayHandler: vi.fn(),
  toggleHourHandler: vi.fn(),
}))

vi.mock('../../../../../src/modules/ai-operator/operator.service.ts', () => ({
  AI_OPERATOR_ACTIONS: {},
  isCoachDialogueAwaiting: vi.fn(async () => false),
  isCoachPostEditingActive: vi.fn(async () => false),
  runCoachOperatorAction: vi.fn(),
  runCoachStartDay: vi.fn(),
  submitCoachDialogues: vi.fn(),
  submitCoachEditedPost: vi.fn(),
}))

vi.mock('../../../../../src/modules/deeplinks/service.ts', () => ({
  generateCoachZoomWebDeepLink: vi.fn(async () => 'https://miniapp.example/app/dashboard/zoom?dl=coach-zoom-token'),
  generateCoachAgentsWebDeepLink: vi.fn(async () => 'https://miniapp.example/app/dashboard/admin/studio?tab=agents&item=agents.overview&dl=coach-agents-token'),
  COACH_AGENTS_RETURN_TARGET: '/app/dashboard/admin/studio?tab=agents&item=agents.overview',
}))

vi.mock('../../../../../src/modules/zoom/calendar/zoom.calendar.service.ts', () => ({
  getCoachWeeklyDiary: vi.fn(async () => ({
    week: {
      from: '2026-09-07T00:00:00.000Z',
      to: '2026-09-13T20:59:59.999Z',
      timezone: 'Europe/Kyiv',
    },
    sessions: [],
  })),
}))

import { prisma } from '../../../../../src/db/client.ts'
import { getCoachWeeklyDiary } from '../../../../../src/modules/zoom/calendar/zoom.calendar.service.ts'

type RegisteredHandler = (ctx: any) => Promise<unknown> | unknown
let resetCoachWeeklyDigestDedupeForTests: typeof import('../../../../../src/bot/handlers/coach/menu.ts').resetCoachWeeklyDigestDedupeForTests

function createTelegramBotMock() {
  return {
    use: vi.fn(),
    start: vi.fn(),
    command: vi.fn(),
    hears: vi.fn(),
    action: vi.fn(),
  }
}

function createCoachCtx() {
  return {
    chat: { id: 42, type: 'private' },
    from: { id: 99, first_name: 'Vira' },
    reply: vi.fn(async () => undefined),
    answerCbQuery: vi.fn(async () => undefined),
  }
}

describe('registerCoachBotHandlers /start', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    delete process.env.COACH_TELEGRAM_ID
    delete process.env.TEST_COACH_MENTOR_TELEGRAM_ID
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret'
    ;({ resetCoachWeeklyDigestDedupeForTests } = await import('../../../../../src/bot/handlers/coach/menu.ts'))
    resetCoachWeeklyDigestDedupeForTests()
  })

  it('registers WEB map reply callbacks on the coach bot before text middleware', async () => {
    const { registerCoachBotHandlers } = await import('../../../../../src/bot/handlers/coach/register.ts')
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const patterns = telegramBot.action.mock.calls.map(([pattern]) => pattern).filter((value): value is RegExp => value instanceof RegExp)
    expect(patterns.some(pattern => pattern.test('wmr:abcdefghijklmnopqrstuv'))).toBe(true)
    expect(patterns.some(pattern => pattern.test('wma:abcdefghijklmnopqrstuv'))).toBe(true)
    const replyIndex = telegramBot.action.mock.calls.findIndex(([pattern]) => pattern instanceof RegExp && pattern.test('wmr:abcdefghijklmnopqrstuv'))
    expect(telegramBot.action.mock.invocationCallOrder[replyIndex]).toBeLessThan(telegramBot.use.mock.invocationCallOrder[0])
  })

  it('keeps a single /start entrypoint and does not register duplicate command:start handler', async () => {
    const { registerCoachBotHandlers } = await import(
      '../../../../../src/bot/handlers/coach/register.ts'
    )
    const telegramBot = createTelegramBotMock()

    registerCoachBotHandlers(telegramBot as never)

    expect(telegramBot.start).toHaveBeenCalledTimes(1)
    expect(telegramBot.command).not.toHaveBeenCalledWith('start', expect.any(Function))

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    expect(ctx.reply).toHaveBeenCalledTimes(2)
    expect(ctx.reply.mock.calls[1]?.[0]).toContain('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ')
  }, 10000)

  it('routes privileged coach /start into the existing staff system menu', async () => {
    const { coachBotContent } = await import(
      '../../../../../src/bot/content/coachBot.content.ts'
    )
    const { registerCoachBotHandlers } = await import(
      '../../../../../src/bot/handlers/coach/register.ts'
    )
    const telegramBot = createTelegramBotMock()

    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    const [text, payload] = ctx.reply.mock.calls[1]
    expect(text).toContain('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ')
    expect(payload.reply_markup.inline_keyboard[0]).toEqual([
      expect.objectContaining({
        text: 'ZOOM КАЛЕНДАР',
        web_app: {
          url: 'https://miniapp.example/app/dashboard/zoom?dl=coach-zoom-token&zoomRole=coach',
        },
      }),
    ])
  })

  it('suppresses an identical weekly digest within ten minutes without duplicating the dashboard keyboard', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-08T12:00:00.000Z'))
    const { registerCoachBotHandlers } = await import(
      '../../../../../src/bot/handlers/coach/register.ts'
    )
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)
    await startHandler(ctx)

    expect(ctx.reply).toHaveBeenCalledTimes(3)
    expect(ctx.reply.mock.calls[1]?.[0]).toContain('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ')
    expect(ctx.reply.mock.calls[2]?.[0]).toBe('\u2060')
    expect(JSON.stringify(ctx.reply.mock.calls)).not.toContain('Розклад уже оновлено')
    expect(vi.mocked(getCoachWeeklyDiary)).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000 + 1)
    await startHandler(ctx)

    expect(ctx.reply.mock.calls[4]?.[0]).toContain('ТВІЙ РОЗКЛАД НА ЦЕЙ ТИЖДЕНЬ')
    expect(vi.mocked(getCoachWeeklyDiary)).toHaveBeenCalledTimes(2)
    expect(prisma.user.create).not.toHaveBeenCalled()
    expect(prisma.user.update).not.toHaveBeenCalled()
    expect(prisma.zoomSession.create).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('keeps genuine schedule-read failures on the existing runtime error path', async () => {
    vi.mocked(getCoachWeeklyDiary).mockRejectedValueOnce(new Error('SCHEDULE_READ_FAILED'))
    const { registerCoachBotHandlers } = await import(
      '../../../../../src/bot/handlers/coach/register.ts'
    )
    const telegramBot = createTelegramBotMock()
    registerCoachBotHandlers(telegramBot as never)
    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    expect(ctx.reply.mock.calls[1]).toEqual(['❌ Сталася помилка. Спробуй ще раз.', {
      parse_mode: 'HTML',
    }])
  })

  it('allows ADMIN to pass the existing coach access gate without exposing superadmin settings', async () => {
    vi.mocked((await import('../../../../../src/db/client.ts')).prisma.user.findFirst).mockResolvedValueOnce({
      role: 'ADMIN',
      id: 'coach-admin-id',
    } as never)
    const { coachBotContent } = await import(
      '../../../../../src/bot/content/coachBot.content.ts'
    )
    const { registerCoachBotHandlers } = await import(
      '../../../../../src/bot/handlers/coach/register.ts'
    )
    const telegramBot = createTelegramBotMock()

    registerCoachBotHandlers(telegramBot as never)

    const startHandler = telegramBot.start.mock.calls[0]?.[0] as RegisteredHandler
    const ctx = createCoachCtx()

    await startHandler(ctx)

    const [, payload] = ctx.reply.mock.calls[1]
    expect(JSON.stringify(payload.reply_markup.inline_keyboard)).not.toContain(
      coachBotContent.menu.settings
    )
  })
})
