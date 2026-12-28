import { NotificationType } from '@starway/db/prisma-client'
import { describe, expect, it, vi } from 'vitest'
import {
  REPLACEABLE_REMINDER_TYPES,
  REPLACEMENT_LOOKBACK_DAYS,
  classifyTelegramError,
  isReplaceableReminderType,
  isSuperseded,
  readTelegramMessageIds,
  removeTelegramMessage,
  replacePreviousReminders,
  type ReminderCandidate,
  type ReminderReplacementPorts,
  type TelegramMessageApi,
  type TelegramRemovalOutcome,
} from '@/services/notifications/domain/reminderReplacement.js'

const NOW = new Date('2026-12-28T10:00:00.000Z')

function telegramError(description: string, code = 400) {
  return Object.assign(new Error(description), { response: { description, error_code: code } })
}

function makeApi(overrides: Partial<TelegramMessageApi> = {}) {
  return {
    deleteMessage: vi.fn(async () => true),
    clearKeyboard: vi.fn(async () => true),
    ...overrides,
  } satisfies TelegramMessageApi
}

function makePorts(candidates: ReminderCandidate[], outcomes: Record<string, TelegramRemovalOutcome | Error> = {}) {
  const ports = {
    findCandidates: vi.fn(async () => candidates),
    removeMessage: vi.fn(async (messageId: string) => {
      const outcome = outcomes[messageId] ?? 'removed'
      if (outcome instanceof Error) throw outcome
      return outcome
    }),
    markSuperseded: vi.fn(async () => undefined),
  } satisfies ReminderReplacementPorts
  return ports
}

describe('reminder type policy', () => {
  it('replaces only the daily reminder family', () => {
    expect(REPLACEABLE_REMINDER_TYPES).toEqual([NotificationType.DAILY_MORNING, NotificationType.DAILY_EVENING])
    expect(isReplaceableReminderType(NotificationType.DAILY_MORNING)).toBe(true)
    expect(isReplaceableReminderType(NotificationType.DAILY_EVENING)).toBe(true)
  })

  it.each([
    NotificationType.SUBSCRIPTION,
    NotificationType.PRE_ZOOM_2H,
    NotificationType.AI_REMINDER,
    NotificationType.STREAK_ALERT,
    NotificationType.SUBSCRIPTION_EXPIRING_1D,
  ])('never replaces %s', (type) => {
    expect(isReplaceableReminderType(type)).toBe(false)
  })

  it('rejects missing types', () => {
    expect(isReplaceableReminderType(null)).toBe(false)
    expect(isReplaceableReminderType(undefined)).toBe(false)
  })
})

describe('stored message ids', () => {
  it('reads valid ids, drops duplicates and malformed values', () => {
    expect(readTelegramMessageIds({ telegramMessageIds: ['10', '10', '11', 12, '', 'abc', '1e3', '-5', null] })).toEqual(['10', '11'])
  })

  it.each([null, undefined, 'x', 5, [], {}, { telegramMessageIds: 'oops' }, { telegramMessageIds: {} }])(
    'returns nothing for %j',
    (data) => {
      expect(readTelegramMessageIds(data)).toEqual([])
    },
  )

  it('detects superseded records only by a non-empty marker', () => {
    expect(isSuperseded({ telegramSupersededAt: '2026-12-27T10:00:00.000Z' })).toBe(true)
    expect(isSuperseded({ telegramSupersededAt: '' })).toBe(false)
    expect(isSuperseded({ telegramSupersededAt: 5 })).toBe(false)
    expect(isSuperseded(null)).toBe(false)
    expect(isSuperseded({})).toBe(false)
  })
})

describe('classifyTelegramError', () => {
  it.each([
    ['Bad Request: message to delete not found', 400, 'gone'],
    ['Bad Request: message to edit not found', 400, 'gone'],
    ['Bad Request: message is not modified: specified new message content and reply markup are exactly the same', 400, 'gone'],
    ["Bad Request: message can't be deleted for everyone", 400, 'undeletable'],
    ['Forbidden: bot was blocked by the user', 403, 'unreachable'],
    ['Forbidden: user is deactivated', 403, 'unreachable'],
    ['Bad Request: chat not found', 400, 'unreachable'],
    ['Too Many Requests: retry after 5', 429, 'failed'],
    ['socket hang up', 0, 'failed'],
  ])('%s -> %s', (description, code, expected) => {
    expect(classifyTelegramError(telegramError(description, code))).toBe(expected)
  })

  it('treats unknown values as a transient failure', () => {
    expect(classifyTelegramError(undefined)).toBe('failed')
    expect(classifyTelegramError('boom')).toBe('failed')
    expect(classifyTelegramError({})).toBe('failed')
  })
})

