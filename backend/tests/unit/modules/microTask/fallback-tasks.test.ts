import { describe, expect, it } from 'vitest'

import { buildFallbackTasks } from '@/modules/microTask/fallbackTasks.js'

describe('fallback daily tasks', () => {
  it('builds a goal step and a pause with valid shape', () => {
    const tasks = buildFallbackTasks({ userGoal: 'Запустити мій перший курс до кінця січня' })
    expect(tasks).toHaveLength(2)
    for (const task of tasks) {
      expect(task.title.trim()).not.toBe('')
      expect(task.insight).toBeTruthy()
      expect(task.steps.length).toBeGreaterThan(0)
      expect(task.steps.length).toBeLessThanOrEqual(2)
      expect(task.daysToComplete).toBeGreaterThanOrEqual(1)
      expect(`${task.title} ${task.insight} ${task.steps.join(' ')}`).not.toMatch(/\bAI\b|(^|\s)ШІ(\s|$)|помилк|Не вдалося/)
    }
  })

  it('still returns an action without a goal and shortens long goals', () => {
    expect(buildFallbackTasks({ userGoal: '' })).toHaveLength(1)
    const [task] = buildFallbackTasks({ userGoal: 'а'.repeat(200) })
    expect(task!.title.length).toBeLessThan(100)
  })

  it('does not turn a dash or dots into a goal', () => {
    for (const userGoal of ['-', '...', ' — ']) {
      expect(buildFallbackTasks({ userGoal }).map(task => task.title)).toEqual(['Три хвилини тиші для себе'])
    }
  })
})
