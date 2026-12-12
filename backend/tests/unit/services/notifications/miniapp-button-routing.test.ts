import { describe, expect, it, vi } from 'vitest'

const send = vi.hoisted(() => vi.fn().mockResolvedValue(true))
vi.mock('../../../../src/lib/telegram.js', async importOriginal => ({
  ...await importOriginal<typeof import('../../../../src/lib/telegram.js')>(),
  sendDedupedTelegramMessage: send,
}))
vi.mock('../../../../src/config/webapp.js', () => ({
  resolveTelegramWebappBaseUrl: () => 'https://app.starway.test',
}))

import { buildZoomCalendarUrl } from '../../../../src/modules/zoom/urls.ts'
import { resolveReminderCtaText, resolveReminderCtaUrl } from '../../../../src/modules/zoom/notifications/zoom.reminders.content.ts'
import { NotificationEvent } from '../../../../src/services/notifications/NotificationEvent.ts'
import { buildNotificationMessage } from '../../../../src/services/notifications/NotificationService.message.ts'
import { buildTelegramReplyMarkup } from '../../../../src/services/notifications/NotificationService.telegram.ts'
import { telegramDeliveryAdapter } from '../../../../src/services/notifications/delivery/TelegramDeliveryAdapter.ts'

const user = { id: 'user-1', firstName: 'Віра', email: null, telegramChatId: '123', telegramUserId: '123', telegramLinks: [] }

async function payload(url: string, timer = 'ZOOM_REMINDER_2H') {
  const message = await buildNotificationMessage(NotificationEvent.AB_TEST_FOLLOWUP, user, {
    flow_timer_id: timer, cta_text: 'ДЕТАЛІ СЕСІЇ', cta_url: url,
  })
  return buildTelegramReplyMarkup(message)?.inline_keyboard[0][0]
}

describe('Telegram follow-up buttons', () => {
  it.each(['user', 'coach'] as const)('opens session details as a Mini App preserving %s context', async zoomRole => {
    const url = buildZoomCalendarUrl({ intent: 'booking', sessionId: 'session-1', zoomRole })
    expect(await payload(url)).toEqual({ text: 'ДЕТАЛІ СЕСІЇ', web_app: { url } })
  })

  it('uses the Mini App mechanism for other internal follow-up navigation', async () => {
    const url = 'https://app.starway.test/miniapp/zoom-calendar?zoomRole=user'
    expect(await payload(url, 'ZOOM_GROUP_PRACTICE_RESCHEDULED')).toEqual({ text: 'ДЕТАЛІ СЕСІЇ', web_app: { url } })
  })

  it('passes the web_app button through the actual delivery renderer', async () => {
    const url = buildZoomCalendarUrl({ intent: 'booking', sessionId: 'session-1', zoomRole: 'user' })
    const message = await buildNotificationMessage(NotificationEvent.AB_TEST_FOLLOWUP, user, {
      flow_timer_id: 'ZOOM_REMINDER_2H', cta_text: 'ДЕТАЛІ СЕСІЇ', cta_url: url,
    })
    send.mockClear()
    expect(await telegramDeliveryAdapter.send(user, message)).toBe(true)
    expect(send.mock.calls[0][2]).toMatchObject({
      reply_markup: { inline_keyboard: [[{ text: 'ДЕТАЛІ СЕСІЇ', web_app: { url } }]] },
    })
  })

  it.each(['ZOOM_REMINDER_2H', 'ZOOM_REMINDER_5M'] as const)('renders %s session details from the reminder owner', async timer => {
    const session = { id: 'session-1', scheduledAt: new Date('2030-01-01T10:00:00Z'), topic: 'Session', requests: {} }
    const url = resolveReminderCtaUrl(timer, session)
    const message = await buildNotificationMessage(NotificationEvent.AB_TEST_FOLLOWUP, user, {
      flow_timer_id: timer, cta_text: resolveReminderCtaText(timer, session), cta_url: url,
    })
    send.mockClear()
    expect(await telegramDeliveryAdapter.send(user, message)).toBe(true)
    expect(send.mock.calls[0][2]).toMatchObject({
      reply_markup: { inline_keyboard: [[{ text: 'ДЕТАЛІ СЕСІЇ', web_app: { url } }]] },
    })
    expect(new URL(url).searchParams.toString()).toBe('intent=booking&sessionId=session-1&zoomRole=user')
  })

  it('keeps the actual five-minute Zoom link external', async () => {
    const session = { id: 'session-1', scheduledAt: new Date('2030-01-01T10:00:00Z'), topic: 'Session', requests: { zoomLink: 'https://zoom.us/j/123' } }
    const url = resolveReminderCtaUrl('ZOOM_REMINDER_5M', session)
    const message = await buildNotificationMessage(NotificationEvent.AB_TEST_FOLLOWUP, user, {
      flow_timer_id: 'ZOOM_REMINDER_5M', cta_text: resolveReminderCtaText('ZOOM_REMINDER_5M', session), cta_url: url,
    })
    send.mockClear()
    expect(await telegramDeliveryAdapter.send(user, message)).toBe(true)
    expect(send.mock.calls[0][2]).toMatchObject({
      reply_markup: { inline_keyboard: [[{ text: 'ПРИЄДНАТИСЯ ДО ZOOM', url: 'https://zoom.us/j/123' }]] },
    })
  })

  it.each(['https://zoom.us/j/123', 'https://secure.wayforpay.com/pay', 'https://other.example/miniapp/zoom-calendar'])('keeps external link %s as a URL', async url => {
    expect(await payload(url)).toEqual({ text: 'ДЕТАЛІ СЕСІЇ', url })
  })
})
