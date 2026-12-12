import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ map: vi.fn(), goal: vi.fn(), current: vi.fn(), upsert: vi.fn(), transaction: vi.fn() }))

vi.mock('@starway/db', () => ({
  prisma: {
    visionStatement: { findFirst: vi.fn() },
    annualStrategyMap: { findUnique: state.map },
    strategyGoal: { findFirst: state.goal },
    monthlyStrategyReview: { findUnique: state.current, upsert: state.upsert },
    $transaction: state.transaction,
  },
}))
vi.mock('@/lib/openai.js', () => ({ openai: {} }))
vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

const input = { month: 11, year: 2026, goalId: 'goal-1', focus: 'Стабілізувати робочий ритм', actions: ['Визначити пріоритет', 'Перевірити результат'] }

describe('confirmMonthPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.map.mockResolvedValue({ id: 'map-1', status: 'active' })
    state.goal.mockResolvedValue({ id: 'goal-1' })
    state.current.mockResolvedValue(null)
    state.upsert.mockImplementation(async ({ create }) => ({ id: 'month-1', ...create }))
    state.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      annualStrategyMap: { findUnique: state.map },
      strategyGoal: { findFirst: state.goal },
      monthlyStrategyReview: { findUnique: state.current, upsert: state.upsert },
    }))
  })

  it('confirms only the owner-selected month with two strategic actions', async () => {
    const { confirmMonthPlan } = await import('@/modules/web-map/web-map.service.js')
    await expect(confirmMonthPlan('owner', input)).resolves.toEqual(expect.objectContaining({ status: 'active', month: 11, year: 2026, goalIds: ['goal-1'] }))
    expect(state.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { mapId_month_year: { mapId: 'map-1', month: 11, year: 2026 } } }))
    expect(state.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' })
  })

  it('rejects a persisted draft without writing a monthly plan', async () => {
    state.map.mockResolvedValue({ id: 'map-1', status: 'draft' })
    const { confirmMonthPlan } = await import('@/modules/web-map/web-map.service.js')
    await expect(confirmMonthPlan('owner', input)).rejects.toThrow('MAP_NOT_EDITABLE')
    expect(state.goal).not.toHaveBeenCalled()
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it('returns an unchanged confirmed plan for an idempotent retry', async () => {
    const existing = { id: 'month-1', ...input, goalIds: ['goal-1'], status: 'active' }
    state.current.mockResolvedValue(existing)
    const { confirmMonthPlan } = await import('@/modules/web-map/web-map.service.js')
    await expect(confirmMonthPlan('owner', input)).resolves.toBe(existing)
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it('does not edit a completed historical month or a foreign goal', async () => {
    const { confirmMonthPlan } = await import('@/modules/web-map/web-map.service.js')
    state.current.mockResolvedValueOnce({ id: 'old', status: 'done', focus: input.focus, actions: input.actions, goalIds: ['goal-1'] })
    await expect(confirmMonthPlan('owner', input)).rejects.toThrow('MONTH_PLAN_NOT_EDITABLE')
    state.current.mockResolvedValueOnce(null)
    state.goal.mockResolvedValueOnce(null)
    await expect(confirmMonthPlan('owner', input)).rejects.toThrow('MONTH_PLAN_GOAL_NOT_FOUND')
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it('rejects invalid periods and action counts before persistence', async () => {
    const { confirmMonthPlan } = await import('@/modules/web-map/web-map.service.js')
    await expect(confirmMonthPlan('owner', { ...input, month: 13 })).rejects.toThrow('INVALID_MONTH_PLAN')
    await expect(confirmMonthPlan('owner', { ...input, actions: ['one'] })).rejects.toThrow('INVALID_MONTH_PLAN')
    expect(state.transaction).not.toHaveBeenCalled()
  })
})
