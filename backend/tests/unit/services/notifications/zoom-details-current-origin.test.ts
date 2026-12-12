import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/db/client.js', () => ({ prisma: {} }))
vi.mock('../../../../src/lib/telegram.js', async importOriginal => ({
  ...await importOriginal<typeof import('../../../../src/lib/telegram.js')>(),
  sendDedupedTelegramMessage: vi.fn(),
}))

import { resolveReminderCtaText, resolveReminderCtaUrl, resolveReminderMessageBody } from '../../../../src/modules/zoom/notifications/zoom.reminders.content.ts'
import { NotificationEvent } from '../../../../src/services/notifications/NotificationEvent.ts'
import { buildNotificationMessage } from '../../../../src/services/notifications/NotificationService.message.ts'
import { buildTelegramReplyMarkup } from '../../../../src/services/notifications/NotificationService.telegram.ts'

const origin = process.env.TEST_ZOOM_ORIGIN || 'https://current.example.test'
const session = { id: 'group-session-fixture', scheduledAt: new Date('2030-01-01T10:00:00Z'), topic: 'Групова практика', requests: {} }
const user = { id: 'fixture-user', firstName: 'Тест', email: null, telegramChatId: '123', telegramUserId: '123', telegramLinks: [] }
afterEach(() => vi.unstubAllEnvs())

describe('group Zoom reminder payload', () => {
  it.each(['ZOOM_REMINDER_2H', 'ZOOM_REMINDER_5M'] as const)('builds %s details as a Mini App for the same session', async timer => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('TELEGRAM_WEBAPP_BASE_URL', origin)
    vi.stubEnv('PUBLIC_API_URL', origin)
    vi.stubEnv('DEV_FRONTEND_PROXY_TARGET', 'http://127.0.0.1:5173')
    const body = resolveReminderMessageBody(timer, session, true)
    const ctaUrl = resolveReminderCtaUrl(timer, session)
    const msg = await buildNotificationMessage(NotificationEvent.AB_TEST_FOLLOWUP, user, {
      flow_timer_id: timer, message_body: body, cta_text: resolveReminderCtaText(timer, session), cta_url: ctaUrl,
    })
    const button = buildTelegramReplyMarkup(msg)?.inline_keyboard[0][0]
    expect(body).toContain('ГРУПОВА ПРАКТИКА')
    expect(button).toEqual({ text: 'ДЕТАЛІ СЕСІЇ', web_app: { url: ctaUrl } })
    const url = new URL(ctaUrl)
    expect(url.origin).toBe(origin)
    expect(url.pathname).toBe('/miniapp/zoom-calendar')
    expect(url.searchParams.get('sessionId')).toBe(session.id)
    expect(url.searchParams.get('intent')).toBe('booking')
    expect(url.searchParams.get('zoomRole')).toBe('user')
  })
})
