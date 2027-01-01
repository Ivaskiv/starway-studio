import { describe, expect, it } from 'vitest'

import { getSessionSavedCopy } from '../../../../src/lib/notifications/dailyReminderCopy.ts'
import { buildMentorTelegramActions } from '../../../../src/services/notifications/NotificationService.foundation.ts'

describe('evening reply in chat', () => {
  it('confirms the saved answer and shows points only when credited', () => {
    expect(getSessionSavedCopy(5)).toEqual(['<b>Записано</b>', 'Зараховано: +5 балів'])
    expect(getSessionSavedCopy(0)).toEqual(['<b>Записано</b>'])
    expect(getSessionSavedCopy(5).join(' ')).not.toMatch(/AI|ШІ|✅/)
  })

  it('offers reply here and the app, in that order', () => {
    const actions = buildMentorTelegramActions({ miniAppUrl: 'https://app.example/miniapp', telegramCallback: 'resume_evening_session' })
    expect(actions.map(action => action.text)).toEqual(['Відповісти тут', 'У застосунку'])
    expect(actions[0]).toMatchObject({ mode: 'callback', url: 'resume_evening_session' })
  })
})

describe('evening reminder keyboard', () => {
  it('puts the primary button first', async () => {
    const { buildTelegramReplyMarkup } = await import('../../../../src/services/notifications/NotificationService.telegram.ts')
    const markup = buildTelegramReplyMarkup({
      title: 't',
      body: 'b',
      ctaActions: buildMentorTelegramActions({ miniAppUrl: 'https://app.example/miniapp', telegramCallback: 'resume_evening_session' }),
    } as never)
    expect(markup?.inline_keyboard.map(row => row.map(button => button.text))).toEqual([
      ['Відповісти тут'],
      ['У застосунку'],
    ])
  })
})
