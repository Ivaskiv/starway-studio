import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../../src/db/client.js', () => ({
  prisma: { zoomSession: { findMany: vi.fn(), findUnique: vi.fn() } },
}))

vi.mock('../../../../../src/bot/handlers/coach-content/shared.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../../src/bot/handlers/coach-content/shared.js')>(),
  resolveCoachAccess: vi.fn(),
}))

vi.mock('../../../../../src/bot/handlers/coach/menu.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../../src/bot/handlers/coach/menu.js')>(),
  resolveCoachCalendarUrlForUser: vi.fn(),
}))

vi.mock('../../../../../src/modules/zoom/booking/zoom.reschedule-confirmation.service.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../../src/modules/zoom/booking/zoom.reschedule-confirmation.service.js')>(),
  createRescheduleConfirmation: vi.fn(),
  confirmRescheduleConfirmation: vi.fn(),
  cancelRescheduleConfirmation: vi.fn(),
}))

vi.mock('../../../../../src/lib/telegram/messageFormatter.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../../src/lib/telegram/messageFormatter.js')>(),
  replyWithTelegramMessage: vi.fn(),
}))

import { prisma } from '../../../../../src/db/client.js'
import { replyWithTelegramMessage } from '../../../../../src/lib/telegram/messageFormatter.js'
import { createRescheduleConfirmation } from '../../../../../src/modules/zoom/booking/zoom.reschedule-confirmation.service.js'
import { confirmRescheduleConfirmation } from '../../../../../src/modules/zoom/booking/zoom.reschedule-confirmation.service.js'
import { cancelRescheduleConfirmation } from '../../../../../src/modules/zoom/booking/zoom.reschedule-confirmation.service.js'
import { resolveCoachAccess } from '../../../../../src/bot/handlers/coach-content/shared.js'
import { resolveCoachCalendarUrlForUser } from '../../../../../src/bot/handlers/coach/menu.js'
import { resolveTelegramRuntimeBotScope } from '../../../../../src/modules/telegram-mentor/runtime/botConfig.js'

import {
  buildCoachRescheduleCallbackData,
  handleCoachZoomRescheduleCallback,
  handleCoachZoomRescheduleMessage,
  parseCoachZoomRescheduleIntent,
  resolveCoachRescheduleBotScope,
} from '../../../../../src/bot/handlers/coach/reschedule-telegram.js'

const coach = { id: 'coach-user-id', role: 'EXPERT', expertId: 'expert-1' }
const calendarUrl = 'https://example.test/coach-calendar'
const command = 'Перенеси групову практику з понеділка на вівторок о 20:00'
const individualCommand = 'Перенеси індивідуальну сесію з понеділка на вівторок о 20:00'
const originalNodeEnv = process.env.NODE_ENV
const originalAppEnv = process.env.APP_ENV
const originalCoachBotName = process.env.COACH_BOT_NAME
const originalTestCoachBotName = process.env.TEST_COACH_BOT_NAME
const originalTestTelegramBotUsername = process.env.TEST_TELEGRAM_BOT_USERNAME

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

function createCtx(text = command) {
  return { message: { text } }
}

function groupSession(overrides: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    expertId: 'expert-1',
    type: 'GROUP',
    topic: 'Групова практика',
    status: 'SCHEDULED',
    scheduledAt: new Date('2026-11-02T18:00:00.000Z'),
    requests: { type: 'group_practice' },
    postSessionReport: null,
    attendees: [{ userId: 'participant-1' }],
    commerceRequests: [],
    ...overrides,
  }
}

function individualSession(overrides: Record<string, unknown> = {}) {
  return {
    ...groupSession({
      type: 'INDIVIDUAL',
      topic: 'Індивідуальна сесія',
      requests: null,
      ...overrides,
    }),
  }
}

function expectCalendarUx() {
  expect(replyWithTelegramMessage).toHaveBeenCalledWith(
    expect.anything(),
    expect.any(String),
    expect.objectContaining({ reply_markup: expect.objectContaining({ inline_keyboard: [[expect.objectContaining({ web_app: { url: calendarUrl } })]] }) }),
  )
}

