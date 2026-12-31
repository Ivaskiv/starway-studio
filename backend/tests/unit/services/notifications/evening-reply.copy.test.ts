import { describe, expect, it } from 'vitest'

import { getSessionSavedCopy } from '../../../../src/lib/notifications/dailyReminderCopy.ts'
import { buildMentorTelegramActions } from '../../../../src/services/notifications/NotificationService.foundation.ts'

describe('evening reply in chat', () => {
  it('confirms the saved answer and shows points only when credited', () => {
    expect(getSessionSavedCopy(5)).toEqual(['<b>Записано</b>', 'Зараховано: +5 балів'])
    expect(getSessionSavedCopy(0)).toEqual(['<b>Записано</b>'])
    expect(getSessionSavedCopy(5).join(' ')).not.toMatch(/AI|ШІ|✅/)
  })

  it('offers reply here, the app and a quiet exit, in that order', () => {
    const actions = buildMentorTelegramActions({ miniAppUrl: 'https://app.example/miniapp', telegramCallback: 'resume_evening_session' })
    expect(actions.map(action => action.text)).toEqual(['Відповісти тут', 'У застосунку', 'Не сьогодні'])
    expect(actions[0]).toMatchObject({ mode: 'callback', url: 'resume_evening_session' })
    expect(actions[2]).toMatchObject({ mode: 'callback', url: 'dismiss_task' })
  })

  it('keeps the morning session in the app only', () => {
    const actions = buildMentorTelegramActions({ miniAppUrl: 'https://app.example/miniapp', telegramCallback: null })
    expect(actions.map(action => action.text)).toEqual(['У застосунку', 'Не сьогодні'])
  })
})

describe('evening reminder keyboard', () => {
  it('puts the primary button alone and the two short buttons side by side', async () => {
    const { buildTelegramReplyMarkup } = await import('../../../../src/services/notifications/NotificationService.telegram.ts')
    const markup = buildTelegramReplyMarkup({
      title: 't',
      body: 'b',
      ctaActions: buildMentorTelegramActions({ miniAppUrl: 'https://app.example/miniapp', telegramCallback: 'resume_evening_session' }),
    } as never)
    expect(markup?.inline_keyboard.map(row => row.map(button => button.text))).toEqual([
      ['Відповісти тут'],
      ['У застосунку', 'Не сьогодні'],
    ])
  })
})
