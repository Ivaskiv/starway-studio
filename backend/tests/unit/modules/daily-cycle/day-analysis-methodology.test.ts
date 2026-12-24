import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/db/client.js', () => ({ prisma: {} }))
vi.mock('../../../../src/lib/openai.js', () => ({ openai: {} }))

import { buildDayAnalysisPrompt } from '../../../../src/modules/daily-cycle/ai.js'

describe('Daily analysis methodology', () => {
  it('uses the coach methodology and does not invent missing information', () => {
    const data = {
      date: '2026-12-20',
      morning: { state: 'Спокій', focus: 'Тестування' },
      evening: { win: 'Перевірила сценарій' },
      tasks: [],
      goalsProgress: [],
    } as Parameters<typeof buildDayAnalysisPrompt>[0]

    const prompt = buildDayAnalysisPrompt(data)

    expect(prompt).toContain('стан → ціль → вибір → рішення → дії')
    expect(prompt).toContain('Якщо даних недостатньо')
    expect(prompt).toContain('Не вигадуй')
    expect(prompt).toContain('Не називай невиконання причиною чи невдачею')
    expect(prompt).toContain('чітко позначай як припущення')
    expect(prompt).toContain('інакше порожній масив')
    expect(prompt).toContain('Спокій')
    expect(prompt).toContain('Перевірила сценарій')
  })
})
