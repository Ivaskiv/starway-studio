import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'
const analysis = vi.hoisted(() => vi.fn(async (_value: unknown) => ({ main_insight: 'test' })))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: analysis }))
vi.mock('@/modules/daily-cycle/entry.js', () => ({ syncUserStateFromEntry: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/lib/db/dailyCache.js', () => ({ invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedEntryByDate: vi.fn() }))
const enabled = process.env.RUN_EVENING_RESPONSE_INTEGRATION === '1'
let db: PrismaClient
const owner = randomUUID(), other = randomUUID(), expert = randomUUID(), entry = randomUUID()
beforeAll(async () => {
  if (!enabled) return
  const url = new URL(process.env.DATABASE_URL ?? '')
  if (process.env.NODE_ENV !== 'test' || process.env.STARWAY_ISOLATED_DB_TEST !== '1' || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw Error('Unsafe test target')
  db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })
  const runtime = await import('@starway/db')
  const target = runtime.getRuntimePrismaDatasourceTarget()
  if (target.host !== '127.0.0.1' || target.port !== '55432') throw Error('Unsafe application target')
  const rows = await runtime.prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
  if (rows[0]?.name !== 'starway_payment_test') throw Error('Unsafe database')
  await db.expert.create({ data: { id: expert, email: `${expert}@example.invalid`, displayName: 'Test' } })
  for (const id of [owner, other]) await db.user.create({ data: { id, email: `${id}@example.invalid`, expertId: expert } })
}, 30000)
afterAll(async () => {
  if (!db) return
  await db.microTask.deleteMany({ where: { userId: { in: [owner, other] } } })
  await db.dailyEntry.deleteMany({ where: { userId: owner } })
  await db.annualStrategyMap.deleteMany({ where: { userId: owner } })
  await db.user.deleteMany({ where: { id: { in: [owner, other] } } })
  await db.expert.deleteMany({ where: { id: expert } })
  await db.$disconnect()
}, 30000)
it.skipIf(!enabled)('selects only same-user consented completed results and saves only one analysis on retry', async () => {
  const { getJournalDayAnchor } = await import('@/modules/daily-cycle/helpers.js')
  const { saveDailySession } = await import('@/modules/daily-cycle/session.js')
  const now = new Date(), date = getJournalDayAnchor(now)
  await db.dailyEntry.create({ data: { id: entry, userId: owner, expertId: expert, date, content: { morning: { focus: 'focus' } } } })
  const map = await db.annualStrategyMap.create({ data: { userId: owner, year: now.getFullYear(), status: 'active' } })
  await db.strategyGoal.create({ data: { mapId: map.id, title: 'goal', sphere: 'focus', monthlyActions: [], progress: 42, status: 'active' } })
  for (const item of [
    { owner, title: 'allowed', text: 'ALLOW_TEXT', completed: true, consent: true },
    { owner, title: 'private', text: 'PRIVATE_TEXT', completed: true, consent: false },
    { owner, title: 'draft', text: 'DRAFT_TEXT', completed: false, consent: true },
    { owner: other, title: 'foreign', text: 'FOREIGN_TEXT', completed: true, consent: true },
  ]) {
    const task = await db.microTask.create({ data: { userId: item.owner, title: item.title, status: 'done', isCompleted: true, ...(item.owner === owner ? { generatedFromEntryId: entry } : {}) } })
    await db.microTaskResponse.create({ data: { userId: item.owner, microTaskId: task.id, reflection: item.text, completed: item.completed, allowAnalysis: item.title === 'private' ? true : item.consent, completedAt: item.completed ? now : null } })
    if (item.title === 'private') await db.microTaskResponse.update({ where: { microTaskId: task.id }, data: { allowAnalysis: false } })
  }
  await saveDailySession(owner, { session: 'evening', date: date.toISOString(), answers: { win: 'win' }, finalize: true })
  const context = analysis.mock.calls[0][0] as any
  expect(JSON.stringify(context)).toContain('ALLOW_TEXT')
  expect(JSON.stringify(context)).not.toMatch(/PRIVATE_TEXT|DRAFT_TEXT|FOREIGN_TEXT/)
  expect(context.goalsProgress).toEqual([expect.objectContaining({ title: 'goal', progress: 42 })])
  await saveDailySession(owner, { session: 'evening', date: date.toISOString(), answers: { win: 'win' }, finalize: true })
  expect(analysis).toHaveBeenCalledTimes(1)
}, 30000)
