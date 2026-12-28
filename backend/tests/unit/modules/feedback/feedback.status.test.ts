import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Server } from 'node:http'

const db = vi.hoisted(() => ({
  count: 1,
  calls: [] as Array<{ where: unknown; data: unknown }>,
  fail: false,
}))

vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    appFeedback: {
      updateMany: async (args: { where: unknown; data: unknown }) => {
        db.calls.push(args)
        if (db.fail) throw new Error('db down')
        return { count: db.count }
      },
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
import {
  isFeedbackId,
  parseCoachFeedbackStatus,
} from '../../../../src/modules/feedback/feedback.service.js'

const ID = '0b9d8a4e-3c52-4a0e-9d57-6f1c2a7e8b10'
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
  db.count = 1
  db.calls = []
  db.fail = false
})

const patch = (id: string, body: unknown, role?: string) =>
  fetch(`${base}/${id}/status`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...(role ? { authorization: `Bearer ${role}` } : {}) },
    body: JSON.stringify(body),
  })

describe('PATCH /api/feedback/:id/status', () => {
  it('requires authentication', async () => {
    expect((await patch(ID, { status: 'DONE' })).status).toBe(401)
    expect(db.calls).toHaveLength(0)
  })

  it.each(['USER', 'MENTOR', 'PRODUCT_OWNER', 'ADMIN'])('forbids role %s without touching the database', async (role) => {
    expect((await patch(ID, { status: 'DONE' }, role)).status).toBe(403)
    expect(db.calls).toHaveLength(0)
  })

  it.each(['EXPERT', 'SUPERADMIN'])('lets %s take a feedback into work and close it', async (role) => {
    for (const status of ['IN_PROGRESS', 'DONE']) {
      const res = await patch(ID, { status }, role)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ success: true, status })
    }
    expect(db.calls).toEqual([
      { where: { id: ID }, data: { status: 'IN_PROGRESS' } },
      { where: { id: ID }, data: { status: 'DONE' } },
    ])
  })

  it('is idempotent: repeating the same status succeeds', async () => {
    expect((await patch(ID, { status: 'DONE' }, 'EXPERT')).status).toBe(200)
    expect((await patch(ID, { status: 'DONE' }, 'EXPERT')).status).toBe(200)
  })

  it.each(['NEW', 'NOTIFIED', 'done', '', null, 5, undefined])('rejects the status %j', async (status) => {
    expect((await patch(ID, { status }, 'EXPERT')).status).toBe(400)
    expect(db.calls).toHaveLength(0)
  })

  it('rejects a missing body', async () => {
    const res = await fetch(`${base}/${ID}/status`, { method: 'PATCH', headers: { authorization: 'Bearer EXPERT' } })
    expect(res.status).toBe(400)
  })

  it.each(['abc', '123', 'not-a-uuid-at-all-not-a-uuid-at-all-x', `${ID}0`])('rejects the id %j', async (id) => {
    expect((await patch(id, { status: 'DONE' }, 'EXPERT')).status).toBe(400)
    expect(db.calls).toHaveLength(0)
  })

  it('answers 404 for an unknown feedback', async () => {
    db.count = 0
    expect((await patch(ID, { status: 'DONE' }, 'EXPERT')).status).toBe(404)
  })

  it('answers 500 without leaking details when the database fails', async () => {
    db.fail = true
    const res = await patch(ID, { status: 'DONE' }, 'EXPERT')
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'feedback_status_failed' })
  })
})

describe('status helpers', () => {
  it('accepts only the coach-settable statuses', () => {
    expect(parseCoachFeedbackStatus('IN_PROGRESS')).toBe('IN_PROGRESS')
    expect(parseCoachFeedbackStatus('DONE')).toBe('DONE')
    for (const value of ['NEW', 'NOTIFIED', 'done', '', null, undefined, 1, {}]) {
      expect(parseCoachFeedbackStatus(value)).toBeNull()
    }
  })

  it('accepts only uuid-shaped ids', () => {
    expect(isFeedbackId(ID)).toBe(true)
    expect(isFeedbackId(ID.toUpperCase())).toBe(true)
    for (const value of ['', 'abc', null, undefined, 5, `${ID}x`]) expect(isFeedbackId(value)).toBe(false)
  })
})
