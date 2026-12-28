import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => {
  let task: any
  let xp = 0
  let level = 1
  const microTask = {
    findUnique: vi.fn(async () => task && { ...task }),
    findMany: vi.fn(async () => task ? [{ ...task, stepsCompleted: [true], daysToComplete: 1 }] : []),
    updateMany: vi.fn(async ({ where, data }: any) => {
      const statuses = typeof where.status === 'string' ? [where.status] : where.status.in
      if (!task || task.userId !== where.userId || task.isCompleted || !statuses.includes(task.status)) return { count: 0 }
      Object.assign(task, data)
      return { count: 1 }
    }),
  }
  const gamificationProfile = {
    upsert: vi.fn(async () => ({})),
    update: vi.fn(async ({ data }: any) => {
      if (data.mindXP) xp += data.mindXP.increment
      if (data.level) level = data.level
      return { userId: 'u', mindXP: xp, level }
    }),
  }
  const awards = new Set<string>()
  const gamificationAward = {
    count: vi.fn(async ({ where }: any) => [...awards].filter(key => key.startsWith(where.awardKey.startsWith)).length),
    createMany: vi.fn(async ({ data }: any) => {
      if (awards.has(data[0].awardKey)) return { count: 0 }
      awards.add(data[0].awardKey)
      return { count: 1 }
    }),
  }
  return {
    microTask, gamificationProfile, gamificationAward,
    dailyEntry: { findUnique: vi.fn(async () => ({ userId: 'u' })) },
    $transaction: vi.fn(async (fn: any) => fn({ microTask, gamificationProfile, gamificationAward })),
    reset: (deadline: Date | null) => { awards.clear(); task = { id: 't', userId: 'u', title: 'Task', xpReward: 20, status: 'active', isCompleted: false, originalDueAt: deadline, aiContext: null }; xp = 0; level = 1 },
    getXp: () => xp,
    getTask: () => task,
  }
})
vi.mock('@/db/client.js', () => ({ prisma: db }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: { sendTaskCompleted: vi.fn(), emit: vi.fn() } }))
vi.mock('@/lib/cache/index.js', () => ({ cacheDel: vi.fn(), cacheGet: vi.fn(), cacheSet: vi.fn() }))
vi.mock('@/lib/db/dailyCache.js', () => ({ invalidateDayCache: vi.fn(), invalidateDailyHistoryCache: vi.fn(), setCachedEntryByDate: vi.fn() }))
import { completeMicroTask, skipMicroTask } from '@/modules/microTask/actions.js'
import { completeMicroTask as completeDaily, resolveEveningMicroTasks } from '@/modules/daily-cycle/microtasks.js'

const future = () => new Date(Date.now() + 60_000)
describe('atomic microtask completion', () => {
  beforeEach(() => { vi.clearAllMocks(); db.reset(future()) })
  it('awards the approved 2 points once on time and ignores a duplicate', async () => {
    await completeMicroTask('t', 'u'); await completeMicroTask('t', 'u')
    expect(db.getXp()).toBe(2); expect(db.getTask().status).toBe('done')
  })
  it.each([['late', new Date(0)], ['unknown deadline', null]])('awards no XP for %s', async (_name, due) => {
    db.reset(due); await completeMicroTask('t', 'u'); expect(db.getXp()).toBe(0)
    expect(db.getTask().status).toBe('done')
  })
  it('gives points for at most two micro-tasks a day', async () => {
    for (const id of ['t1', 't2', 't3']) {
      Object.assign(db.getTask(), { id, status: 'active', isCompleted: false, originalDueAt: future() })
      await completeMicroTask(id, 'u')
    }
    expect(db.getXp()).toBe(4)
  })
  it('allows only one concurrent transition and reward', async () => {
    await Promise.all([completeMicroTask('t', 'u'), completeMicroTask('t', 'u')])
    expect(db.getXp()).toBe(2); expect(db.gamificationProfile.update).toHaveBeenCalledTimes(1)
  })
  it('does not award XP for skip or reopen a completed task', async () => {
    await skipMicroTask('t', 'u'); await completeMicroTask('t', 'u')
    expect(db.getXp()).toBe(0); expect(db.getTask().status).toBe('skipped')
    db.reset(future()); await completeMicroTask('t', 'u'); await skipMicroTask('t', 'u'); await completeMicroTask('t', 'u')
    expect(db.getXp()).toBe(2); expect(db.getTask().status).toBe('done')
  })
  it('reschedules without awarding XP or changing the original deadline', async () => {
    const deadline = db.getTask().originalDueAt
    await resolveEveningMicroTasks('u', '2026-11-26')
    expect(db.getXp()).toBe(0); expect(db.getTask().originalDueAt).toEqual(deadline)
  })
  it('uses the same completion owner for Daily Cycle', async () => {
    await completeDaily('entry', 't'); await completeMicroTask('t', 'u')
    expect(db.getXp()).toBe(2); expect(db.getTask().status).toBe('done')
  })
})
