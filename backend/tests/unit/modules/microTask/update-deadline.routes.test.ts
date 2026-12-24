import express from 'express'
import type { Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ task: null as any }))
vi.mock('@/db/client.js', () => ({ prisma: { microTask: {
  findFirst: vi.fn(async ({ where }: any) => {
    const t = state.task
    return t && t.id === where.id && t.userId === where.userId && where.status.in.includes(t.status) && !t.isCompleted ? { createdAt: t.createdAt, aiContext: t.aiContext ?? null } : null
  }),
  updateMany: vi.fn(async ({ where, data }: any) => {
    const t = state.task
    if (!t || t.id !== where.id || t.userId !== where.userId || !where.status.in.includes(t.status) || t.isCompleted) return { count: 0 }
    Object.assign(t, data)
    return { count: 1 }
  }),
} } }))
vi.mock('@/modules/ai-mentor/services.js', () => ({}))
vi.mock('@/modules/events/service.js', () => ({}))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({}))
vi.mock('@/modules/assistant/service.js', () => ({}))
vi.mock('@/modules/wheel/controller.js', () => ({ createWheelAssessment: vi.fn() }))
vi.mock('@/products/ab-system/telegram/service.js', () => ({}))
vi.mock('@/modules/gamification/service.js', () => ({}))
vi.mock('@/modules/gamification/triggers.js', () => ({}))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: {} }))
vi.mock('@/modules/microTask/service.js', async () => ({ updateMicroTaskDetails: (await import('@/modules/microTask/actions.js')).updateMicroTaskDetails }))
vi.mock('@/modules/auth/middleware/auth.js', () => ({ authRequired: (req: any, _res: any, next: any) => { req.user = { id: req.header('x-user') || 'owner' }; next() } }))
vi.mock('@/modules/access/guard.js', () => ({ requireClientAccess: (_req: any, _res: any, next: any) => next() }))
vi.mock('@/core/access/behavioralAccess.js', () => ({ requireBehavioralReadAccess: () => (_req: any, _res: any, next: any) => next() }))
vi.mock('@/middleware/productOwnerGuard.js', () => ({ productOwnerGuard: () => (_req: any, _res: any, next: any) => next() }))
vi.mock('@/modules/quota/generation.middleware.js', () => ({ requireGenerationQuota: () => (_req: any, _res: any, next: any) => next() }))
vi.mock('@/modules/microTask/controller.js', () => ({ createResponseHandler: vi.fn(), getResponses: vi.fn(), completeResponseHandler: vi.fn() }))

import router from '@/modules/ai-mentor/routes.js'
import { buildDueDate } from '@/modules/microTask/helpers.js'

let server: Server, url: string
beforeAll(async () => {
  const app = express().use(express.json()).use('/mentor', router)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  url = `http://127.0.0.1:${(server.address() as any).port}/mentor/micro-tasks/task`
})
afterAll(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
beforeEach(() => { state.task = { id: 'task', userId: 'owner', title: 'old', description: 'old', createdAt: new Date(), status: 'active', isCompleted: false, dueAt: buildDueDate(1), originalDueAt: new Date('2030-01-01T00:00:00Z'), daysToComplete: 1, response: { reflection: 'preserved' } } })
async function patch(body: unknown, user = 'owner') { return fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-user': user }, body: JSON.stringify(body) }) }

it.each([2, 7])('saves an ISO deadline for %i calendar days without changing original deadline or response', async days => {
  const dueAt = buildDueDate(days)
  const before = state.task.originalDueAt
  expect((await patch({ title: 'new', description: 'updated', dueAt: dueAt.toISOString() })).status).toBe(200)
  expect(state.task).toMatchObject({ title: 'new', dueAt, daysToComplete: days, originalDueAt: before, response: { reflection: 'preserved' }, aiContext: '{"userSetDueAt":true}' })
})
it('preserves the deadline and duration when dueAt is absent', async () => {
  const dueAt = state.task.dueAt
  expect((await patch({ title: 'new' })).status).toBe(200)
  expect(state.task).toMatchObject({ dueAt, daysToComplete: 1 })
})
it.each(['bad', '2027-02-30T12:00:00Z', '2030-01-01', null, 123, '2000-01-01T00:00:00Z'])('rejects invalid or past dueAt %s without changing the task', async dueAt => {
  const before = structuredClone(state.task)
  expect((await patch({ title: 'new', dueAt })).status).toBe(400)
  expect(state.task).toEqual(before)
})
it('does not update another user’s task or a completed task', async () => {
  expect((await patch({ title: 'new', dueAt: buildDueDate(2).toISOString() }, 'other')).status).toBe(404)
  state.task.status = 'done'; state.task.isCompleted = true
  const before = structuredClone(state.task)
  expect((await patch({ title: 'new', dueAt: buildDueDate(2).toISOString() })).status).toBe(404)
  expect(state.task).toEqual(before)
})
it('preserves an expired task and allows an active manual task', async () => {
  state.task.status = 'expired'
  const before = structuredClone(state.task)
  expect((await patch({ title: 'new', dueAt: buildDueDate(2).toISOString() })).status).toBe(404)
  expect(state.task).toEqual(before)
  state.task.status = 'manual'
  expect((await patch({ title: 'new', dueAt: buildDueDate(2).toISOString() })).status).toBe(200)
  expect(state.task).toMatchObject({ status: 'manual', daysToComplete: 2, originalDueAt: before.originalDueAt })
})
