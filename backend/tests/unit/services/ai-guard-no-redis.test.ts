import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../src/services/aiQueue.service.js', () => ({
  runQueuedAiTask: async (task: () => Promise<unknown>) => task(),
}))

describe('runGuardedAiTask without Redis (local dev)', () => {
  beforeEach(() => {
    vi.resetModules()
    delete process.env.REDIS_URL
  })

  it('runs the task instead of skipping it as locked', async () => {
    const { runGuardedAiTask } = await import('../../../src/services/aiGuard.service.js')
    const task = vi.fn(async () => 'analysis')
    const result = await runGuardedAiTask(
      { userId: 'u-local', source: 'daily-analysis', payloadHash: 'h1', throttleMs: 1000 },
      task,
      () => 'fallback',
    )
    expect(task).toHaveBeenCalledTimes(1)
    expect(result).toBe('analysis')
  })

  it('releases the lock after the task so the next different payload also runs', async () => {
    const { runGuardedAiTask } = await import('../../../src/services/aiGuard.service.js')
    const task = vi.fn(async () => 'ok')
    await runGuardedAiTask({ userId: 'u-local', source: 'a', payloadHash: 'p1', throttleMs: 1000 }, task, () => 'fallback')
    await runGuardedAiTask({ userId: 'u-local', source: 'b', payloadHash: 'p2', throttleMs: 1000 }, task, () => 'fallback')
    expect(task).toHaveBeenCalledTimes(2)
  })
})
