import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ createMap: vi.fn(), createVision: vi.fn(), provider: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  user: { findUnique: vi.fn().mockResolvedValue({ id: 'owner' }) },
  userBalanceEntry: { findFirst: vi.fn().mockResolvedValue(null) },
  $transaction: async (fn: (tx: unknown) => unknown) => fn({
    annualStrategyMap: { create: state.createMap },
    visionStatement: { create: state.createVision },
  }),
} }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: state.provider } } } }))

describe('vision completion creates the canonical map', () => {
  it('persists the completed map as active with its goals in the same transaction', async () => {
    state.provider.mockRejectedValue(new Error('offline'))
    state.createMap.mockResolvedValue({})
    state.createVision.mockImplementation(async ({ data }) => ({ id: 'vision', ...data }))
    const { createVisionStatement } = await import('@/modules/vision/service.js')
    await createVisionStatement('owner', { idealLife: 'Ideal life', noLongerNormal: 'Old life', pointB: 'Future' })
    expect(state.createMap).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      userId: 'owner', status: 'active', goals: { create: expect.any(Array) },
    }) }))
    expect(state.createMap.mock.calls[0][0].data.goals.create.length).toBeGreaterThan(0)
  })
})
