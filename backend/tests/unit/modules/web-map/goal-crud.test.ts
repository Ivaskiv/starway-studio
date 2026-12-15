import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), updateMany: vi.fn(), remove: vi.fn(), mapUpdate: vi.fn(), linkedPlan: vi.fn(), transaction: vi.fn() }))
vi.mock('@starway/db', () => ({ prisma: { $transaction: state.transaction } }))
vi.mock('@/lib/openai.js', () => ({ openai: {} }))
vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

describe('WEB map goal commands', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    state.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      strategyGoal: { findFirst: state.find, update: state.update, updateMany: state.updateMany, delete: state.remove },
      annualStrategyMap: { update: state.mapUpdate },
      monthlyStrategyReview: { findFirst: state.linkedPlan },
    }))
    state.find.mockResolvedValue({ id: 'g1', isMain: true, description: JSON.stringify({ summary: 'old', factors: ['keep'] }), map: { id: 'map', status: 'active', mainGoalId: 'g1' } })
    state.update.mockImplementation(async ({ data }) => data)
  })
  it('updates both action representations while preserving description metadata and progress', async () => {
    const { editWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    await editWebMapGoal('owner', 'g1', { title: 'Оновлена ціль', description: 'Оновлений опис', actions: ['один', 'два', 'три'] })
    expect(state.find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'g1', archivedAt: null, map: { userId: 'owner' } } }))
    expect(state.update).toHaveBeenCalledWith({ where: { id: 'g1' }, data: { title: 'Оновлена ціль', description: JSON.stringify({ summary: 'Оновлений опис', factors: ['keep'] }), actions: ['один', 'два', 'три'], monthlyActions: ['один', 'два', 'три'] } })
  })
  it('deletes an unlinked main goal without choosing a replacement', async () => {
    const { deleteWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    state.linkedPlan.mockResolvedValue(null)
    expect(await deleteWebMapGoal('owner', 'g1')).toBe(true)
    expect(state.remove).toHaveBeenCalledWith({ where: { id: 'g1' } })
    expect(state.mapUpdate).toHaveBeenCalledWith({ where: { id: 'map' }, data: { mainGoalId: null } })
    expect(state.updateMany).toHaveBeenCalledWith({ where: { mapId: 'map' }, data: { isMain: false } })
  })
  it('archives a linked main goal without deleting its record or choosing a replacement', async () => {
    const { deleteWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    state.linkedPlan.mockResolvedValue({ id: 'month' })
    expect(await deleteWebMapGoal('owner', 'g1')).toBe(true)
    expect(state.remove).not.toHaveBeenCalled()
    expect(state.update).toHaveBeenCalledWith({ where: { id: 'g1' }, data: { archivedAt: expect.any(Date), isMain: false } })
    expect(state.mapUpdate).toHaveBeenCalledWith({ where: { id: 'map' }, data: { mainGoalId: null } })
  })
  it('preserves the exact stored description when editing other fields', async () => {
    const raw = '{ "summary": " description ", "factors": ["keep"] }'
    state.find.mockResolvedValueOnce({ id: 'g1', description: raw, map: { status: 'active' } })
    const { editWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    await editWebMapGoal('owner', 'g1', { title: 'Ціль', description: ' description ', actions: ['три', 'два', 'один'] })
    expect(state.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ description: raw, actions: ['три', 'два', 'один'] }) }))
  })
  it('rejects inactive maps and never edits another owner’s goal', async () => {
    const { editWebMapGoal, deleteWebMapGoal } = await import('@/modules/web-map/web-map.service.js')
    state.find.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'g1', map: { status: 'completed' } })
    expect(await editWebMapGoal('other', 'g1', { title: 'Оновлена ціль', description: '', actions: ['a', 'b', 'c'] })).toBeNull()
    await expect(deleteWebMapGoal('owner', 'g1')).rejects.toThrow('MAP_NOT_EDITABLE')
    expect(state.update).not.toHaveBeenCalled()
    expect(state.remove).not.toHaveBeenCalled()
  })
})
