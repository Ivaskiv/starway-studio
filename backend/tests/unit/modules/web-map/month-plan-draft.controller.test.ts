import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ generateDraft: vi.fn() }))

vi.mock('@/modules/web-map/web-map.service.js', () => ({
  createWebMapFromAI: vi.fn(),
  createWebMapGoal: vi.fn(),
  confirmMonthPlan: vi.fn(),
  generateMonthPlanAiDraft: state.generateDraft,
  getDailyAlignmentQuestion: vi.fn(),
  getWebMap: vi.fn(),
  runMonthlyAnalysis: vi.fn(),
  setPrimaryGoal: vi.fn(),
  updateGoalProgress: vi.fn(),
}))

vi.mock('@/modules/web-map/utils/mappers.js', () => ({ toMonthPlan: vi.fn(), toWebMap: vi.fn() }))

function response() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
}

describe('generateMonthPlanAiDraftHandler', () => {
  beforeEach(() => vi.clearAllMocks())

  it('requires an authenticated owner before invoking the canonical draft command', async () => {
    const { generateMonthPlanAiDraftHandler } = await import('@/modules/web-map/web-map.controller.js')
    const res = response()

    await generateMonthPlanAiDraftHandler({ params: { year: '2026', month: '2' }, body: { goalId: 'goal' } } as any, res as any)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(state.generateDraft).not.toHaveBeenCalled()
  })

  it('returns the typed privacy block from the owner-scoped draft command', async () => {
    const { generateMonthPlanAiDraftHandler } = await import('@/modules/web-map/web-map.controller.js')
    state.generateDraft.mockRejectedValueOnce(new Error('MONTH_PLAN_AI_AUTHORIZATION_PENDING'))
    const res = response()

    await generateMonthPlanAiDraftHandler({ user: { id: 'owner' }, params: { year: '2026', month: '2' }, body: { goalId: 'goal-owner', consent: true } } as any, res as any)

    expect(state.generateDraft).toHaveBeenCalledWith('owner', { year: 2026, month: 2, goalId: 'goal-owner', consent: true }, false)
    expect(res.status).toHaveBeenCalledWith(423)
    expect(res.json).toHaveBeenCalledWith({ error: 'MONTH_PLAN_AI_AUTHORIZATION_PENDING' })
  })

  it('does not treat a truthy non-boolean as consent', async () => {
    const { generateMonthPlanAiDraftHandler } = await import('@/modules/web-map/web-map.controller.js')
    state.generateDraft.mockRejectedValueOnce(new Error('MONTH_PLAN_AI_CONSENT_REQUIRED'))
    const res = response()
    await generateMonthPlanAiDraftHandler({ user: { id: 'owner' }, params: { year: '2026', month: '2' }, body: { goalId: 'goal-owner', consent: 'true' } } as any, res as any)
    expect(state.generateDraft).toHaveBeenCalledWith('owner', expect.objectContaining({ consent: false }), false)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('returns the canonical draft in the response envelope consumed by the web mutation', async () => {
    const { generateMonthPlanAiDraftHandler } = await import('@/modules/web-map/web-map.controller.js')
    const draft = { goalId: 'goal-owner', focus: 'Фокус', actions: ['Перша дія', 'Друга дія'] }
    state.generateDraft.mockResolvedValueOnce(draft)
    const res = response()
    await generateMonthPlanAiDraftHandler({ user: { id: 'owner' }, params: { year: '2026', month: '2' }, body: { goalId: 'goal-owner', consent: true } } as any, res as any)
    expect(state.generateDraft).toHaveBeenCalledWith('owner', { year: 2026, month: 2, goalId: 'goal-owner', consent: true }, false)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ draft })
  })
})
