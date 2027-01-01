//backend/src/modules/zoom/urls.ts
import { resolveTelegramWebappBaseUrl } from '../../config/webapp.js'

export type ZoomCalendarUrlParams = {
  intent?: string | null
  sessionId?: string | null
  cacheBust?: string | number | null
  zoomRole?: 'user' | 'coach' | 'ops' | null
  /** Kyiv day (YYYY-MM-DD) the calendar opens expanded. */
  date?: string | null
  /** Opens the individual form on this time, to change the given request. */
  scheduledAt?: string | null
  changeRequestId?: string | null
}

export function buildZoomCalendarUrl(params: ZoomCalendarUrlParams = {}): string {
  const base = resolveTelegramWebappBaseUrl().replace(/\/$/, '')
  const search = new URLSearchParams()
  const intent = String(params.intent ?? '').trim()
  const sessionId = String(params.sessionId ?? '').trim()
  const cacheBust = String(params.cacheBust ?? '').trim()
  const zoomRole = params.zoomRole ?? 'user'

  if (intent) {
    search.set('intent', intent)
  }

  if (sessionId) {
    search.set('sessionId', sessionId)
  }

  const date = String(params.date ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    search.set('date', date)
  }

  if (params.changeRequestId) {
    search.set('change', params.changeRequestId)
    if (params.scheduledAt) search.set('scheduledAt', params.scheduledAt)
  }

  if (cacheBust) {
    search.set('v', cacheBust)
  }

  search.set('zoomRole', zoomRole)

  const query = search.toString()
  return query ? `${base}/miniapp/zoom-calendar?${query}` : `${base}/miniapp/zoom-calendar`
}
