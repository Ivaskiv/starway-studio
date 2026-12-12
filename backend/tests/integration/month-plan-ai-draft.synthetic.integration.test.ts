import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'

const state = vi.hoisted(() => ({ gate: vi.fn(), map: vi.fn(), previous: vi.fn(), upsert: vi.fn(), provider: vi.fn(), user: vi.fn() }))
vi.mock('@/core/governance/featureFlags.js', () => ({ resolveFeatureGate: state.gate }))
vi.mock('@starway/db', () => ({ prisma: {
  user: { findUnique: state.user },
  annualStrategyMap: { findUnique: state.map },
  monthlyStrategyReview: { findUnique: state.previous, upsert: state.upsert },
} }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: state.provider } } } }))
vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

describe('synthetic month-plan AI HTTP path', () => {
  let server: Server
  let url: string
  beforeAll(async () => {
    const { generateMonthPlanAiDraftHandler } = await import('@/modules/web-map/web-map.controller.js')
    const app = express()
    app.use(express.json())
    app.post('/month-plans/:year/:month/ai-draft', (req, res) => {
      Object.assign(req, { user: { id: 'synthetic-owner' } })
      return generateMonthPlanAiDraftHandler(req as any, res)
    })
    server = await new Promise<Server>((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No test listener')
    url = `http://127.0.0.1:${address.port}/month-plans/2026/2/ai-draft`
  })
  afterAll(async () => { if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) })
  afterEach(() => vi.unstubAllEnvs())
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('NODE_ENV', 'development')
    state.user.mockResolvedValue({ role: 'SUPERADMIN' })
    state.gate.mockReturnValue({ enabled: false })
    state.map.mockResolvedValue({ id: 'synthetic-map', status: 'active', goals: [{ id: 'synthetic-goal', title: 'Synthetic goal', monthlyActions: ['Synthetic action'], progress: 0 }], monthlyReviews: [] })
    state.previous.mockResolvedValue(null)
  })
  const post = (body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const body = { goalId: 'synthetic-goal', consent: true }

  it('returns a validated draft without persisting it', async () => {
    state.provider.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ focus: 'Synthetic focus', actions: ['First action', 'Second action'] }) } }] })
    const response = await post(body)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ draft: { goalId: 'synthetic-goal', focus: 'Synthetic focus', actions: ['First action', 'Second action'] } })
    expect(state.provider).toHaveBeenCalledOnce()
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it('rejects missing consent and unapproved release before provider or persistence', async () => {
    const noConsent = await post({ goalId: body.goalId })
    expect(noConsent.status).toBe(400)
    expect(await noConsent.json()).toEqual({ error: 'MONTH_PLAN_AI_CONSENT_REQUIRED' })
    expect(state.gate).not.toHaveBeenCalled()
    vi.stubEnv('NODE_ENV', 'production')
    const blocked = await post(body)
    expect(blocked.status).toBe(423)
    expect(await blocked.json()).toEqual({ error: 'MONTH_PLAN_AI_AUTHORIZATION_PENDING' })
    expect(state.map).not.toHaveBeenCalled()
    expect(state.provider).not.toHaveBeenCalled()
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it('allows authenticated development SUPERADMIN traffic through a proxy, but headers cannot grant a role', async () => {
    state.provider.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ focus: 'Synthetic focus', actions: ['First action', 'Second action'] }) } }] })
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.1' }, body: JSON.stringify(body) })
    expect(response.status).toBe(200)
    state.user.mockResolvedValue({ role: 'USER' })
    const spoofed = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'x-role': 'SUPERADMIN' }, body: JSON.stringify(body) })
    expect(spoofed.status).toBe(423)
    expect(state.provider).toHaveBeenCalledOnce()
  })

  it('rejects invalid provider output without persisting it', async () => {
    state.provider.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ focus: 'Synthetic focus', actions: ['Only one'] }) } }] })
    const response = await post(body)
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'INVALID_MONTH_PLAN_DRAFT_OUTPUT' })
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it('blocks a real governance decision even if the environment requests activation', async () => {
    const { resolveFeatureGate } = await vi.importActual<typeof import('@/core/governance/featureFlags.js')>('@/core/governance/featureFlags.js')
    state.gate.mockImplementation(resolveFeatureGate)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('FEATURE_MONTH_PLAN_AI_EXTERNAL_PROCESSING', 'true')
    const response = await post(body)
    expect(response.status).toBe(423)
    expect(await response.json()).toEqual({ error: 'MONTH_PLAN_AI_AUTHORIZATION_PENDING' })
    expect(state.map).not.toHaveBeenCalled()
    expect(state.provider).not.toHaveBeenCalled()
  })
})
