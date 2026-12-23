import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/services/notifications/NotificationService.queue.js', () => ({
  NotificationServiceQueue: class {},
}))
vi.mock('../../../../src/services/notifications/NotificationService.js', () => ({ notificationService: {} }))

import { NotificationServiceScheduler } from '../../../../src/services/notifications/NotificationService.scheduler.js'
import { buildMiniAppStartUrl } from '../../../../src/services/notifications/NotificationService.foundation.js'

describe('daily actions notification', () => {
  it.each([[0, 'дій'], [1, 'дія'], [2, 'дії'], [4, 'дії'], [5, 'дій'], [11, 'дій'], [21, 'дія'], [22, 'дії'], [25, 'дій']])(
    'renders the actual count %i with form %s', async (count, form) => {
      const send = vi.fn()
      const owner = { shouldSuppressMentorTaskNotification: vi.fn().mockResolvedValue(false), sendDirectTelegramNotification: send }
      await NotificationServiceScheduler.prototype.sendNewMicroTasks.call(owner as never, 'user-1', 'Віра', Array(count).fill('Дія'))
      expect(send).toHaveBeenCalledOnce()
      expect(send.mock.calls[0][0]).toMatchObject({
        title: 'Дії на сьогодні',
        ctaText: 'ВІДКРИТИ ДІЇ',
        ctaUrl: buildMiniAppStartUrl('tasks'),
        body: expect.stringContaining(`Віра, на сьогодні: ${count} ${form}.`),
        telegramHtml: expect.stringContaining(`Віра, на сьогодні: ${count} ${form}.`),
      })
    },
  )

  it.each(['V3', '550e8400-e29b-41d4-a716-446655440000', 'Привіт'])('does not address the user by %s', async name => {
    const send = vi.fn()
    const owner = { shouldSuppressMentorTaskNotification: vi.fn().mockResolvedValue(false), sendDirectTelegramNotification: send }
    await NotificationServiceScheduler.prototype.sendNewMicroTasks.call(owner as never, 'user-1', name, ['Перша дія'])
    const message = send.mock.calls[0][0]
    expect(message.body).toContain('На сьогодні: 1 дія.')
    expect(message.body).not.toContain(name)
    expect(message.telegramHtml).not.toContain(name)
    expect(`${message.title} ${message.body} ${message.telegramHtml} ${message.ctaText}`).not.toMatch(/AI|ШІ|\p{Extended_Pictographic}/u)
  })
})
