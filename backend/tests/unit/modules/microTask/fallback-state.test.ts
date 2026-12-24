import { describe, expect, it } from 'vitest'

import { buildFallbackTasks } from '@/modules/microTask/ai.js'

describe('microtask fallback', () => {
  it('does not add the generic state task when slots are available', () => {
    const tasks = buildFallbackTasks({ identity: 'спокій' }, 2)

    expect(tasks.map(task => task.title)).not.toContain('Закріпити стан дня: спокій')
    expect(tasks.some(task => task.title.startsWith('Закріпити стан дня'))).toBe(false)
  })
})
