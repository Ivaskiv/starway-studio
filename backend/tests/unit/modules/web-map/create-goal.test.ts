import { beforeEach, describe, expect, it, vi } from 'vitest'

type StoredGoal = {
  id: string
  createRequestId: string
  mapId: string
  title: string
  actions: string[]
  monthlyActions: string[]
  progress: number
  isMain: boolean
  map: { userId: string }
}

const state = vi.hoisted(() => ({
  map: vi.fn(),
  findByRequest: vi.fn(),
  create: vi.fn(),
  transaction: vi.fn(),
}))

vi.mock('@starway/db', () => ({
  prisma: {
    visionStatement: { findFirst: vi.fn() },
    annualStrategyMap: { findUnique: state.map },
    strategyGoal: { findUnique: state.findByRequest, create: state.create },
    $transaction: state.transaction,
  },
}))
vi.mock('@/lib/openai.js', () => ({ openai: {} }))
vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

const validInput = {
  requestId: 'request-0001',
  title: 'Збільшити стабільний дохід до 60 000 грн',
  actions: ['Визначити пропозицію', 'Провести 10 розмов', 'Щотижня вимірювати дохід'],
}

describe('createWebMapGoal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.map.mockResolvedValue({ id: 'map-1', status: 'active', mainGoalId: 'main-goal', _count: { goals: 3 } })
    state.findByRequest.mockResolvedValue(null)
    state.create.mockImplementation(async ({ data }) => ({ id: 'goal-created', ...data, map: { userId: 'owner' } }))
    state.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      annualStrategyMap: { findUnique: state.map },
      strategyGoal: { findUnique: state.findByRequest, create: state.create },
    }))
  })

  it('creates the fourth and fifth goal with zero progress without replacing the selected main goal', async () => {
    const { createWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    const fourth = await createWebMapGoal('owner', validInput)
    state.map.mockResolvedValueOnce({ id: 'map-1', status: 'active', mainGoalId: 'main-goal', _count: { goals: 4 } })
    const fifth = await createWebMapGoal('owner', { ...validInput, requestId: 'request-0002' })

    expect(fourth).toEqual(expect.objectContaining({ progress: 0, isMain: false, mapId: 'map-1' }))
    expect(fifth).toEqual(expect.objectContaining({ progress: 0, isMain: false, mapId: 'map-1' }))
    expect(state.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: expect.objectContaining({ order: 3, priority: 3, progress: 0, isMain: false }) }))
    expect(state.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ data: expect.objectContaining({ order: 4, priority: 4, progress: 0, isMain: false }) }))
  })

  it('rejects a sixth goal inside the serializable transaction', async () => {
    state.map.mockResolvedValue({ id: 'map-1', status: 'active', _count: { goals: 5 } })
    const { createWebMapGoal } = await import('@/modules/web-map/web-map.service.js')

    await expect(createWebMapGoal('owner', validInput)).rejects.toThrow('GOAL_LIMIT_REACHED')
    expect(state.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' })
    expect(state.create).not.toHaveBeenCalled()
  })

  it('accepts zero steps and rejects more than five before persistence', async () => {
    const { createWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    await expect(createWebMapGoal('owner', { ...validInput, actions: [] })).resolves.toBeTruthy()
    await expect(createWebMapGoal('owner', { ...validInput, actions: ['1', '2', '3', '4', '5', '6'] })).rejects.toThrow('INVALID_GOAL')
  })

  it('returns the original goal for a repeated request without a second write', async () => {
    const existing: StoredGoal = { id: 'goal-existing', createRequestId: validInput.requestId, mapId: 'map-1', title: validInput.title, actions: validInput.actions, monthlyActions: validInput.actions, progress: 0, isMain: false, map: { userId: 'owner' } }
    state.findByRequest.mockResolvedValue(existing)
    const { createWebMapGoal } = await import('@/modules/web-map/web-map.service.js')

    await expect(createWebMapGoal('owner', validInput)).resolves.toBe(existing)
    expect(state.create).not.toHaveBeenCalled()
  })

  it('does not expose a goal created under another owner request identity', async () => {
    state.findByRequest.mockResolvedValue({ id: 'foreign-goal', map: { userId: 'other-owner' } })
    const { createWebMapGoal } = await import('@/modules/web-map/web-map.service.js')

    await expect(createWebMapGoal('owner', validInput)).rejects.toThrow('GOAL_NOT_FOUND')
    expect(state.create).not.toHaveBeenCalled()
  })

  it('resolves a duplicate-key race to the one persisted goal', async () => {
    const existing: StoredGoal = { id: 'goal-race', createRequestId: validInput.requestId, mapId: 'map-1', title: validInput.title, actions: validInput.actions, monthlyActions: validInput.actions, progress: 0, isMain: false, map: { userId: 'owner' } }
    state.create.mockRejectedValueOnce({ code: 'P2002' })
    state.findByRequest.mockResolvedValueOnce(null).mockResolvedValueOnce(existing)
    const { createWebMapGoal } = await import('@/modules/web-map/web-map.service.js')

    await expect(createWebMapGoal('owner', validInput)).resolves.toBe(existing)
    expect(state.create).toHaveBeenCalledTimes(1)
  })
})