describe('removeTelegramMessage', () => {
  it('deletes the message', async () => {
    const api = makeApi()
    await expect(removeTelegramMessage(api, '42')).resolves.toBe('removed')
    expect(api.deleteMessage).toHaveBeenCalledWith(42)
    expect(api.clearKeyboard).not.toHaveBeenCalled()
  })

  it('treats an already deleted message as handled', async () => {
    const api = makeApi({ deleteMessage: vi.fn(async () => { throw telegramError('Bad Request: message to delete not found') }) })
    await expect(removeTelegramMessage(api, '42')).resolves.toBe('gone')
    expect(api.clearKeyboard).not.toHaveBeenCalled()
  })

  it('strips the buttons when Telegram refuses to delete an old message', async () => {
    const api = makeApi({ deleteMessage: vi.fn(async () => { throw telegramError("Bad Request: message can't be deleted for everyone") }) })
    await expect(removeTelegramMessage(api, '42')).resolves.toBe('keyboard_removed')
    expect(api.clearKeyboard).toHaveBeenCalledWith(42)
  })

  it('accepts "not modified" and "not found" from the keyboard fallback as done', async () => {
    for (const description of ['Bad Request: message is not modified', 'Bad Request: message to edit not found']) {
      const api = makeApi({
        deleteMessage: vi.fn(async () => { throw telegramError("Bad Request: message can't be deleted") }),
        clearKeyboard: vi.fn(async () => { throw telegramError(description) }),
      })
      await expect(removeTelegramMessage(api, '42')).resolves.toBe('keyboard_removed')
    }
  })

  it('reports a blocked bot as unreachable instead of retrying forever', async () => {
    const api = makeApi({ deleteMessage: vi.fn(async () => { throw telegramError('Forbidden: bot was blocked by the user', 403) }) })
    await expect(removeTelegramMessage(api, '42')).resolves.toBe('unreachable')
    expect(api.clearKeyboard).not.toHaveBeenCalled()
  })

  it('keeps a transient delete failure for retry and does not strip buttons', async () => {
    const api = makeApi({ deleteMessage: vi.fn(async () => { throw telegramError('Too Many Requests: retry after 3', 429) }) })
    await expect(removeTelegramMessage(api, '42')).resolves.toBe('failed')
    expect(api.clearKeyboard).not.toHaveBeenCalled()
  })

  it('reports a transient keyboard failure as failed', async () => {
    const api = makeApi({
      deleteMessage: vi.fn(async () => { throw telegramError("Bad Request: message can't be deleted") }),
      clearKeyboard: vi.fn(async () => { throw new Error('socket hang up') }),
    })
    await expect(removeTelegramMessage(api, '42')).resolves.toBe('failed')
  })

  it.each(['0', '-1', 'abc', '', '9007199254740993'])('ignores the invalid id %j without calling Telegram', async (id) => {
    const api = makeApi()
    await expect(removeTelegramMessage(api, id)).resolves.toBe('gone')
    expect(api.deleteMessage).not.toHaveBeenCalled()
    expect(api.clearKeyboard).not.toHaveBeenCalled()
  })
})

