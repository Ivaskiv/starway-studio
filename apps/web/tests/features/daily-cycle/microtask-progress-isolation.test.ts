import { describe, expect, it } from 'vitest'
import { getDailyHistoryProgress, getEntryTaskStats } from '@/features/daily-cycle/utils/dashboard.utils'
import type { MicroTask } from '@/features/microTask/types/types'

describe('daily microtask progress', () => {
  it.each(['PENDING', 'expired', 'skipped'] as const)('counts only the completed task when the other is %s', status => {
    const entry = { id: 'day', date: '2026-12-09T12:00:00Z' }
    const tasks: MicroTask[] = [
      { id: 'a', userId: 'u', title: 'A', source: 'aiMentor', status: 'COMPLETED', createdAt: entry.date, completedAt: entry.date },
      { id: 'b', userId: 'u', title: 'B', source: 'aiMentor', status, createdAt: entry.date },
    ]
    const progress = getDailyHistoryProgress(entry, getEntryTaskStats(entry, tasks))
    expect(progress.completedMicroTaskCount).toBe(1)
    expect(progress.totalMicroTaskCount).toBe(2)
    tasks[1] = { ...tasks[1], status: 'COMPLETED', completedAt: entry.date }
    const finished = getDailyHistoryProgress(entry, getEntryTaskStats(entry, tasks))
    expect(finished.completedMicroTaskCount).toBe(2)
  })
})
