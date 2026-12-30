import { isUserCalendarSession } from '../../zoom.utils'

import { SessionCardBooking } from './SessionCardBooking'
import { SessionCardCompletionForm, SessionCardFooter } from './SessionCardCompletionForm'
import { SessionCardCoachActions, SessionCardHeader, SessionCardNotices } from './SessionCardHeader'
import { SessionCardOutcome } from './SessionCardOutcome'
import { SessionCardPendingPayment } from './SessionCardPendingPayment'
import { useSessionCard, type SessionCardProps } from './useSessionCard'

export function SessionCard(props: SessionCardProps) {
  const ctx = useSessionCard(props)
  const { session, mode, statusVariant, isPendingIndividualPayment } = ctx

  if (isPendingIndividualPayment) return <SessionCardPendingPayment ctx={ctx} />
  if (mode === 'user' && !isUserCalendarSession(session)) return null

  return (
    <div className={['mt-2 rounded-2xl border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]', statusVariant.surfaceClass].join(' ')}>
      <SessionCardHeader ctx={ctx} />
      <SessionCardCoachActions ctx={ctx} />
      <SessionCardNotices ctx={ctx} />
      <SessionCardOutcome ctx={ctx} />
      <SessionCardBooking ctx={ctx} />
      <SessionCardCompletionForm ctx={ctx} />
      <SessionCardFooter ctx={ctx} />
    </div>
  )
}