describe('replacePreviousReminders', () => {
  const input = { userId: 'user-1', currentNotificationId: 'current', now: NOW }

  it('removes earlier reminders and marks them, keeping the rest of their data', async () => {
    const ports = makePorts([
      { id: 'a', data: { event: 'DAILY_MORNING_DUE', telegramMessageIds: ['10'] } },
      { id: 'b', data: { telegramMessageIds: ['11', '12'] } },
    ])

    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 2, failed: 0 })

    expect(ports.removeMessage.mock.calls.map(([id]) => id)).toEqual(['10', '11', '12'])
    expect(ports.markSuperseded).toHaveBeenCalledTimes(2)
    expect(ports.markSuperseded).toHaveBeenNthCalledWith(1, 'a', {
      event: 'DAILY_MORNING_DUE',
      telegramMessageIds: ['10'],
      telegramSupersededAt: NOW.toISOString(),
    })
    expect(ports.markSuperseded).toHaveBeenNthCalledWith(2, 'b', {
      telegramMessageIds: ['11', '12'],
      telegramSupersededAt: NOW.toISOString(),
    })
  })

  it('asks only for the daily family, excluding the new reminder, within the lookback window', async () => {
    const ports = makePorts([])
    await replacePreviousReminders(ports, input)

    expect(ports.findCandidates).toHaveBeenCalledWith({
      userId: 'user-1',
      types: REPLACEABLE_REMINDER_TYPES,
      excludeId: 'current',
      since: new Date(NOW.getTime() - REPLACEMENT_LOOKBACK_DAYS * 86_400_000),
      limit: 30,
    })
    expect(ports.removeMessage).not.toHaveBeenCalled()
  })

  it('skips records without message ids and records that were already replaced', async () => {
    const ports = makePorts([
      { id: 'no-ids', data: { event: 'DAILY_MORNING_DUE' } },
      { id: 'null-data', data: null },
      { id: 'done', data: { telegramMessageIds: ['10'], telegramSupersededAt: '2026-12-27T10:00:00.000Z' } },
    ])

    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 0, failed: 0 })
    expect(ports.removeMessage).not.toHaveBeenCalled()
    expect(ports.markSuperseded).not.toHaveBeenCalled()
  })

  it('is idempotent: a second run over already replaced records does nothing', async () => {
    const stored = new Map<string, Record<string, unknown>>([['a', { telegramMessageIds: ['10'] }]])
    const ports: ReminderReplacementPorts = {
      findCandidates: vi.fn(async () => [...stored].map(([id, data]) => ({ id, data }))),
      removeMessage: vi.fn(async () => 'removed' as const),
      markSuperseded: vi.fn(async (id, data) => { stored.set(id, data) }),
    }

    await replacePreviousReminders(ports, input)
    await replacePreviousReminders(ports, input)

    expect(ports.removeMessage).toHaveBeenCalledTimes(1)
    expect(ports.markSuperseded).toHaveBeenCalledTimes(1)
  })

  it('leaves a record unmarked on a transient failure so the next reminder retries it, and still handles the others', async () => {
    const ports = makePorts(
      [
        { id: 'flaky', data: { telegramMessageIds: ['10'] } },
        { id: 'ok', data: { telegramMessageIds: ['11'] } },
      ],
      { '10': 'failed' },
    )

    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 1, failed: 1 })
    expect(ports.markSuperseded).toHaveBeenCalledTimes(1)
    expect(ports.markSuperseded).toHaveBeenCalledWith('ok', expect.any(Object))
  })

  it('does not mark a record when only some of its messages could be handled, but still tries all of them', async () => {
    const ports = makePorts([{ id: 'multi', data: { telegramMessageIds: ['10', '11', '12'] } }], { '11': 'failed' })

    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 0, failed: 1 })
    expect(ports.removeMessage).toHaveBeenCalledTimes(3)
    expect(ports.markSuperseded).not.toHaveBeenCalled()
  })

  it.each<TelegramRemovalOutcome>(['removed', 'keyboard_removed', 'gone', 'unreachable'])(
    'marks the record when the outcome is %s',
    async (outcome) => {
      const ports = makePorts([{ id: 'a', data: { telegramMessageIds: ['10'] } }], { '10': outcome })
      await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 1, failed: 0 })
    },
  )

  it('never throws when the Telegram port throws', async () => {
    const ports = makePorts([{ id: 'a', data: { telegramMessageIds: ['10'] } }], { '10': new Error('network down') })
    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 0, failed: 1 })
    expect(ports.markSuperseded).not.toHaveBeenCalled()
  })

  it('never throws when the lookup fails', async () => {
    const ports = makePorts([])
    ports.findCandidates.mockRejectedValueOnce(new Error('db down'))
    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 0, failed: 1 })
    expect(ports.removeMessage).not.toHaveBeenCalled()
  })

  it('never throws when marking fails, and reports it as failed', async () => {
    const ports = makePorts([
      { id: 'a', data: { telegramMessageIds: ['10'] } },
      { id: 'b', data: { telegramMessageIds: ['11'] } },
    ])
    ports.markSuperseded.mockRejectedValueOnce(new Error('db down'))

    await expect(replacePreviousReminders(ports, input)).resolves.toEqual({ processed: 1, failed: 1 })
    expect(ports.markSuperseded).toHaveBeenCalledTimes(2)
  })
})
