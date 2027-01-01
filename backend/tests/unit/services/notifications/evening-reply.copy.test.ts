import { beforeEach, describe, expect, it, vi } from 'vitest'

const sent = vi.hoisted(() => [] as Array<{ text: string; markup: unknown }>)
const gate = vi.hoisted(() => ({ closed: false }))

vi.mock('@/modules/telegram-mentor/conversation/delivery/planDelivery.js', () => ({
  planMessage: async (_ctx: unknown, _method: string, _key: string, text: string, markup: unknown) => {
    sent.push({ text, markup })
  },
}))
vi.mock('@/modules/telegram-mentor/services/delivery/decision-transport.js', () => ({
  renderDecisionUnlessDailySessionOpen: async () => gate.closed,
}))
vi.mock('@/modules/telegram-mentor/handlers/questionFlow.js', () => ({
  answerQuestion: vi.fn(),
  resumeQuestionSession: vi.fn(),
}))

import { getSessionSavedCopy } from '../../../../src/lib/notifications/dailyReminderCopy.ts'
import { handleEvening } from '../../../../src/modules/telegram-mentor/handlers/evening.ts'
import { handleMorning } from '../../../../src/modules/telegram-mentor/handlers/morning.ts'

const ctx = { chat: { id: 1 } } as never

describe('day session asked for in chat', () => {
  beforeEach(() => {
    sent.length = 0
    gate.closed = false
  })

  it.each([
    [handleEvening, 'ai_evening', 'Відповісти'],
    [handleMorning, 'ai_morning', 'Почати ранок'],
  ] as const)('always gives one button to the exact question screen', async (handler, startapp, label) => {
    await handler(ctx)
    expect(sent).toHaveLength(1)
    const { inline_keyboard: rows } = sent[0].markup as { inline_keyboard: Array<Array<{ text: string }>> }
    expect(rows.flat().map(button => button.text)).toEqual([label])
    expect(JSON.stringify(rows)).toContain(`startapp=${startapp}`)
  })

  it('leaves the closed-access reply to the access decision', async () => {
    gate.closed = true
    await handleEvening(ctx)
    expect(sent).toEqual([])
  })

  it('confirms the saved answer and shows points only when credited', () => {
    expect(getSessionSavedCopy(5)).toEqual(['<b>Записано</b>', 'Зараховано: +5 балів'])
    expect(getSessionSavedCopy(0)).toEqual(['<b>Записано</b>'])
  })
})
