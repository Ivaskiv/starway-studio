import { expect, it, vi } from 'vitest'
vi.mock('@/db/client.js', () => ({ prisma: {} }))
vi.mock('@/lib/openai.js', () => ({ openai: {} }))
import { buildDayAnalysisPrompt } from '@/modules/daily-cycle/ai.ts'
it('includes the approved result, canonical status, focus and goal progress in the actual prompt', () => {
  const prompt = buildDayAnalysisPrompt({ date: '2026-11-25', morning: { focus: 'фокус дня' }, evening: { win: 'перемога' }, tasks: [{ text: 'дія', completed: true, status: 'done', result: 'дозволений результат' }], goalsProgress: [{ title: 'ціль', progress: 42, status: 'active' }] })
  expect(prompt).toContain('фокус дня')
  expect(prompt).toContain('перемога')
  expect(prompt).toContain('дозволений результат')
  expect(prompt).toContain('"status":"done"')
  expect(prompt).toContain('"progress":42')
})
