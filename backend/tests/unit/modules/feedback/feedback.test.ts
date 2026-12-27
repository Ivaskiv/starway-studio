import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Server } from 'node:http'
import { Prisma } from '@starway/db/prisma-client'

const mock = vi.hoisted(() => ({ create: vi.fn(), failWith: null as Error | null }))
// A plain wrapper rejects outside vi.fn, whose result tracking reports handled rejections as unhandled.
vi.mock('../../../../src/db/client.js', () => ({
  prisma: { appFeedback: { create: (args: unknown) => (mock.failWith ? Promise.reject(mock.failWith) : mock.create(args)) } },
}))
vi.mock('../../../../src/modules/auth/middleware/auth.js', () => ({
  authenticate: (req: any, res: any, next: () => void) => {
    if (req.headers.authorization !== 'Bearer test') return res.status(401).json({ error: 'unauthorized' })
    req.user = { id: 'user-1' }
    next()
  },
}))

import router from '../../../../src/modules/feedback/feedback.router.js'
import { feedbackDedupeKey, parseFeedbackInput } from '../../../../src/modules/feedback/feedback.service.js'

const valid = { rating: 5, category: 'GOOD' }

describe('feedback input validation', () => {
  it.each([
    ['rating below range', { ...valid, rating: 0 }],
    ['rating above range', { ...valid, rating: 6 }],
    ['non-integer rating', { ...valid, rating: 4.5 }],
    ['rating as string', { ...valid, rating: '5' }],
    ['unknown category', { ...valid, category: 'OTHER' }],
    ['low rating without text', { rating: 2, category: 'CHANGE' }],
    ['low rating with too short text', { rating: 3, category: 'CHANGE', text: ' a ' }],
    ['text over the limit', { ...valid, text: 'x'.repeat(2001) }],
    ['unknown source', { ...valid, source: 'EMAIL' }],
    ['unsafe screen value', { ...valid, screen: '../etc' }],
    ['body is not an object', 'rating'],
  ])('rejects %s', (_name, body) => {
    expect(parseFeedbackInput(body)).toBeNull()
  })

  it('accepts a high rating without text and normalises optional fields', () => {
    expect(parseFeedbackInput(valid)).toEqual({ rating: 5, category: 'GOOD', text: null, screen: null, source: 'MINI_APP' })
  })

  it('requires and trims the text for ratings up to 3', () => {
    expect(parseFeedbackInput({ rating: 2, category: 'CHANGE', text: '  Складно знайти розділ  ', screen: 'goals', source: 'TELEGRAM' }))
      .toEqual({ rating: 2, category: 'CHANGE', text: 'Складно знайти розділ', screen: 'goals', source: 'TELEGRAM' })
  })

  it('uses one key per journal day', () => {
    expect(feedbackDedupeKey(new Date('2026-12-27T10:00:00Z'))).toBe('day:2026-12-27')
    expect(feedbackDedupeKey(new Date('2026-12-27T10:00:00Z'))).toBe(feedbackDedupeKey(new Date('2026-12-27T11:30:00Z')))
  })
})

describe('POST feedback route', () => {
  let server: Server
  let url: string
  beforeAll(async () => {
    const app = express()
    app.use(express.json(), router)
    server = await new Promise<Server>(resolve => { const running = app.listen(0, '127.0.0.1', () => resolve(running)) })
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
  })
  afterAll(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  beforeEach(() => { mock.create.mockReset(); mock.failWith = null })

  const post = (body: unknown, auth = true) => fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer test' } : {}) },
    body: JSON.stringify(body),
  })

  it('requires authentication', async () => {
    expect((await post(valid, false)).status).toBe(401)
    expect(mock.create).not.toHaveBeenCalled()
  })

  it('rejects invalid input without touching the database', async () => {
    const result = await post({ rating: 1, category: 'BUG' })
    expect(result.status).toBe(400)
    expect(await result.json()).toEqual({ error: 'invalid_feedback' })
    expect(mock.create).not.toHaveBeenCalled()
  })

  it('stores feedback for the authenticated user only, ignoring a userId from the body', async () => {
    mock.create.mockResolvedValue({ id: 'fb-1' })
    const result = await post({ ...valid, userId: 'someone-else', status: 'DONE' })
    expect(result.status).toBe(201)
    expect(await result.json()).toEqual({ success: true, id: 'fb-1' })
    const data = mock.create.mock.calls[0][0].data
    expect(data).toMatchObject({ userId: 'user-1', rating: 5, category: 'GOOD', source: 'MINI_APP' })
    expect(data.dedupeKey).toMatch(/^day:\d{4}-\d{2}-\d{2}$/)
    expect(data).not.toHaveProperty('status')
  })

  it('answers 409 on a second submission the same day and creates no duplicate', async () => {
    mock.failWith = new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' })
    const result = await post(valid)
    expect(result.status).toBe(409)
    expect(await result.json()).toEqual({ error: 'daily_limit' })
  })

  it('does not hide unexpected database errors', async () => {
    mock.failWith = new Error('db down')
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect((await post(valid)).status).toBe(500)
    quiet.mockRestore()
  })

  it('logs the error class, code and first stack frame without echoing the message', async () => {
    const error = Object.assign(new TypeError('secret user text 12345'), { code: 'P2021' })
    mock.failWith = error
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect((await post({ ...valid, text: 'secret user text 12345' })).status).toBe(500)
    const payload = logged.mock.calls.find((call) => call[0] === '[feedback] submit failed')?.[1]
    logged.mockRestore()
    expect(payload).toMatchObject({ name: 'TypeError', code: 'P2021' })
    expect(typeof payload.at).toBe('string')
    expect(JSON.stringify(payload)).not.toContain('secret user text')
  })
})
