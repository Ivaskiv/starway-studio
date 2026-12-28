import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('runtimeRedisSetNx without Redis', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    delete process.env.REDIS_URL
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('grants the lock instead of reporting it as taken', async () => {
    const { runtimeRedisSetNx } = await import('../../../../src/core/runtime/redis.js')
    expect(await runtimeRedisSetNx('ai:lock:a', '1', 60)).toBe(true)
  })

  it('refuses a second claim on the same key while the first is active', async () => {
    const { runtimeRedisSetNx } = await import('../../../../src/core/runtime/redis.js')
    expect(await runtimeRedisSetNx('ai:lock:b', '1', 60)).toBe(true)
    expect(await runtimeRedisSetNx('ai:lock:b', '1', 60)).toBe(false)
    expect(await runtimeRedisSetNx('ai:lock:other', '1', 60)).toBe(true)
  })

  it('allows a new claim after the release', async () => {
    const { runtimeRedisSetNx, runtimeRedisDel } = await import('../../../../src/core/runtime/redis.js')
    await runtimeRedisSetNx('ai:lock:c', '1', 60)
    await runtimeRedisDel('ai:lock:c')
    expect(await runtimeRedisSetNx('ai:lock:c', '1', 60)).toBe(true)
  })

  it('allows a new claim after the TTL expires', async () => {
    const { runtimeRedisSetNx } = await import('../../../../src/core/runtime/redis.js')
    expect(await runtimeRedisSetNx('ai:lock:d', '1', 5)).toBe(true)
    vi.advanceTimersByTime(4_000)
    expect(await runtimeRedisSetNx('ai:lock:d', '1', 5)).toBe(false)
    vi.advanceTimersByTime(2_000)
    expect(await runtimeRedisSetNx('ai:lock:d', '1', 5)).toBe(true)
  })
})
