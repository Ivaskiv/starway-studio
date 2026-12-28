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
  it.each(['V3', '550e8400-e29b-41d4-a716-446655440000'])('uses a neutral greeting for %s', async firstName => {
    const message = await buildNotificationMessage(NotificationEvent.STREAK_MILESTONE, { ...recipient, firstName }, { current: 7 })
    expect(message.body).not.toContain(firstName)
    expect(message.body).toContain('Привіт,')
    expect(`${message.title} ${message.body} ${message.ctaText}`).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('tracker'))
  })

  it.each(['V3', '550e8400-e29b-41d4-a716-446655440000'])('keeps focus copy neutral for %s', async firstName => {
    const message = await buildNotificationMessage(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, { ...recipient, firstName })
    expect(message.body).toMatch(/^Між практиками/)
    expect(message.body).not.toContain(firstName)
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('subscription'))
  })

  it('opens the profile, not the access plans, from the level-up message', async () => {
    const message = await buildNotificationMessage(NotificationEvent.LEVEL_UP, recipient, { level: 3 })
    expect(message.ctaText).toBe('Відкрити нові можливості')
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('profile'))
    expect(message.ctaUrl).not.toContain('level_up')
  })

  it('preserves a valid name and the milestone action', async () => {
    const message = await buildNotificationMessage(NotificationEvent.STREAK_MILESTONE, recipient, { current: 30 })
    expect(message.body).toContain('Віра,')
    expect(`${message.title} ${message.body} ${message.ctaText}`).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(message.ctaText).toBe('Відкрити нагороду')
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('level_up'))
  })

  it('keeps the morning callback while removing emoji from the message', async () => {
    const message = await buildNotificationMessage(NotificationEvent.DAILY_MORNING_DUE, recipient)
    expect(`${message.title} ${message.body} ${message.telegramHtml} ${message.ctaActions?.map(action => action.text).join(' ')}`).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(message.ctaActions).toEqual(expect.arrayContaining([
      expect.objectContaining({ mode: 'callback', url: 'resume_morning_session' }),
    ]))
  })
})
