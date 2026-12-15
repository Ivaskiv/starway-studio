import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ vision: vi.fn(), map: vi.fn(), update: vi.fn(), findGoal: vi.fn(), raw: vi.fn() }))
vi.mock('@starway/db', () => ({ prisma: { visionStatement: { findFirst: state.vision }, annualStrategyMap: { findUnique: state.map }, strategyGoal: { updateMany: state.update, findFirst: state.findGoal }, $queryRawUnsafe: state.raw } }))
vi.mock('@/lib/openai.js', () => ({ openai: {} }))
vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

describe('WEB map owner and persisted progress', () => {
  beforeEach(() => { vi.clearAllMocks(); state.vision.mockResolvedValue(null) })
  it.each(['draft', 'active', 'completed'])('returns the persisted %s status even when goals exist', async (status) => {
    state.map.mockResolvedValue({ id: 'map', userId: 'owner', year: 2026, status, goals: [{ id: 'goal', sphere: 'health', title: 'Goal', description: null, monthlyActions: [], priority: 0 }], monthlyReviews: [] })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')
    const { toWebMap } = await import('@/modules/web-map/utils/mappers.js')
    expect(toWebMap((await getWebMap('owner'))!).status).toBe(status)
    expect(state.update).not.toHaveBeenCalled()
  })
  it('reads persisted status in the compatibility fallback', async () => {
    state.map.mockRejectedValueOnce({ code: 'P2022', meta: { column: 'StrategyGoal.createRequestId' } })
    state.raw.mockImplementation((query: string) => {
      if (query.includes('FROM "AnnualStrategyMap"')) {
        expect(query).toContain('"status"')
        return Promise.resolve([{ id: 'map', userId: 'owner', year: 2026, status: 'draft', mainGoalId: null }])
      }
      if (query.includes('information_schema.columns')) return Promise.resolve([])
      if (query.includes('FROM "StrategyGoal"')) return Promise.resolve([{ id: 'goal', sphere: 'health', title: 'Goal', description: null, monthlyActions: [], priority: 0 }])
      return Promise.resolve([])
    })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')
    expect((await getWebMap('owner'))?.status).toBe('draft')
  })
  it('returns persisted progress and status from the owner’s map', async () => {
    state.map.mockResolvedValue({ userId: 'owner', goals: [{ id: 'goal', sphere: 'health', title: 'Goal', description: null, monthlyActions: [], priority: 0, progress: 72, status: 'on_track', targetMonth: 6 }], monthlyReviews: [] })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')
    const map = await getWebMap('owner')
    expect(map?.goals[0]).toEqual(expect.objectContaining({ progress: 72, status: 'on_track', targetMonth: 6 }))
    expect(state.map).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'owner' } }))
  })
  it('returns persisted monthly focus and actions without replacing them with empty DTO values', async () => {
    state.map.mockResolvedValue({
      userId: 'owner',
      goals: [],
      monthlyReviews: [{
        id: 'month', month: 1, year: 2026, aiAnalysis: null,
        focus: 'Стабілізувати сферу «Духовність»',
        actions: ['Визначити ритм'], goalIds: ['goal'], status: 'active',
        doneActions: [], missedActions: [], nextMonthRec: null,
        completedActions: [], skippedActions: [], nextStepsByAi: null,
      }],
    })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')

    await expect(getWebMap('owner')).resolves.toEqual(expect.objectContaining({
      monthlyReviews: [expect.objectContaining({
        focus: 'Стабілізувати сферу «Духовність»',
        actions: ['Визначити ритм'], goalIds: ['goal'], status: 'active',
      })],
    }))
  })
  it('preserves a user-confirmed primary goal instead of recalculating it from the AI suggestion', async () => {
    state.map.mockResolvedValue({
      userId: 'owner',
      mainGoalId: 'confirmed',
      goals: [
        { id: 'suggested', sphere: 'health', title: 'Suggested', description: null, monthlyActions: [], priority: 0 },
        { id: 'confirmed', sphere: 'finance', title: 'Confirmed', description: null, monthlyActions: [], priority: 1 },
      ],
      monthlyReviews: [],
    })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')
    const map = await getWebMap('owner')
    expect(map?.mainGoalId).toBe('confirmed')
    expect(map?.goals.map((goal) => ({ id: goal.id, isMain: goal.isMain }))).toEqual([
      { id: 'suggested', isMain: false },
      { id: 'confirmed', isMain: true },
    ])
  })
  it('updates only a goal owned by the authenticated user', async () => {
    state.update.mockResolvedValueOnce({ count: 0 })
    const { updateGoalProgress } = await import('@/modules/web-map/web-map.service.js')
    expect(await updateGoalProgress('owner', 'other-goal', 100, 'completed')).toBeNull()
    expect(state.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'other-goal', archivedAt: null, map: { userId: 'owner' } } }))
    expect(state.findGoal).not.toHaveBeenCalled()
  })
  it('does not convert a database error into an empty map response', async () => {
    state.map.mockRejectedValueOnce(new Error('database unavailable'))
    const { getWebMapHandler } = await import('@/modules/web-map/web-map.controller.js')
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await getWebMapHandler({ user: { id: 'owner' } } as any, res)
    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).not.toHaveBeenCalledWith({ map: null })
    log.mockRestore()
  })
  it('keeps persisted monthly plan fields consistent through the compatible fallback read', async () => {
    const review = {
      id: 'month', month: 1, year: 2026, aiAnalysis: null,
      focus: 'Стабілізувати сферу «Духовність»', actions: ['Визначити ритм'], goalIds: ['goal'], status: 'active',
      doneActions: ['Ранкова практика'], missedActions: [], nextMonthRec: 'Продовжити ритм',
      completedActions: [], skippedActions: [], nextStepsByAi: null,
    }
    state.map.mockResolvedValueOnce({ userId: 'owner', goals: [], monthlyReviews: [review] })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')
    const primary = await getWebMap('owner')

    state.map.mockRejectedValueOnce({ code: 'P2022', meta: { column: 'StrategyGoal.createRequestId' } })
    state.raw.mockImplementation((query: string) => {
      if (query.includes('FROM "AnnualStrategyMap"')) {
        return Promise.resolve([{ id: 'map', userId: 'owner', year: 2026, vision: null, mainGoalId: null, createdAt: new Date(), updatedAt: new Date() }])
      }
      if (query.includes('information_schema.columns')) {
        return Promise.resolve(['focus', 'actions', 'goalIds', 'status', 'doneActions', 'missedActions', 'nextMonthRec'].map((column_name) => ({ column_name })))
      }
      if (query.includes('FROM "StrategyGoal"')) {
        return Promise.resolve([])
      }
      if (query.includes('FROM "MonthlyStrategyReview"')) {
        return Promise.resolve([review])
      }
      throw new Error(`Unexpected fallback query: ${query}`)
    })
    const fallback = await getWebMap('owner')

    expect(fallback?.monthlyReviews[0]).toEqual(expect.objectContaining({
      focus: primary?.monthlyReviews[0]?.focus,
      actions: primary?.monthlyReviews[0]?.actions,
      goalIds: primary?.monthlyReviews[0]?.goalIds,
      status: primary?.monthlyReviews[0]?.status,
      doneActions: primary?.monthlyReviews[0]?.doneActions,
      nextMonthRec: primary?.monthlyReviews[0]?.nextMonthRec,
    }))
  })
  it('keeps the existing map readable against the legacy monthly-review schema', async () => {
    state.map.mockRejectedValueOnce({ code: 'P2022', meta: { column: 'StrategyGoal.createRequestId' } })
    state.raw.mockImplementation((query: string) => {
      if (query.includes('FROM "AnnualStrategyMap"')) {
        return Promise.resolve([{ id: 'map', userId: 'owner', year: 2026, vision: null, mainGoalId: null, createdAt: new Date(), updatedAt: new Date() }])
      }
      if (query.includes('information_schema.columns')) return Promise.resolve([])
      if (query.includes('FROM "StrategyGoal"')) {
        return Promise.resolve([{ id: 'goal', sphere: 'health', title: 'Goal', description: null, monthlyActions: [], priority: 0 }])
      }
      if (query.includes('FROM "MonthlyStrategyReview"')) {
        return Promise.resolve([{ id: 'month', month: 1, year: 2026, aiAnalysis: null, completedActions: [], skippedActions: [], nextStepsByAi: null }])
      }
      throw new Error(`Unexpected fallback query: ${query}`)
    })
    const { getWebMap } = await import('@/modules/web-map/web-map.service.js')

    await expect(getWebMap('owner')).resolves.toEqual(expect.objectContaining({
      id: 'map',
      goals: [expect.objectContaining({ id: 'goal', progress: 0 })],
      monthlyReviews: [expect.objectContaining({ focus: null, actions: [], goalIds: [] })],
    }))
  })
})