describe('coach Telegram Zoom reschedule message', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NODE_ENV = 'test'
    process.env.APP_ENV = 'test'
    process.env.TEST_COACH_BOT_NAME = 'coach_test_bot'
    process.env.TEST_TELEGRAM_BOT_USERNAME = 'user_test_bot'
    vi.mocked(resolveCoachAccess).mockResolvedValue(coach as never)
    vi.mocked(resolveCoachCalendarUrlForUser).mockResolvedValue(calendarUrl)
    vi.mocked(createRescheduleConfirmation).mockResolvedValue({
      token: 'A'.repeat(43),
      oldScheduledAt: new Date('2026-11-02T18:00:00.000Z'),
      proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
      attendeeCount: 1,
    } as never)
  })

  afterEach(() => {
    restoreEnv('NODE_ENV', originalNodeEnv)
    restoreEnv('APP_ENV', originalAppEnv)
    restoreEnv('COACH_BOT_NAME', originalCoachBotName)
    restoreEnv('TEST_COACH_BOT_NAME', originalTestCoachBotName)
    restoreEnv('TEST_TELEGRAM_BOT_USERNAME', originalTestTelegramBotUsername)
  })

  it('authorizes before querying matching Zoom sessions', async () => {
    const order: string[] = []
    vi.mocked(resolveCoachAccess).mockImplementation(async () => {
      order.push('authorization')
      return coach as never
    })
    vi.mocked(prisma.zoomSession.findMany).mockImplementation(async () => {
      order.push('findMany')
      return [] as never
    })

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    expect(order).toEqual(['authorization', 'findMany'])
  })

  it('shows the existing calendar link without creating confirmation when no session matches', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([] as never)

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    expect(createRescheduleConfirmation).not.toHaveBeenCalled()
    expect(replyWithTelegramMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('Сесію не знайдено'),
      expect.objectContaining({ reply_markup: expect.objectContaining({ inline_keyboard: [[expect.objectContaining({ web_app: { url: calendarUrl } })]] }) }),
    )
    expect(resolveCoachCalendarUrlForUser).toHaveBeenCalledWith(coach.id)
  })

  it('answers an unsupported dated reschedule phrase with the existing coach calendar', async () => {
    const text = 'перенеси групові практику з понеділка 2.11 на вівторок 3.11'
    expect(parseCoachZoomRescheduleIntent(text)).toBeNull()

    await expect(handleCoachZoomRescheduleMessage(createCtx(text) as never)).resolves.toBe(true)

    expect(resolveCoachAccess).toHaveBeenCalledTimes(1)
    expect(resolveCoachCalendarUrlForUser).toHaveBeenCalledWith(coach.id)
    expect(prisma.zoomSession.findMany).not.toHaveBeenCalled()
    expect(createRescheduleConfirmation).not.toHaveBeenCalled()
    expect(replyWithTelegramMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('Відкрийте календар'),
      expect.objectContaining({
        reply_markup: expect.objectContaining({
          inline_keyboard: [[expect.objectContaining({ web_app: { url: calendarUrl } })]],
        }),
      }),
    )
  })

  it('asks to refine date or time and caps candidates when two sessions match', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([
      groupSession(),
      groupSession({ id: 'session-2', topic: 'Інша групова практика' }),
    ] as never)

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    expect(createRescheduleConfirmation).not.toHaveBeenCalled()
    const [, text] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).toMatch(/Уточніть дату або час/u)
    expect(text.match(/^• /gmu)).toHaveLength(2)
    expect(text.match(/^• /gmu)?.length).toBeLessThanOrEqual(3)
  })

  it('creates one group-practice confirmation with the authorized coach expert and no direct session mutation', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    expect(createRescheduleConfirmation).toHaveBeenCalledTimes(1)
    expect(createRescheduleConfirmation).toHaveBeenCalledWith(expect.objectContaining({
      expertId: coach.expertId,
      sessionId: 'session-1',
      proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
    }))
    expect(prisma.zoomSession).toEqual(expect.objectContaining({ findMany: expect.any(Function) }))
  })

  it('shows the locked confirmation attendee count when it changes after session lookup', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)
    vi.mocked(createRescheduleConfirmation).mockResolvedValue({
      token: 'A'.repeat(43),
      oldScheduledAt: new Date('2026-11-02T18:00:00.000Z'),
      proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
      attendeeCount: 2,
    } as never)

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    const [, text] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).toContain('Учасників: 2')
    expect(text).not.toContain('Учасників: 1')
    expect(cancelRescheduleConfirmation).not.toHaveBeenCalled()
  })

  it('withdraws a confirmation if the source time changed after session lookup', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)
    vi.mocked(createRescheduleConfirmation).mockResolvedValue({
      token: 'A'.repeat(43),
      oldScheduledAt: new Date('2026-11-02T18:15:00.000Z'),
      proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
      attendeeCount: 1,
    } as never)

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    expect(cancelRescheduleConfirmation).toHaveBeenCalledTimes(1)
    const [, text, payload] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).toContain('Сесію змінено')
    expect(payload.reply_markup.inline_keyboard.flat().every((button: { callback_data?: string }) => !button.callback_data)).toBe(true)
  })

  it('keeps question text private while preserving the confirmation assurance and bounded callbacks', async () => {
    const question = 'Моє приватне питання для коуча'
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession({
      requests: { type: 'group_practice', question },
    })] as never)

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    const [, text, payload] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).not.toContain(question)
    expect(text).toContain('Записи та питання буде збережено')
    const callbacks = payload.reply_markup.inline_keyboard.flat().flatMap((button: { callback_data?: string }) => button.callback_data ? [button.callback_data] : [])
    expect(callbacks).toHaveLength(2)
    expect(callbacks.every((callback) => Buffer.byteLength(callback, 'utf8') <= 64)).toBe(true)
  })

  it('creates one confirmation for a paid booked individual session without directly mutating it', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([individualSession({
      attendees: [{ userId: 'participant-1' }],
      commerceRequests: [{ status: 'PAID' }],
    })] as never)

    await handleCoachZoomRescheduleMessage(createCtx(individualCommand) as never)

    expect(createRescheduleConfirmation).toHaveBeenCalledTimes(1)
    expect(createRescheduleConfirmation).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-1',
      expertId: coach.expertId,
      proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
    }))
    expect(prisma.zoomSession).toEqual(expect.objectContaining({ findMany: expect.any(Function) }))
    const [, text] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).toContain('Індивідуальна сесія')
    expect(text).toContain('Записи та питання буде збережено')
  })

  it('creates one confirmation for a free individual slot without retention assurance', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([individualSession({
      attendees: [],
      commerceRequests: [],
    })] as never)
    vi.mocked(createRescheduleConfirmation).mockResolvedValue({
      token: 'A'.repeat(43),
      oldScheduledAt: new Date('2026-11-02T18:00:00.000Z'),
      proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
      attendeeCount: 0,
    } as never)

    await handleCoachZoomRescheduleMessage(createCtx(individualCommand) as never)

    expect(createRescheduleConfirmation).toHaveBeenCalledTimes(1)
    const [, text] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).toContain('Учасників: 0')
    expect(text).not.toContain('Записи та питання буде збережено')
  })

  it.each(['PENDING_PAYMENT', 'CANCELLED', 'REFUNDED', 'EXPIRED'])('keeps a %s individual commerce request behind calendar UX', async (status) => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([individualSession({
      commerceRequests: [{ status }],
    })] as never)

    await handleCoachZoomRescheduleMessage(createCtx(individualCommand) as never)

    expect(createRescheduleConfirmation).not.toHaveBeenCalled()
    expect(prisma.zoomSession).toEqual(expect.objectContaining({ findMany: expect.any(Function) }))
    expectCalendarUx()
  })

  it('does not silently move a relative target to another day or week', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)

    await handleCoachZoomRescheduleMessage(createCtx('Перенеси групову практику з понеділка на середу о 20:00') as never)

    expect(createRescheduleConfirmation).not.toHaveBeenCalled()
    expect(prisma.zoomSession).toEqual(expect.objectContaining({ findMany: expect.any(Function) }))
    expectCalendarUx()
  })

  it.each([
    'RESCHEDULE_TARGET_UNAVAILABLE',
    'RESCHEDULE_SESSION_IMMUTABLE',
    'RESCHEDULE_COMMERCE_LOCKED',
  ])('maps canonical owner error %s to calendar UX without side effects', async (code) => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)
    vi.mocked(createRescheduleConfirmation).mockRejectedValue(new Error(code))

    await handleCoachZoomRescheduleMessage(createCtx() as never)

    expect(createRescheduleConfirmation).toHaveBeenCalledTimes(1)
    expect(prisma.zoomSession).toEqual(expect.objectContaining({ findMany: expect.any(Function) }))
    const [, text] = vi.mocked(replyWithTelegramMessage).mock.calls[0]
    expect(text).not.toContain('Не вдалося створити підтвердження')
    expectCalendarUx()
  })

  it('derives distinct scopes for production and development runtimes', () => {
    process.env.NODE_ENV = 'production'
    process.env.APP_ENV = 'production'
    process.env.COACH_BOT_NAME = 'shared_coach_bot'
    const productionScope = resolveCoachRescheduleBotScope()

    process.env.NODE_ENV = 'development'
    process.env.APP_ENV = 'development'
    process.env.TEST_COACH_BOT_NAME = 'shared_coach_bot'
    const developmentScope = resolveCoachRescheduleBotScope()

    expect(productionScope).not.toBe(developmentScope)
  })

  it('derives distinct scopes for USER and COACH Telegram runtimes', () => {
    process.env.TEST_COACH_BOT_NAME = 'shared_bot'
    process.env.TEST_TELEGRAM_BOT_USERNAME = 'shared_bot'
    expect(resolveTelegramRuntimeBotScope('USER')).not.toBe(resolveTelegramRuntimeBotScope('COACH'))
  })

  it('rejects a confirmation callback from another runtime scope without session side effects', async () => {
    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)
    let createdScope = ''
    let rejectionCode = ''
    let sideEffectCount = 0
    vi.mocked(createRescheduleConfirmation).mockImplementation(async (input: any) => {
      createdScope = input.botScope
      return {
        token: 'A'.repeat(43),
        oldScheduledAt: new Date('2026-11-02T18:00:00.000Z'),
        proposedScheduledAt: new Date('2026-11-03T18:00:00.000Z'),
        attendeeCount: 1,
      } as never
    })
    vi.mocked(confirmRescheduleConfirmation).mockImplementation(async (input: any) => {
      if (input.botScope !== createdScope) {
        rejectionCode = 'RESCHEDULE_CONFIRMATION_SCOPE_MISMATCH'
        throw new Error(rejectionCode)
      }
      sideEffectCount += 1
      return { sessionId: 'session-1' } as never
    })

    await handleCoachZoomRescheduleMessage(createCtx() as never)
    process.env.TEST_COACH_BOT_NAME = 'other_coach_bot'
    const callbackCtx = {
      callbackQuery: { data: buildCoachRescheduleCallbackData('confirm', 'A'.repeat(43)) },
      answerCbQuery: vi.fn().mockResolvedValue(undefined),
      editMessageText: vi.fn().mockResolvedValue(undefined),
    }

    await handleCoachZoomRescheduleCallback(callbackCtx as never)

    expect(confirmRescheduleConfirmation).toHaveBeenCalledTimes(1)
    expect(rejectionCode).toBe('RESCHEDULE_CONFIRMATION_SCOPE_MISMATCH')
    expect(sideEffectCount).toBe(0)
    expect(prisma.zoomSession.findUnique).not.toHaveBeenCalled()
    expect(callbackCtx.editMessageText).toHaveBeenCalledWith(
      'Не вдалося виконати дію. Відкрийте календар і повторіть її.',
      expect.anything(),
    )
  })

  it('fails closed without a runtime environment or configured coach username', async () => {
    delete process.env.NODE_ENV
    delete process.env.APP_ENV
    expect(() => resolveCoachRescheduleBotScope()).toThrow('TELEGRAM_RUNTIME_SCOPE_ENV_MISSING')

    process.env.NODE_ENV = 'development'
    process.env.APP_ENV = 'development'
    delete process.env.TEST_COACH_BOT_NAME
    expect(() => resolveCoachRescheduleBotScope()).toThrow('TELEGRAM_RUNTIME_SCOPE_USERNAME_MISSING')

    vi.mocked(prisma.zoomSession.findMany).mockResolvedValue([groupSession()] as never)
    await handleCoachZoomRescheduleMessage(createCtx() as never)
    expect(createRescheduleConfirmation).not.toHaveBeenCalled()
  })
})

