import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Server } from 'node:http'

const fixture = vi.hoisted(() => {
  process.env.JWT_ACCESS_SECRET ||= 'journey-integration-access-secret'
  process.env.JWT_REFRESH_SECRET ||= 'journey-integration-refresh-secret'
  const users: Record<string, { id: string; role: 'USER' | 'SUPERADMIN' | 'EXPERT'; activeRole: 'USER'; email: null; expertId: null }> = {
    'journey-user': { id: 'journey-user', role: 'USER', activeRole: 'USER', email: null, expertId: null },
    'journey-admin': { id: 'journey-admin', role: 'SUPERADMIN', activeRole: 'USER', email: null, expertId: null },
    'journey-expert': { id: 'journey-expert', role: 'EXPERT', activeRole: 'USER', email: null, expertId: null },
  }
  return { users, reads: [] as string[] }
})

vi.mock('@/lib/db/userCache.js', async (importOriginal) => ({
  ...await importOriginal<object>(),
  getCachedAuthUser: async (id: string) => fixture.users[id] ?? null,
}))

vi.mock('@/db/client.js', () => ({
  prisma: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => {
      fixture.reads.push(where.id)
      if (!fixture.users[where.id]) return null
      return { createdAt: new Date('2026-01-01'), telegramLinkedAt: null, lifecycleState: 'TEST_DONE', firstName: null,
        testResultType: where.id === 'journey-user' ? 'state' : 'goal', testStartedAt: null,
        testCompletedAt: new Date('2026-01-02'), settings: {} }
    } },
    productSubscription: { findMany: async ({ where }: { where: { userId: string } }) => { fixture.reads.push(where.userId); return [] } },
    courseEnrollment: { findMany: async ({ where }: { where: { userId: string } }) => { fixture.reads.push(where.userId); return [] } },
    zoomSessionAttendee: { findMany: async ({ where }: { where: { userId: string } }) => { fixture.reads.push(where.userId); return [] } },
    event: { findFirst: async ({ where }: { where: { userId: string } }) => { fixture.reads.push(where.userId); return null } },
  },
  withRetry: async (fn: () => Promise<unknown>) => fn(),
}))
vi.mock('@/modules/subscriptions/payments/focus-access.js', async (importOriginal) => ({
  ...await importOriginal<object>(),
  getUserAccessState: async (id: string) => { fixture.reads.push(id); return { state: 'NO_ACCESS', isActive: false, hasFocus: false, expiresAt: null } },
}))

describe('GET /api/user-journey authenticated HTTP boundary', () => {
  let server: Server
  let base: string
  let userToken: string
  let adminToken: string
  let expertToken: string
  beforeAll(async () => {
    const { generateAccessToken } = await import('@/modules/auth/service/tokens.js')
    userToken = generateAccessToken(fixture.users['journey-user'])
    adminToken = generateAccessToken(fixture.users['journey-admin'])
    expertToken = generateAccessToken({ ...fixture.users['journey-expert'], role: 'SUPERADMIN' })
    const { createApp } = await import('@/app.js')
    server = await new Promise<Server>((resolve, reject) => {
      const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance))
      instance.on('error', reject)
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('HTTP server unavailable')
    base = `http://127.0.0.1:${address.port}`
  }, 30000)
  afterAll(async () => { if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) })
  beforeEach(() => { fixture.reads.length = 0 })
  it.each([['USER', 'journey-user', 'СТАН'], ['SUPERADMIN', 'journey-admin', 'ЦІЛЬ']])('returns the %s subject’s own saved result and access', async (role, id, result) => {
    const token = role === 'USER' ? userToken : adminToken
    const response = await fetch(`${base}/api/user-journey?userId=${role === 'USER' ? 'journey-admin' : 'journey-user'}`, { headers: { authorization: `Bearer ${token}` } })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.current.result.title).toBe(result)
    expect(body.access.focus).toBe('не активний')
    expect(fixture.reads.length).toBeGreaterThan(0)
    expect(fixture.reads.every((read) => read === id)).toBe(true)
  })
  it('denies a non-allowed persisted role even if its signed token claims SUPERADMIN', async () => {
    const response = await fetch(`${base}/api/user-journey`, { headers: { authorization: `Bearer ${expertToken}` } })
    expect(response.status).toBe(403)
    expect(fixture.reads).toEqual([])
  })
  it.each([undefined, 'Bearer invalid', 'Bearer forged.invalid.signature'])('rejects missing or invalid credentials', async (authorization) => {
    const response = await fetch(`${base}/api/user-journey`, { headers: authorization ? { authorization } : {} })
    expect(response.status).toBe(401)
    expect(fixture.reads).toEqual([])
  })
})
