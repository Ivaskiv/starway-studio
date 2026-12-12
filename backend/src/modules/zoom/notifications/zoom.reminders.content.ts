import { buildZoomCalendarUrl } from '../urls.js'

export type ZoomReminderWindowId = 'ZOOM_REMINDER_2H' | 'ZOOM_REMINDER_5M'
export type ZoomReminderSession = {
  id: string
  scheduledAt: Date
  topic: string
  requests: unknown
}

export function asSessionRequests(requests: unknown): Record<string, unknown> {
  if (!requests || Array.isArray(requests) || typeof requests !== 'object') {
    return {}
  }

  return requests as Record<string, unknown>
}

export function resolveReminderCtaUrl(windowId: ZoomReminderWindowId, session: ZoomReminderSession): string {
  const calendarUrl = buildZoomCalendarUrl({
    intent: 'booking',
    sessionId: session.id,
  })
  const zoomLink = String(asSessionRequests(session.requests).zoomLink ?? '').trim()

  if (windowId === 'ZOOM_REMINDER_5M' && zoomLink) {
    return zoomLink
  }

  return calendarUrl
}

export function resolveReminderMessageBody(
  windowId: ZoomReminderWindowId,
  session: ZoomReminderSession,
  isGroupPractice: boolean,
): string {
  const requests = asSessionRequests(session.requests)
  const zoomLink = String(requests.zoomLink ?? '').trim()
  const topic = session.topic?.trim() || (isGroupPractice ? 'Групова Zoom-практика' : 'Індивідуальна Zoom-сесія')
  const sessionLabel = isGroupPractice ? '🟣 ГРУПОВА ПРАКТИКА' : '🟣 Індивідуальна сесія'

  if (windowId === 'ZOOM_REMINDER_2H') {
    return [
      '🔔 НАГАДУВАННЯ',
      '',
      'Твоя Zoom-сесія розпочнеться через 2 години.',
      '',
      sessionLabel,
      `💬 ${topic}`,
      '',
      zoomLink
        ? 'Zoom-посилання вже доступне в деталях сесії.'
        : 'Zoom-посилання ще не додано. Відкрий деталі сесії.',
    ].join('\n')
  }

  return [
    '🔔 ZOOM ЧЕРЕЗ 5 ХВИЛИН',
    '',
    'Твоя Zoom-сесія починається зовсім скоро.',
    '',
    sessionLabel,
    `💬 ${topic}`,
    '',
    zoomLink
      ? 'Переходь у Zoom за кнопкою нижче.'
      : 'Zoom-посилання ще не додано. Відкрий деталі сесії.',
  ].join('\n')
}

export function resolveReminderCtaText(
  windowId: ZoomReminderWindowId,
  session: ZoomReminderSession,
): string {
  const zoomLink =
    String(asSessionRequests(session.requests).zoomLink ?? '').trim()

  if (zoomLink) {
    return 'ПРИЄДНАТИСЯ ДО ZOOM'
  }

  return 'ДЕТАЛІ СЕСІЇ'
}