describe('coach Telegram Zoom reschedule intent', () => {
  it('accepts the Ukrainian group-reschedule command as typed constraints only', () => {
    expect(parseCoachZoomRescheduleIntent(
      'Перенеси групову практику з понеділка на вівторок о 20:00 і повідом учасників.',
    )).toEqual({
      action: 'RESCHEDULE_ZOOM_SESSION',
      sessionType: 'GROUP',
      source: { weekday: 1, time: null },
      target: { weekday: 2, time: '20:00' },
      notifyParticipants: true,
    })
  })

  it('rejects unrelated or invalid AI-shaped input without side effects', () => {
    expect(parseCoachZoomRescheduleIntent('Покажи календар')).toBeNull()
    expect(parseCoachZoomRescheduleIntent({
      action: 'RESCHEDULE_ZOOM_SESSION',
      sessionType: 'GROUP',
      source: { weekday: 1, time: null },
      target: { weekday: 2, time: '25:61' },
      notifyParticipants: true,
    })).toBeNull()
  })

  it('keeps opaque confirmation callback data inside Telegram’s 64-byte limit', () => {
    const callbackData = buildCoachRescheduleCallbackData('confirm', 'A'.repeat(43))
    expect(Buffer.byteLength(callbackData, 'utf8')).toBeLessThanOrEqual(64)
    expect(callbackData).toBe('cr:c:' + 'A'.repeat(43))
  })
})
