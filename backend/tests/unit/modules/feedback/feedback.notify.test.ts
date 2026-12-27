import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = {
  id: string
  rating: number
  category: string
  text: string | null
  status: string
  createdAt: Date
  user: { firstName: string | null; lastName: string | null; telegramUserName: string | null }
}

const state = vi.hoisted(() => ({ rows: [] as Row[], sent: [] as Array<{ text: string; options: Record<string, unknown> | undefined }>, deliver: true }))

vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    appFeedback: {
      findMany: async (args: { where: { status: string; rating: { lte?: number; gt?: number } } }) =>
        state.rows.filter((row) => {
          const { status, rating } = args.where
          if (row.status !== status) return false
          if (rating.lte !== undefined && row.rating > rating.lte) return false
          if (rating.gt !== undefined && row.rating <= rating.gt) return false
          return true
        }),
      updateMany: async (args: { where: { id?: string | { in: string[] }; status: string }; data: { status: string } }) => {
        const ids = typeof args.where.id === 'string' ? [args.where.id] : args.where.id?.in ?? []
        let count = 0
        for (const row of state.rows) {
          if (ids.includes(row.id) && row.status === args.where.status) {
            row.status = args.data.status
            count += 1
          }
        }
        return { count }
      },
    },
  },
}))

vi.mock('../../../../src/lib/telegram.js', () => ({
  sendOpsTelegramMessage: async (text: string, options?: Record<string, unknown>) => {
    if (!state.deliver) return false
    state.sent.push({ text, options })
    return true
  },
}))

import { notifyUrgentFeedback, sendFeedbackDigest } from '../../../../src/modules/feedback/feedback.notify.js'

const row = (id: string, rating: number, text: string | null = null): Row => ({
  id,
  rating,
  category: 'CHANGE',
  text,
  status: 'NEW',
  createdAt: new Date('2026-12-27T10:00:00Z'),
  user: { firstName: 'Ірина', lastName: null, telegramUserName: 'iryna' },
})

beforeEach(() => {
  state.rows = []
  state.sent = []
  state.deliver = true
})

describe('feedback coach notifications', () => {
  it('sends ratings 1-2 right away with sound, and leaves the rest for the digest', async () => {
    state.rows = [row('a', 1, 'Не відкривається <розділ>'), row('b', 4)]
    expect(await notifyUrgentFeedback()).toBe(1)
    expect(state.sent).toHaveLength(1)
    expect(state.sent[0].text).toContain('1/5')
    expect(state.sent[0].text).toContain('&lt;розділ&gt;')
    expect(state.sent[0].options?.disable_notification).toBeUndefined()
    expect(state.rows.map((r) => r.status)).toEqual(['NOTIFIED', 'NEW'])
  })

  it('does not send the same feedback twice', async () => {
    state.rows = [row('a', 2, 'Складно')]
    await notifyUrgentFeedback()
    await notifyUrgentFeedback()
    expect(state.sent).toHaveLength(1)
  })

  it('returns the feedback to NEW when delivery fails', async () => {
    state.rows = [row('a', 1, 'Складно')]
    state.deliver = false
    expect(await notifyUrgentFeedback()).toBe(0)
    expect(state.rows[0].status).toBe('NEW')
    state.deliver = true
    expect(await notifyUrgentFeedback()).toBe(1)
  })

  it('sends one silent digest for ratings 3-5 and marks them notified', async () => {
    state.rows = [row('a', 3, 'Нормально, але повільно'), row('b', 5), row('c', 1, 'Погано')]
    expect(await sendFeedbackDigest()).toBe(2)
    expect(state.sent).toHaveLength(1)
    expect(state.sent[0].options?.disable_notification).toBe(true)
    expect(state.sent[0].text).toContain('Відгуки за день: 2')
    expect(state.rows.map((r) => r.status)).toEqual(['NOTIFIED', 'NOTIFIED', 'NEW'])
    expect(await sendFeedbackDigest()).toBe(0)
    expect(state.sent).toHaveLength(1)
  })

  it('sends nothing when there is nothing to report', async () => {
    expect(await sendFeedbackDigest()).toBe(0)
    expect(state.sent).toHaveLength(0)
  })

  it('does not mention AI in coach messages', async () => {
    state.rows = [row('a', 1, 'Погано'), row('b', 4)]
    await notifyUrgentFeedback()
    await sendFeedbackDigest()
    for (const message of state.sent) expect(message.text).not.toMatch(/\bAI\b|штучн/i)
  })
})
