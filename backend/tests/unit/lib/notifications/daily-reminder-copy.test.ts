import { describe, expect, it } from 'vitest'
import { getDailyReminderCopy } from '../../../../src/lib/notifications/dailyReminderCopy.js'
import { buildNotificationContent } from '../../../../src/lib/notifications/templates.js'
import { NotificationEvent } from '../../../../src/services/notifications/NotificationEvent.js'

const FORBIDDEN = [/Твій фокус/i, /Mini App, сайт/i, /Telegram тут не/i, /у систему/i, /\bAI\b/i, /штучн/i]

describe('daily reminder copy', () => {
  it.each(['morning', 'evening'] as const)('%s copy has no clashing product name, meta lines or AI mentions', (session) => {
    const copy = getDailyReminderCopy(session, 'Ірина')
    for (const text of [copy.title, copy.body, copy.intro]) {
      for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern)
    }
  })

  it('greets by name in the morning and falls back to a neutral word', () => {
    expect(getDailyReminderCopy('morning', 'Ірина').title).toBe('Доброго ранку, Ірина')
    expect(getDailyReminderCopy('morning', '  ').title).toBe('Доброго ранку, друже')
    expect(getDailyReminderCopy('morning').title).not.toMatch(/undefined|null/)
    expect(getDailyReminderCopy('evening', 'Ірина').title).toBe('Як минув день?')
  })

  it('has no emoji in system titles', () => {
    for (const session of ['morning', 'evening'] as const) {
      expect(getDailyReminderCopy(session, 'Ірина').title).not.toMatch(/\p{Extended_Pictographic}/u)
    }
  })

  it('template catalog uses the same single source', () => {
    const morning = buildNotificationContent(NotificationEvent.DAILY_MORNING_DUE, { userName: 'Ірина' })
    const evening = buildNotificationContent(NotificationEvent.DAILY_EVENING_DUE, { userName: 'Ірина' })
    expect(morning).toMatchObject({ title: 'Доброго ранку, Ірина', ctaText: 'Почати' })
    expect(evening).toMatchObject({ title: 'Як минув день?', ctaText: 'Підбити підсумок' })
  })
})
