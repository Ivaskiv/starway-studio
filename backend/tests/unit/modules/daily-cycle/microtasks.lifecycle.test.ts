import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}))

vi.mock('../../../../src/db/client.js', () => ({
  prisma: { microTask: db, dailyEntry: db },
}))

vi.mock('../../../../src/lib/cache/index.js', () => ({
  cacheDel: vi.fn(),
  cacheGet: vi.fn(),
  cacheSet: vi.fn(),
}))

vi.mock('../../../../src/lib/db/dailyCache.js', () => ({
  invalidateDailyHistoryCache: vi.fn(),
  invalidateDayCache: vi.fn(),
  setCachedEntryByDate: vi.fn(),
}))

vi.mock('../../../../src/modules/microTask/service.js', () => ({
  generateMicroTasksFromEntry: vi.fn(),
  completeMicroTask: vi.fn(),
}))

import { generateMicroTasksFromEntry } from '../../../../src/modules/microTask/service.js'
import { regenerateMorningMicroTaskGeneration, resolveEveningMicroTasks } from '../../../../src/modules/daily-cycle/microtasks.js'

describe('Evening microtask lifecycle', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('does not silently skip an unstarted task', async () => {
    db.findMany.mockResolvedValue([
      {
        id: 'task-1',
        title: 'Daily action',
        stepsCompleted: [false, false],
        daysToComplete: 1,
      },
    ])

    const result = await resolveEveningMicroTasks(
      'user-1',
      '2026-12-17T12:00:00.000Z',
    )

    expect(db.updateMany).not.toHaveBeenCalled()
    expect(result.closed).toEqual([])
  })

  it('preserves the existing carryover of a started task', async () => {
    db.findMany.mockResolvedValue([
      {
        id: 'task-2',
        title: 'Started action',
        stepsCompleted: [true, false],
        daysToComplete: 1,
      },
    ])

    db.updateMany.mockResolvedValue({ count: 1 })

    const result = await resolveEveningMicroTasks(
      'user-1',
      '2026-12-17T12:00:00.000Z',
    )

    expect(db.updateMany).toHaveBeenCalledTimes(1)
    expect(result.carriedOver).toEqual(['Started action'])
    expect(result.closed).toEqual([])
  })
})


it('does not consume regeneration or change the entry when no personalized task is produced', async () => {
  vi.resetAllMocks()
  db.findUnique.mockResolvedValue({ id: 'entry', userId: 'user', content: { morningMeta: {} }, date: new Date() })
  vi.mocked(generateMicroTasksFromEntry).mockResolvedValue([])
  await expect(regenerateMorningMicroTaskGeneration('user', 'entry')).rejects.toThrow('microtasks_generation_unavailable')
  expect(db.update).not.toHaveBeenCalled()
})
