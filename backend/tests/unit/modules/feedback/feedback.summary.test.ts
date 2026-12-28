import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Server } from 'node:http'

const db = vi.hoisted(() => ({
  ratings: [] as Array<{ rating: number; _count: { _all: number } }>,
  categories: [] as Array<{ category: string; _count: { _all: number } }>,
  avg: null as number | null,
  recent: [] as unknown[],
  attention: 0,
  lastWhere: null as unknown,
  lastAttentionWhere: null as unknown,
}))

vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    appFeedback: {
      groupBy: async (args: { by: string[]; where: unknown }) => {
        db.lastWhere = args.where
        return args.by[0] === 'rating' ? db.ratings : db.categories
      },
      aggregate: async () => ({ _avg: { rating: db.avg } }),
      count: async (args: { where: unknown }) => { db.lastAttentionWhere = args.where; return db.attention },
      findMany: async () => db.recent,
    },
  },
}))
vi.mock('../../../../src/modules/auth/middleware/auth.js', () => ({
  authenticate: (req: any, res: any, next: () => void) => {
    const token = req.headers.authorization
    if (!token) return res.status(401).json({ error: 'unauthorized' })
    req.user = { id: 'u1', role: String(token).replace('Bearer ', '') }
    next()
  },
}))

import router from '../../../../src/modules/feedback/feedback.router.js'
import { parseSummaryDays } from '../../../../src/modules/feedback/feedback.service.js'

let server: Server
let base = ''
beforeAll(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/feedback', router)
  await new Promise<void>((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/feedback`
})
afterAll(() => { server.close() })
beforeEach(() => {
  db.ratings = [{ rating: 5, _count: { _all: 3 } }, { rating: 1, _count: { _all: 1 } }]
  db.categories = [{ category: 'GOOD', _count: { _all: 3 } }, { category: 'BUG', _count: { _all: 1 } }]
  db.avg = 4.0000001
  db.attention = 1
  db.recent = [{
    id: 'f1', rating: 1, category: 'BUG', text: 'Не відкривається', screen: 'profile', status: 'NEW',
    createdAt: new Date('2026-12-27T10:00:00Z'),
    user: { firstName: 'Ірина', lastName: null, telegramUserName: 'iryna' },
  }]
})

const get = (path: string, role?: string) =>
  fetch(`${base}${path}`, { headers: role ? { authorization: `Bearer ${role}` } : {} })

describe('GET /api/feedback/summary', () => {
  it.each(['USER', 'MENTOR', 'PRODUCT_OWNER', 'ADMIN'])('forbids role %s', async (role) => {
    expect((await get('/summary', role)).status).toBe(403)
  })

  it('requires authentication', async () => {
    expect((await get('/summary')).status).toBe(401)
  })

  it.each(['EXPERT', 'SUPERADMIN'])('returns the summary to %s', async (role) => {
    const res = await get('/summary?days=7', role)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({
      days: 7,
      total: 4,
      needsAttention: 1,
      average: 4,
      byRating: { 1: 1, 2: 0, 3: 0, 4: 0, 5: 3 },
      byCategory: { GOOD: 3, BUG: 1 },
    })
    expect(body.recent[0]).toMatchObject({ id: 'f1', author: 'Ірина', rating: 1, status: 'NEW' })
    expect(JSON.stringify(body)).not.toMatch(/userId|telegramUserId|email/)
  })

  it('counts as needing attention only urgent ratings that no one has taken yet', async () => {
    await get('/summary?days=7', 'EXPERT')
    expect(db.lastAttentionWhere).toMatchObject({
      rating: { lte: 2 },
      status: { in: ['NEW', 'NOTIFIED'] },
      createdAt: { gte: expect.any(Date) },
    })
  })

  it('returns an empty summary without ratings', async () => {
    db.ratings = []; db.categories = []; db.avg = null; db.recent = []
    const body = await (await get('/summary', 'EXPERT')).json()
    expect(body).toMatchObject({ total: 0, average: null, recent: [] })
  })
})

describe('summary period', () => {
  it.each([
    [undefined, 30], ['abc', 30], ['0', 30], ['-5', 30], ['2.5', 30], ['7', 7], ['9999', 365],
  ])('days=%s -> %s', (raw, expected) => {
    expect(parseSummaryDays(raw)).toBe(expected)
  })
})
