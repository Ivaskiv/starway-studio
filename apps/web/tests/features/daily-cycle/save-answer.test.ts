import { describe, expect, it, vi } from 'vitest'

import { describeSaveFailure, saveWithRetry } from '@/features/daily-cycle/helpers/saveAnswer'

describe('saving a day answer', () => {
  it('retries once after a connection or server failure', async () => {
    const save = vi.fn().mockRejectedValueOnce({ status: 'FETCH_ERROR' }).mockResolvedValueOnce('ok')
    await expect(saveWithRetry(save, 0)).resolves.toBe('ok')
    const down = vi.fn().mockRejectedValue({ status: 500 })
    await expect(saveWithRetry(down, 0)).rejects.toEqual({ status: 500 })
    expect(down).toHaveBeenCalledTimes(2)
  })

  it('does not repeat a refusal and names it', async () => {
    const refusal = { status: 403, data: { error: 'forbidden', reason: 'SUBSCRIPTION_REQUIRED' } }
    const save = vi.fn().mockRejectedValue(refusal)
    await expect(saveWithRetry(save, 0)).rejects.toBe(refusal)
    expect(save).toHaveBeenCalledTimes(1)
    expect(describeSaveFailure(refusal)).toContain('403 · SUBSCRIPTION_REQUIRED')
    expect(describeSaveFailure({ status: 500, data: { error: 'Server error', code: 'P2028' } })).toContain('500 · P2028')
  })
})
