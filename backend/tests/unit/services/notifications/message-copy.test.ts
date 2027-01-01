import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/modules/deeplinks/service.js', () => ({
  generateDeepLink: vi.fn().mockResolvedValue({ token: 'test-token' }),
  buildTelegramDeepLink: vi.fn(),
}))

import { NotificationEvent } from '../../../../src/services/notifications/NotificationEvent.js'
import { buildNotificationMessage } from '../../../../src/services/notifications/NotificationService.message.js'
import { buildMiniAppStartUrl } from '../../../../src/services/notifications/NotificationService.foundation.js'

const recipient = {
  id: 'user-1', firstName: 'Віра', email: null,
  telegramChatId: '123456', telegramUserId: '123456', telegramLinks: [],
}

describe('notification message copy', () => {
  it.each(['V3', '550e8400-e29b-41d4-a716-446655440000'])('never puts a technical name into the rhythm message for %s', async firstName => {
    const message = await buildNotificationMessage(NotificationEvent.STREAK_MILESTONE, { ...recipient, firstName }, { current: 7 })
    expect(message.body).not.toContain(firstName)
    expect(`${message.title} ${message.body} ${message.ctaText}`).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('path'))
  })

  it.each(['V3', '550e8400-e29b-41d4-a716-446655440000'])('keeps focus copy neutral for %s', async firstName => {
    const message = await buildNotificationMessage(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, { ...recipient, firstName })
    expect(message.body).toMatch(/^Між практиками/)
    expect(message.body).not.toContain(firstName)
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('subscription'))
  })

  it('announces the new level by its stage and opens the path screen', async () => {
    const message = await buildNotificationMessage(NotificationEvent.LEVEL_UP, recipient, { level: 3 })
    expect(message.title).toBe('Новий рівень: ЦІЛЬ I')
    expect(message.body).toBe('Етап СТАН пройдено. Тепер головне — сформулювати, чого ти хочеш.')
    expect(message.ctaText).toBe('Відкрити мій шлях')
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('path'))
    expect(`${message.title} ${message.body}`).not.toMatch(/NEUROGEMS|BITMIND|XP|Thinker|\p{Extended_Pictographic}/iu)
  })

  it('sends the approved rhythm milestone text with the points and opens the path screen', async () => {
    const message = await buildNotificationMessage(NotificationEvent.STREAK_MILESTONE, recipient, { current: 7, points: 30 })
    expect(message.body).toBe('Тиждень у ритмі. Це вже система, а не випадок. Зараховано 30 балів.')
    expect(message.ctaText).toBe('Відкрити мій шлях')
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('path'))
    expect(`${message.title} ${message.body} ${message.ctaText}`).not.toMatch(/\p{Extended_Pictographic}|NEUROGEMS|BITMIND/iu)
  })

  it('falls back to the plain morning greeting with one app button when stored facts are unavailable', async () => {
    const message = await buildNotificationMessage(NotificationEvent.DAILY_MORNING_DUE, recipient)
    expect(`${message.title} ${message.body} ${message.telegramHtml} ${message.ctaActions?.map(action => action.text).join(' ')}`).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(message.ctaActions).toBeUndefined()
    expect(message).toMatchObject({ title: 'Доброго ранку, Віра', ctaText: 'Почати ранок', ctaUrl: buildMiniAppStartUrl('ai_morning'), ctaMode: 'web_app' })
  })

  it.each([NotificationEvent.DAILY_EVENING_DUE, NotificationEvent.AI_INACTIVE])('%s has one button that opens the question screen', async event => {
    const message = await buildNotificationMessage(event, recipient, { openTask: 'Крок' })
    expect(message).toMatchObject({ ctaText: 'Відповісти', ctaMode: 'web_app' })
    expect(message.ctaUrl).toMatch(/startapp=ai_(morning|evening)$/)
    expect(message.ctaActions).toBeUndefined()
  })
})
