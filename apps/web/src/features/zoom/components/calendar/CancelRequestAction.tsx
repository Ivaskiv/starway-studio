import { useState } from 'react'

import { CANCEL_REQUEST_TEXT } from '../../content/statusHints'
import { useCancelZoomCommerceRequestMutation } from '../../zoom.api'
import type { ZoomCalendarSession } from '../../zoom.types'
import { formatIndividualTime } from '../../utils/userPanelPresentation'

/** Only the client's own request that is not paid yet; a paid session has money behind it and needs the coach. */
export function canCancelRequest(session: ZoomCalendarSession, now = Date.now()): boolean {
  return Boolean(session.commerceRequestId)
    && (session.commerceStatus === 'REQUESTED' || session.commerceStatus === 'APPROVED_PENDING_PAYMENT')
    && session.status === 'SCHEDULED'
    && ['individual', 'private'].includes(String(session.type).toLowerCase())
    && Date.parse(session.scheduledAt) > now
}

/** Two steps, so a stray tap never cancels anything. */
export function CancelRequestAction({ session }: { session: ZoomCalendarSession }) {
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [cancelRequest, { isLoading }] = useCancelZoomCommerceRequestMutation()
  const requestId = session.commerceRequestId
  if (!requestId || !canCancelRequest(session)) return null

  const confirm = async () => {
    setFailed(false)
    try {
      await cancelRequest(requestId).unwrap()
    } catch {
      setFailed(true)
    }
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="mt-1 min-h-11 w-full rounded-xl text-xs font-medium text-white/60 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
        {CANCEL_REQUEST_TEXT.open}
      </button>
    )
  }
  return (
    <div role="group" aria-label={CANCEL_REQUEST_TEXT.open} className="mt-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-xs font-semibold text-white">{CANCEL_REQUEST_TEXT.question(formatIndividualTime(session.scheduledAt))}</p>
      <p className="mt-0.5 text-xs text-white/60">{CANCEL_REQUEST_TEXT.consequence}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" disabled={isLoading} onClick={() => setAsking(false)} className="min-h-11 rounded-xl border border-white/15 px-2 text-xs font-semibold text-white disabled:opacity-50">
          {CANCEL_REQUEST_TEXT.keep}
        </button>
        <button type="button" disabled={isLoading} onClick={() => void confirm()} className="min-h-11 rounded-xl border border-rose-400/45 bg-rose-500/10 px-2 text-xs font-semibold text-rose-100 disabled:opacity-50">
          {isLoading ? CANCEL_REQUEST_TEXT.cancelling : CANCEL_REQUEST_TEXT.confirm}
        </button>
      </div>
      {failed && <p role="alert" className="mt-2 text-xs text-rose-200">{CANCEL_REQUEST_TEXT.failed}</p>}
    </div>
  )
}
