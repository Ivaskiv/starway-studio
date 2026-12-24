import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/lib/telegram.js', () => ({ bot: { telegram: { sendMessage: vi.fn() } } }))

import { NotificationEvent } from '../../../../src/services/notifications/NotificationEvent.ts'
import {
  resolveNotificationTemplateKey,
  resolveNotificationType,
} from '../../../../src/services/notifications/domain/notificationPolicy.ts'
import { isNotificationRoleAllowed } from '../../../../src/services/notifications/domain/notificationRoleRules.ts'
import { buildNotificationMessage } from '../../../../src/services/notifications/NotificationService.message.ts'
import { buildMiniAppStartUrl } from '../../../../src/services/notifications/NotificationService.foundation.ts'
import { resolveFlowTimerContext } from '../../../../src/core/state-machine/flowTimingFoundation.ts'

const recipient = {
  id: 'user-1',
  firstName: 'Віра',
  email: null,
  telegramChatId: '123456',
  telegramUserId: '123456',
  telegramLinks: [],
}

describe('FOCUS_TO_AI_FIRST_LEAD notification contract', () => {
  it('registers as a stable AI reminder template', () => {
    expect(resolveNotificationType(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD)).toBe('AI_REMINDER')
    expect(resolveNotificationTemplateKey(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD)).toBe('focus_to_ai_first_lead')
  })

  it('is isolated to an effective USER or TRIAL role', () => {
    expect(isNotificationRoleAllowed(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, 'COACH', 'USER')).toBe(true)
    expect(isNotificationRoleAllowed(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, 'USER', 'COACH')).toBe(false)
    expect(isNotificationRoleAllowed(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, 'COACH', 'COACH')).toBe(false)
  })

  it('uses the canonical ABSystem AI information CTA with a valid name', async () => {
    const message = await buildNotificationMessage(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, recipient)

    expect(message).toMatchObject({
      title: 'ABSystem',
      ctaText: 'ПРО ABSYSTEM',
    })
    expect(message.body).toContain('Віра,')
    expect(`${message.title} ${message.body} ${message.telegramHtml}`).not.toMatch(/\bAI\b|ШІ/i)
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('subscription'))
  })

  it.each(['undefined', '12345', '<admin>'])('uses neutral copy for an invalid first name: %s', async (firstName) => {
    const message = await buildNotificationMessage(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, {
      ...recipient,
      firstName,
    })

    expect(message.body).toMatch(/^Між практиками/)
    expect(message.body).not.toContain(firstName)
    expect(`${message.title} ${message.body} ${message.telegramHtml}`).not.toMatch(/\bAI\b|ШІ/i)
    expect(message.ctaText).toBe('ПРО ABSYSTEM')
    expect(message.ctaUrl).toBe(buildMiniAppStartUrl('subscription'))
  })

  it('leaves established Zoom follow-up registration unchanged', () => {
    expect(resolveNotificationTemplateKey(NotificationEvent.AB_TEST_FOLLOWUP, {
      flow_timer_id: 'ZOOM_REMINDER_24H',
    })).toBe('ZOOM_REMINDER_24H')
  })

  it('does not bind the calendar lead event to a Zoom attendance timer', () => {
    expect(resolveFlowTimerContext({
      trigger_event: NotificationEvent.FOCUS_TO_AI_FIRST_LEAD,
    })).toEqual({ timer: null, rule: null })
  })
})
