import { beforeEach, describe, expect, it, vi } from 'vitest'

const { records, locks, mockSend, mockUpdate } = vi.hoisted(() => ({
  records: new Map<string, { id: string; status: string }>(),
  locks: new Map<string, Promise<void>>(),
  mockSend: vi.fn(),
  mockUpdate: vi.fn(),
}))
let nextId = 0

const session = {
  id: 'session-1',
  expertId: 'expert-1',
  scheduledAt: new Date('2026-11-02T18:55:00Z'),
  attendees: [{ userId: 'participant-1' }],
}

function recordKey(userId: string, sessionId: string) {
  return `${sessionId}:${userId}:ZOOM_COACH_SUMMARY_60M`
}

const tx = {
  $queryRaw: vi.fn(async () => [{ locked: '1' }]),
  notification: {
    findFirst: vi.fn(async ({ where }: any) => {
      return records.get(recordKey(
        where.userId,
        where.data.equals,
      )) ?? null
    }),
    create: vi.fn(async ({ data }: any) => {
      const id = `claim-${++nextId}`
      records.set(recordKey(data.userId, data.data.sessionId), {
        id,
        status: data.status,
      })
      return { id }
    }),
  },
}

const prismaMock = {
  zoomSession: {
    findMany: vi.fn(),
  },
  user: {
    findMany: vi.fn(),
  },
  event: {
    findMany: vi.fn(),
  },
  notification: {
    update: (...args: unknown[]) => mockUpdate(...args),
  },
  $transaction: async (callback: (client: typeof tx) => Promise<unknown>) => {
    // Model transaction serialization for the same business claim.
    const key = 'coach-summary-claim'
    const previous = locks.get(key) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => {
      release = resolve
    })
    locks.set(key, previous.then(() => current))
    await previous
    try {
      return await callback(tx)
    } finally {
      release()
    }
  },
}

vi.mock('../../../../src/db/client.ts', () => ({
  get prisma() {
    return prismaMock
  },
}))

vi.mock('../../../../src/modules/ai-operator/operator.service.ts', () => ({
  sendCoachZoomSummary: (...args: unknown[]) => mockSend(...args),
}))

vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-request.service.ts', () => ({
  expireDueIndividualPaymentWindows: vi.fn(),
  expireStaleIndividualRequests: vi.fn(),
  isLegacyIndividualSession: vi.fn(() => false),
}))

vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-telegram.ts', () => ({
  processZoomPaymentLifecycleNotifications: vi.fn(),
}))

vi.mock('../../../../src/lib/telegram.ts', () => ({
  bot: {},
  sendOpsTelegramMessage: vi.fn(),
}))

vi.mock('../../../../src/lib/telegram/messageFormatter.ts', () => ({
  sendTelegramMessage: vi.fn(),
}))

vi.mock('../../../../src/modules/zoom/notifications/zoom.reminders.service.ts', () => ({
  enqueueDueReminderWindow: vi.fn(),
  getCoachReminderUserIds: vi.fn(),
}))

vi.mock('../../../../src/modules/zoom/urls.ts', () => ({
  buildZoomCalendarUrl: () => 'https://example.com/calendar',
}))

vi.mock('../../../../src/products/ab-system/content/abTest.followups.ts', () => ({
  AB_TEST_LIFECYCLE_REMINDERS: {},
}))

import { scanZoomCoachSummary } from '../../../../src/services/scheduler/zoom.ts'

describe('scanZoomCoachSummary atomic delivery claim', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-02T18:00:00Z'))
    vi.clearAllMocks()
    records.clear()
    locks.clear()
    nextId = 0

    prismaMock.zoomSession.findMany.mockResolvedValue([session])
    prismaMock.user.findMany.mockResolvedValue([
      { id: 'coach-1' },
    ])
    prismaMock.event.findMany.mockResolvedValue([])

    mockSend.mockImplementation(async (
      _expertId: string,
      _message: string,
      options: { targetUserIds: string[] },
    ) => options.targetUserIds.map((userId) => ({
      userId,
      sent: true,
    })))

    mockUpdate.mockImplementation(async ({ where, data }: any) => {
      const record = [...records.values()].find(
        (item) => item.id === where.id,
      )
      if (!record) throw new Error('claim not found')
      record.status = data.status
      return record
    })
  })

  it('sends only once across concurrent scheduler scans', async () => {
    await Promise.all([
      scanZoomCoachSummary(),
      scanZoomCoachSummary(),
    ])

    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(tx.notification.create).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(records.get(recordKey('coach-1', session.id))?.status)
      .toBe('SENT')
  })

  it('claims each coach independently', async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: 'coach-1' },
      { id: 'coach-2' },
    ])

    await Promise.all([
      scanZoomCoachSummary(),
      scanZoomCoachSummary(),
    ])

    expect(mockSend).toHaveBeenCalledTimes(2)
    expect(records.size).toBe(2)
    expect(records.has(recordKey('coach-1', session.id))).toBe(true)
    expect(records.has(recordKey('coach-2', session.id))).toBe(true)
  })

  it('does not resend after successful Telegram delivery and failed receipt update', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('receipt write failed'))

    await expect(scanZoomCoachSummary())
      .rejects.toThrow('receipt write failed')

    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(records.get(recordKey('coach-1', session.id))?.status)
      .toBe('PENDING')

    await scanZoomCoachSummary()

    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(tx.notification.create).toHaveBeenCalledTimes(1)
  })
})
