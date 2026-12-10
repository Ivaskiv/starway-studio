import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  query: vi.fn(), upsert: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn(),
}))
vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) => fn({ $queryRaw: db.query, microTaskResponse: { upsert: db.upsert } }),
    microTaskResponse: { findMany: db.findMany, updateMany: db.updateMany, findFirst: db.findFirst },
  },
}))
import { createResponse, completeResponse, getResponsesByUser } from '../../../../src/modules/microTask/responses.ts'
import { microTaskFollowup } from '../../../../src/modules/microTask/followup.ts'

beforeEach(() => { vi.clearAllMocks(); db.query.mockResolvedValue([{ id: 'task-1' }]); db.upsert.mockImplementation(async ({ create, update }) => ({ id: 'response-1', ...create, ...update })); })

describe('MicroTaskResponse persistence boundary', () => {
  it('uses the task identity for an upsert and omits analysis consent by default', async () => {
    const input = { microTaskId: 'task-1', userId: 'user-1', reflection: 'Чернетка' }
    const first = await createResponse(input)
    const second = await createResponse({ ...input, reflection: 'Готово', completed: true })
    expect(first?.id).toBe(second?.id)
    expect(db.upsert).toHaveBeenCalledTimes(2)
    expect(db.upsert.mock.calls[0][0]).toMatchObject({ where: { microTaskId: 'task-1' }, create: { userId: 'user-1', reflection: 'Чернетка' } })
    expect(db.upsert.mock.calls[0][0].create).not.toHaveProperty('allowAnalysis')
    expect(db.upsert.mock.calls[1][0].update).toMatchObject({ completed: true, reflection: 'Готово', completedAt: expect.any(Date) })
    expect(db.upsert.mock.calls[1][0].update).not.toHaveProperty('allowAnalysis')
  })
  it('does not upsert a task owned by someone else', async () => {
    db.query.mockResolvedValue([])
    expect(await createResponse({ microTaskId: 'other-task', userId: 'user-1', reflection: 'x', allowAnalysis: true })).toBeNull()
    expect(db.upsert).not.toHaveBeenCalled()
  })
  it('scopes reads and completion by the authenticated owner', async () => {
    db.findMany.mockResolvedValue([])
    await getResponsesByUser('user-1')
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-1' } }))
    db.updateMany.mockResolvedValue({ count: 0 })
    expect(await completeResponse('other-response', 'user-1')).toBeNull()
    expect(db.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'other-response', userId: 'user-1' } }))
    expect(db.findFirst).not.toHaveBeenCalled()
  })
  it('only includes reflection in AI context with explicit permission', () => {
    const response = { id: 'r', userId: 'u', microTaskId: 't', completed: true, reflection: 'private', createdAt: new Date() }
    expect(microTaskFollowup.buildAIContext(response).reflection).toBeNull()
    expect(microTaskFollowup.buildAIContext({ ...response, allowAnalysis: false }).reflection).toBeNull()
    expect(microTaskFollowup.buildAIContext({ ...response, allowAnalysis: true }).reflection).toBe('private')
  })
})
