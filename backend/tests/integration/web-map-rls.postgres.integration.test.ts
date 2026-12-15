import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as PrismaClient | null }))
vi.mock('@starway/db', () => ({ get prisma() { return state.db } }))
vi.mock('@/lib/openai.js', () => ({ openai: {} }))
vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

const tables = ['AnnualStrategyMap', 'StrategyGoal', 'MonthlyStrategyReview', 'VisionStatement'] as const
const roles = ['anon', 'authenticated'] as const

describe.skipIf(process.env.RUN_WEBMAP_RLS_ISOLATED !== '1')('WEB map role isolation on disposable PostgreSQL', () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/goal_ux_isolated' || url.username !== 'postgres') throw new Error('Unsafe database target')
    state.db = new PrismaClient({ datasources: { db: { url: url.toString() } } })
    const db = await state.db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
    if (db[0]?.name !== 'goal_ux_isolated') throw new Error('Unsafe database name')
  })
  afterAll(async () => { await state.db?.$disconnect() })

  it.each(roles)('denies %s every table privilege and a real SELECT', async role => {
    const db = state.db!
    for (const table of tables) {
      const privileges = await db.$queryRawUnsafe<Array<{ allowed: boolean }>>(
        'SELECT has_table_privilege($1, $2, $3) AS allowed', role, `public."${table}"`, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER',
      )
      expect(privileges[0].allowed).toBe(false)
      await expect(db.$transaction(async tx => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`)
        await tx.$queryRawUnsafe(`SELECT id FROM "public"."${table}" LIMIT 1`)
      })).rejects.toThrow()
    }
  })

  it('keeps RLS enabled and the backend owner able to access only its own map', async () => {
    const db = state.db!
    const rls = await db.$queryRaw<Array<{ name: string; enabled: boolean }>>`SELECT relname AS name, relrowsecurity AS enabled FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ('AnnualStrategyMap','StrategyGoal','MonthlyStrategyReview','VisionStatement')`
    expect(rls).toHaveLength(4)
    expect(rls.every(item => item.enabled)).toBe(true)
    const owner = await db.user.create({ data: { email: `rls-owner-${randomUUID()}@example.invalid` } })
    const other = await db.user.create({ data: { email: `rls-other-${randomUUID()}@example.invalid` } })
    const map = await db.annualStrategyMap.create({ data: { userId: owner.id, year: 2099, status: 'active' } })
    const goal = await db.strategyGoal.create({ data: { mapId: map.id, title: 'Приватна ціль', sphere: 'health', monthlyActions: [], progress: 42 } })
    const { getWebMap, updateGoalProgress, editWebMapGoal, deleteWebMapGoal } = await import('../../src/modules/web-map/web-map.service.js')
    expect((await getWebMap(owner.id))?.goals.map(item => item.id)).toEqual([goal.id])
    expect(await getWebMap(other.id)).toBeNull()
    expect(await updateGoalProgress(other.id, goal.id, 100)).toBeNull()
    expect(await editWebMapGoal(other.id, goal.id, { title: 'Стороння зміна', description: '', actions: [] })).toBeNull()
    expect(await deleteWebMapGoal(other.id, goal.id)).toBe(false)
    expect((await db.strategyGoal.findUniqueOrThrow({ where: { id: goal.id } })).progress).toBe(42)
  }, 30000)
})
