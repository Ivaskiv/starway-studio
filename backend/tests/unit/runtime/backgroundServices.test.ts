import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  startScheduler: vi.fn(),
  stopScheduler: vi.fn(),
  startTelemetry: vi.fn(),
  startWorkers: vi.fn(),
  stopWorkers: vi.fn(),
}))

vi.mock('../../../src/services/scheduler/index.ts', () => ({ startScheduler: mocks.startScheduler, stopScheduler: mocks.stopScheduler }))
vi.mock('../../../src/core/dna/telemetry/dna.queue-telemetry.ts', () => ({ startDnaQueueTelemetry: mocks.startTelemetry }))
vi.mock('../../../src/core/dna/queues/dna.workers.ts', () => ({ startDnaQueueWorkers: mocks.startWorkers, stopDnaQueueWorkers: mocks.stopWorkers }))

import { isEmbeddedBackgroundEnabled, startBackgroundServices, stopBackgroundServices } from '../../../src/runtime/backgroundServices.ts'

describe('background services single owner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.startWorkers.mockResolvedValue(undefined)
    mocks.stopWorkers.mockResolvedValue(undefined)
  })

  it('embeds background only on an explicit true flag', () => {
    expect(isEmbeddedBackgroundEnabled({})).toBe(false)
    expect(isEmbeddedBackgroundEnabled({ EMBED_BACKGROUND_RUNTIME: 'false' })).toBe(false)
    expect(isEmbeddedBackgroundEnabled({ EMBED_BACKGROUND_RUNTIME: '1' })).toBe(false)
    expect(isEmbeddedBackgroundEnabled({ EMBED_BACKGROUND_RUNTIME: 'true' })).toBe(true)
  })

  it('starts scheduler, telemetry and workers through one path', async () => {
    await startBackgroundServices()
    expect(mocks.startScheduler).toHaveBeenCalledTimes(1)
    expect(mocks.startTelemetry).toHaveBeenCalledTimes(1)
    expect(mocks.startWorkers).toHaveBeenCalledTimes(1)
  })

  it('keeps the scheduler running when optional DNA workers fail to start', async () => {
    mocks.startWorkers.mockRejectedValue(new Error('redis down'))
    await expect(startBackgroundServices()).resolves.toBeUndefined()
    expect(mocks.startScheduler).toHaveBeenCalledTimes(1)
  })

  it('stops scheduler and workers, tolerating worker stop failure', async () => {
    mocks.stopWorkers.mockRejectedValue(new Error('already stopped'))
    await expect(stopBackgroundServices()).resolves.toBeUndefined()
    expect(mocks.stopScheduler).toHaveBeenCalledTimes(1)
    expect(mocks.stopWorkers).toHaveBeenCalledTimes(1)
  })
})
