import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as PrismaClient | null }))
vi.mock('../../src/db/client.js', () => ({ get prisma() { return state.db } }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: vi.fn(async () => ({ choices: [{ message: { content: JSON.stringify({ statement: 'Оновлене бачення', identityStatement: 'Нова ідентичність' }) } }] })) } } } }))
vi.mock('@/core/orchestrator/userState.js', () => ({ updateUserState: () => ({ behaviorTags: [], stage: 'ready' }) }))

const answers = { idealLife: 'Нове бачення', noLongerNormal: 'Старі звички', pointB: 'Новий результат' }

describe.skipIf(process.env.RUN_VISION_HISTORY_ISOLATED !== '1')('Vision history on isolated PostgreSQL', () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/vision_history_isolated' || url.username !== 'postgres') throw new Error('Unsafe database target')
    state.db = new PrismaClient({ datasources: { db: { url: url.toString() } } })
    const rows = await state.db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
    if (rows[0]?.name !== 'vision_history_isolated') throw new Error('Unsafe database name')
  })
  afterAll(async () => { await state.db?.$disconnect() })

  it.each([false, true])('preserves persisted goals, plans, tasks and system structure with archived=%s', async archived => {
    const db = state.db!
    const { buildFallbackVisionSystem, serializeVisionSystemContent, parseVisionSystemContent } = await import('../../src/modules/vision/system.js')
    const { updateVisionStatement, getLatestVision } = await import('../../src/modules/vision/service.js')
    const user = await db.user.create({ data: { email: `vision-${randomUUID()}@example.invalid` } })
    const map = await db.annualStrategyMap.create({ data: { userId: user.id, year: 2099, status: 'active', vision: 'Старе бачення' } })
    const main = await db.strategyGoal.create({ data: { mapId: map.id, sphere: 'health', title: 'Головна ціль', monthlyActions: ['Дія'], progress: 47, isMain: true } })
    const second = await db.strategyGoal.create({ data: { mapId: map.id, sphere: 'mind', title: 'Збережена ціль', monthlyActions: ['Крок'], progress: 23, archivedAt: archived ? new Date('2026-01-01T00:00:00Z') : null } })
    await db.annualStrategyMap.update({ where: { id: map.id }, data: { mainGoalId: main.id } })
    const review = await db.monthlyStrategyReview.create({ data: { mapId: map.id, month: 1, year: 2099, goalIds: [main.id, second.id], status: 'done', doneActions: ['Зроблено'], completedActions: ['Зроблено'], aiAnalysis: 'Історичний аналіз' } })
    const task = await db.microTask.create({ data: { userId: user.id, title: 'Виконане завдання', isCompleted: true, status: 'done' } })
    const oldSystem = buildFallbackVisionSystem({ idealLife: 'До', noLongerNormal: 'Старе', pointB: 'Мета' }, [])
    const initial = await db.visionStatement.create({ data: { userId: user.id, statement: 'Старе бачення', questionnaire: answers, content: serializeVisionSystemContent(oldSystem) } })
    const goalsBefore = await db.strategyGoal.findMany({ where: { mapId: map.id }, orderBy: { id: 'asc' } })
    await updateVisionStatement(initial.id, answers)
    await db.$disconnect()
    state.db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })
    const reopened = state.db
    expect(await reopened.strategyGoal.findMany({ where: { mapId: map.id }, orderBy: { id: 'asc' } })).toEqual(goalsBefore)
    expect(await reopened.monthlyStrategyReview.findUnique({ where: { id: review.id } })).toEqual(review)
    expect(await reopened.microTask.findUnique({ where: { id: task.id } })).toEqual(task)
    const mapAfter = await reopened.annualStrategyMap.findUniqueOrThrow({ where: { id: map.id } })
    expect(mapAfter.mainGoalId).toBe(main.id)
    expect(mapAfter.vision).toBe('Оновлене бачення')
    const persisted = await getLatestVision(user.id)
    expect(persisted?.statement).toBe('Оновлене бачення')
    expect(persisted?.idealLife).toBe(answers.idealLife)
    const savedVision = await reopened.visionStatement.findUniqueOrThrow({ where: { id: initial.id } })
    const savedSystem = parseVisionSystemContent(savedVision.content)
    expect(savedSystem?.goals).toEqual(oldSystem.goals)
    expect(savedSystem?.graph).toEqual(oldSystem.graph)
  }, 30000)

  it('rolls back the map update if the vision write fails', async () => {
    const db = state.db!
    const user = await db.user.create({ data: { email: `vision-rollback-${randomUUID()}@example.invalid` } })
    const map = await db.annualStrategyMap.create({ data: { userId: user.id, year: 2099, status: 'active', vision: 'До оновлення' } })
    const vision = await db.visionStatement.create({ data: { userId: user.id, statement: 'До оновлення', questionnaire: answers } })
    const failing = db.$extends({ query: { visionStatement: { async update() { throw new Error('injected vision failure') } } } })
    state.db = failing as unknown as PrismaClient
    const { updateVisionStatement } = await import('../../src/modules/vision/service.js')
    await expect(updateVisionStatement(vision.id, answers)).rejects.toThrow('injected vision failure')
    state.db = db
    expect((await db.annualStrategyMap.findUniqueOrThrow({ where: { id: map.id } })).vision).toBe('До оновлення')
    expect((await db.visionStatement.findUniqueOrThrow({ where: { id: vision.id } })).statement).toBe('До оновлення')
  }, 30000)
})
