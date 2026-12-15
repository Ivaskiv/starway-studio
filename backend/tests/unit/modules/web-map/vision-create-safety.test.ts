import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ createMap: vi.fn(), upsertMap: vi.fn(), createVision: vi.fn(), visionFind: vi.fn(), visionUpdate: vi.fn(), mapUpdate: vi.fn(), archived: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  user: { findUnique: vi.fn(async () => ({ id: 'owner' })) },
  userBalanceEntry: { findFirst: vi.fn(async () => null) },
  annualStrategyMap: { create: state.createMap, upsert: state.upsertMap, updateMany: state.mapUpdate },
  visionStatement: { create: state.createVision, findUnique: state.visionFind, update: state.visionUpdate },
  strategyGoal: { findFirst: state.archived },
  $transaction: (callback: (tx: unknown) => unknown) => callback({ annualStrategyMap: { create: state.createMap, upsert: state.upsertMap, updateMany: state.mapUpdate }, strategyGoal: { findFirst: state.archived }, visionStatement: { create: state.createVision, update: state.visionUpdate, findUnique: state.visionFind } }),
} }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: vi.fn(async () => ({ choices: [{ message: { content: '{}' } }] })) } } } }))
vi.mock('@/core/orchestrator/userState.js', () => ({ updateUserState: () => ({ behaviorTags: [], stage: 'ready' }) }))
vi.mock('@/modules/vision/system.js', () => ({
  buildFallbackVisionSystem: vi.fn(),
  parseWheelScores: () => [],
  parseVisionAiPayload: () => ({}),
  normalizeVisionSystem: () => ({ statement: 'saved', goals: [], dailyCycle: { trackedNodeIds: [], primaryNodeId: null, prompt: '' }, orchestrator: { constraints: [] } }),
  parseVisionSystemContent: vi.fn(),
  serializeVisionSystemContent: vi.fn(),
}))

describe('WEB map first creation safety', () => {
  it('creates a new map and vision using the existing generator', async () => {
    state.createMap.mockResolvedValueOnce({ id: 'map' })
    state.createVision.mockResolvedValueOnce({ id: 'vision', userId: 'owner', statement: 'saved', questionnaire: { idealLife: 'a', noLongerNormal: 'b', pointB: 'c' }, createdAt: new Date() })
    const { createVisionStatement } = await import('@/modules/vision/service.js')
    const result = await createVisionStatement('owner', { idealLife: 'a', noLongerNormal: 'b', pointB: 'c' })
    expect(result.id).toBe('vision')
    expect(state.createMap).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: 'owner' }) }))
  })
  it('does not overwrite an existing map when initial creation conflicts', async () => {
    vi.clearAllMocks()
    state.createMap.mockRejectedValueOnce(new Error('unique user map'))
    const { createVisionStatement } = await import('@/modules/vision/service.js')
    await expect(createVisionStatement('owner', { idealLife: 'a', noLongerNormal: 'b', pointB: 'c' })).rejects.toThrow('unique user map')
    expect(state.createMap).toHaveBeenCalledOnce()
    expect(state.upsertMap).not.toHaveBeenCalled()
    expect(state.createVision).not.toHaveBeenCalled()
  })
  it.each(['без архіву', 'з архівом'])('updates vision %s without recreating goals or plans', async (scenario) => {
    vi.clearAllMocks()
    state.visionFind.mockResolvedValue({ id: 'vision', userId: 'owner', content: null })
    state.archived.mockResolvedValue(scenario === 'з архівом' ? { id: 'archived' } : null)
    state.mapUpdate.mockResolvedValue({ count: 1 })
    state.visionUpdate.mockResolvedValue({ id: 'vision', userId: 'owner', statement: 'saved', questionnaire: { idealLife: 'a', noLongerNormal: 'b', pointB: 'c' }, createdAt: new Date() })
    const { updateVisionStatement } = await import('@/modules/vision/service.js')
    expect((await updateVisionStatement('vision', { idealLife: 'a', noLongerNormal: 'b', pointB: 'c' })).id).toBe('vision')
    expect(state.upsertMap).not.toHaveBeenCalled()
    expect(state.mapUpdate).toHaveBeenCalledWith({ where: { userId: 'owner' }, data: { vision: 'saved' } })
    expect(state.visionUpdate).toHaveBeenCalledOnce()
  })

})
