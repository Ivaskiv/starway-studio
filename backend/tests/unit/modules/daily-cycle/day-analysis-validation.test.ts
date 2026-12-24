import { beforeEach, describe, expect, it, vi } from 'vitest'

const provider = vi.hoisted(() => ({ create: vi.fn() }))

vi.mock('../../../../src/db/client.js', () => ({ prisma: {} }))
vi.mock('../../../../src/lib/openai.js', () => ({
  openai: { chat: { completions: { create: provider.create } } },
}))
vi.mock('../../../../src/services/aiGuard.service.js', () => ({
  stableHash: () => 'test-hash',
}))
vi.mock('../../../../src/services/aiTaskRunner.service.js', () => ({
  runRegisteredAiTask: async (
    _type: unknown,
    _descriptor: unknown,
    task: () => Promise<unknown>,
    fallback: (error?: unknown) => unknown,
  ) => {
    try {
      return await task()
    } catch (error) {
      return fallback(error)
    }
  },
}))

import { generateDailyAiAnalysis } from '../../../../src/modules/daily-cycle/ai.js'

const entry = {
  date: '2026-12-20',
  morning: {},
  evening: {},
  tasks: [],
} as Parameters<typeof generateDailyAiAnalysis>[0]

describe('Daily analysis provider validation', () => {
  beforeEach(() => provider.create.mockReset())

  it('rejects an empty provider result instead of returning an analysis', async () => {
    provider.create.mockResolvedValue({
      choices: [{ message: { content: '{}' } }],
    })

    expect(await generateDailyAiAnalysis(entry, 'test-user')).toBeNull()
  })


  it('preserves the coach analysis fields and tolerates missing optional fields', async () => {
    provider.create.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({
        main_insight: 'Усвідомлення.',
        tomorrow: ['Наступна дія.'],
        state_comparison: 'Стан змінився.',
        goals_actions: 'Дія пов’язана з ціллю.',
        obstacle_analysis: 'Опис перешкоди.',
        decision_chain: 'Стан → ціль → вибір → рішення → дії.',
      }) } }],
    })

    const complete = await generateDailyAiAnalysis(entry, 'test-user')
    expect(complete).toMatchObject({
      state_comparison: 'Стан змінився.',
      goals_actions: 'Дія пов’язана з ціллю.',
      obstacle_analysis: 'Опис перешкоди.',
      decision_chain: 'Стан → ціль → вибір → рішення → дії.',
    })

    provider.create.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({
        main_insight: 'Усвідомлення.',
        tomorrow: ['Наступна дія.'],
      }) } }],
    })

    const missing = await generateDailyAiAnalysis(entry, 'test-user')
    expect(missing).toMatchObject({
      state_comparison: '',
      goals_actions: '',
      obstacle_analysis: '',
      decision_chain: '',
    })
  })

  it('accepts a result with an insight and a next action', async () => {
    provider.create.mockResolvedValue({
      choices: [{
        message: {
          content: JSON.stringify({
            main_insight: 'Визначено перешкоду.',
            tomorrow: ['Зробити один конкретний крок.'],
          }),
        },
      }],
    })

    const result = await generateDailyAiAnalysis(entry, 'test-user')
    expect(result?.main_insight).toBe('Визначено перешкоду.')
    expect(result?.tomorrow).toEqual(['Зробити один конкретний крок.'])
  })
})
