import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@starway/db/prisma-client'
import type { Response, NextFunction } from 'express'
import type { AuthenticatedRequest } from '@/types/globalTypes.js'

const state = vi.hoisted(() => ({ db: null as PrismaClient | null }))
vi.mock('../../src/db/client.js', () => ({ get prisma() { return state.db } }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: vi.fn(async () => ({ choices: [{ message: { content: '{"statement":"Modified","identityStatement":"Modified"}' } }] })) } } } }))
vi.mock('@/core/orchestrator/userState.js', () => ({ updateUserState: () => ({ behaviorTags: [], stage: 'ready' }) }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: vi.fn() }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn(async () => null) }))

describe.skipIf(process.env.RUN_WEBMAP_RLS_ISOLATED !== '1')('Vision owner isolation on disposable PostgreSQL', () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/goal_ux_isolated' || url.username !== 'postgres') throw new Error('Unsafe database target')
    state.db = new PrismaClient({ datasources: { db: { url: url.toString() } } })
  })
  afterAll(async () => { await state.db?.$disconnect() })
  it('does not let an authenticated user update another user’s vision and map', async () => {
    const db = state.db!
    const victim = await db.user.create({ data: { email: `victim-${randomUUID()}@example.invalid` } })
    const attacker = await db.user.create({ data: { email: `attacker-${randomUUID()}@example.invalid` } })
    const map = await db.annualStrategyMap.create({ data: { userId: victim.id, year: 2099, status: 'active', vision: 'Original' } })
    const vision = await db.visionStatement.create({ data: { userId: victim.id, statement: 'Original', questionnaire: {} } })
    const { updateVision } = await import('../../src/modules/vision/controller.js')
    const status = vi.fn().mockReturnThis(), json = vi.fn().mockReturnThis(), next = vi.fn()
    const req = { user: { id: attacker.id }, body: { id: vision.id, idealLife: 'Other', noLongerNormal: 'Other', pointB: 'Other' } } as unknown as AuthenticatedRequest
    await updateVision(req, { status, json } as unknown as Response, next as NextFunction)
    const savedVision = await db.visionStatement.findUniqueOrThrow({ where: { id: vision.id } })
    const savedMap = await db.annualStrategyMap.findUniqueOrThrow({ where: { id: map.id } })
    expect({ status: status.mock.calls[0]?.[0], statement: savedVision.statement, mapVision: savedMap.vision }).toEqual({ status: 404, statement: 'Original', mapVision: 'Original' })
  }, 30000)
})
