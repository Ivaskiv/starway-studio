import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
}))

vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ user: { findUnique: state.findUnique, update: state.update } }),
  },
}))
vi.mock('../../../../src/modules/user/resolveOrCreateUser.js', () => ({ resolveOrCreateUser: vi.fn() }))
vi.mock('../../../../src/modules/user/identity/merge.js', () => ({ mergeUsersTx: vi.fn() }))

import { attachEmailToUser } from '../../../../src/modules/user/identity/service.js'
import { mergeUsersTx } from '../../../../src/modules/user/identity/merge.js'

describe('attachEmailToUser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects an email owned by another account and never merges', async () => {
    state.findUnique.mockResolvedValue({ id: 'victim', email: 'victim@example.com' })
    await expect(attachEmailToUser('attacker', ' Victim@Example.com ')).rejects.toThrow('IDENTITY_MERGE_CONFLICT')
    expect(mergeUsersTx).not.toHaveBeenCalled()
    expect(state.update).not.toHaveBeenCalled()
    expect(state.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'victim@example.com' } }))
  })

  it('saves a free email for the current user', async () => {
    state.findUnique.mockResolvedValue(null)
    await expect(attachEmailToUser('u1', 'free@example.com')).resolves.toEqual({ userId: 'u1', merged: false })
    expect(state.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { email: 'free@example.com' } })
  })

  it('accepts re-saving the own email', async () => {
    state.findUnique.mockResolvedValue({ id: 'u1', email: 'me@example.com' })
    await expect(attachEmailToUser('u1', 'me@example.com')).resolves.toEqual({ userId: 'u1', merged: false })
    expect(state.update).not.toHaveBeenCalled()
  })

  it('maps a concurrent unique violation to a conflict', async () => {
    state.findUnique.mockResolvedValue(null)
    state.update.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }))
    await expect(attachEmailToUser('u1', 'race@example.com')).rejects.toThrow('IDENTITY_MERGE_CONFLICT')
  })
})
