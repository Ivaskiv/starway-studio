import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const redis = vi.hoisted(() => ({
  values: new Map<string, string>(),
  now: 1_800_000_000_000,
}))

vi.mock('../../../../src/core/runtime/redis.js', () => ({
  runtimeRedisGet: async (key: string) =>
    redis.values.get(key) ?? null,
  runtimeRedisSet: async (key: string, value: string) => {
    redis.values.set(key, value)
  },
  runtimeRedisSetNx: async (key: string, value: string) => {
    if (redis.values.has(key)) return false
    redis.values.set(key, value)
    return true
  },
  runtimeRedisDel: async (key: string) => {
    redis.values.delete(key)
  },
}))

vi.mock('../../../../src/lib/cache/index.js', () => ({
  cacheGet: async () => null,
  cacheSet: async () => undefined,
}))

import { runRegisteredAiTask } from '../../../../src/services/aiTaskRunner.service.js'

const descriptor = {
  userId: 'regression-user',
  source: 'daily-analysis',
  payloadHash: 'same-entry',
  throttleMs: 1000,
  duplicateWindowMs: 3_600_000,
  disableCooldownMs: 1000,
  retries: 0,
}

const fallback = () => null

describe('Daily analysis retry guard', () => {

  it('does not disable other tasks after an ordinary successful call', async () => {
    const first = vi.fn(async () => 'first')
    const second = vi.fn(async () => 'analysis')
    const normal = { ...descriptor, disableCooldownMs: 3_600_000 }

    expect(await runRegisteredAiTask<string | null>(
      'daily_analysis', { ...normal, source: 'state:daily' }, first, fallback,
    )).toBe('first')

    redis.now += 1100

    expect(await runRegisteredAiTask<string | null>(
      'daily_analysis', { ...normal, source: 'daily-analysis' }, second, fallback,
    )).toBe('analysis')
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('keeps the cooldown after a provider quota or rate-limit error', async () => {
    const task = vi.fn(async () => 'analysis')
      .mockRejectedValueOnce(Object.assign(new Error('rate limited'), { status: 429 }))
    const quotaDescriptor = { ...descriptor, disableCooldownMs: 3_600_000 }

    const run = () => runRegisteredAiTask<string | null>(
      'daily_analysis', quotaDescriptor, task, fallback,
    )

    expect(await run()).toBeNull()
    redis.now += 1100
    expect(await run()).toBeNull()
    expect(task).toHaveBeenCalledTimes(1)
  })

  beforeEach(() => {
    redis.values.clear()
    redis.now = 1_800_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => redis.now)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('allows a failed analysis to be retried after cooldown', async () => {
    const task = vi.fn(async () => 'analysis')
      .mockRejectedValueOnce(new Error('provider failed'))

    const run = () => runRegisteredAiTask<string | null>(
      'daily_analysis', descriptor, task, fallback,
    )

    expect(await run()).toBeNull()
    expect(task).toHaveBeenCalledTimes(1)

    expect(await run()).toBeNull()
    expect(task).toHaveBeenCalledTimes(1)

    redis.now += 1100

    expect(await run()).toBe('analysis')
    expect(task).toHaveBeenCalledTimes(2)

    redis.now += 1100

    expect(await run()).toBeNull()
    expect(task).toHaveBeenCalledTimes(2)
  })

  it('preserves existing duplicate protection for other tasks', async () => {
    const task = vi.fn(async () => 'result')
      .mockRejectedValueOnce(new Error('provider failed'))

    const run = () => runRegisteredAiTask<string | null>(
      'web_map_adaptation', descriptor, task, fallback,
    )

    expect(await run()).toBeNull()

    redis.now += 1100

    expect(await run()).toBeNull()
    expect(task).toHaveBeenCalledTimes(1)
  })
})
