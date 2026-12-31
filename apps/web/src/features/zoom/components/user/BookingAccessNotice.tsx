import { BaseModal } from '@/features/modals/BaseModal'

import { BOOKING_ACCESS_NOTICE } from '../../content/bookingLabels'

interface BookingAccessNoticeProps {
  /** ISO date when the FOKUS access ended; null when the user never had it. */
  expiredAt: string | null
  onClose: () => void
  onOpenPlans: () => void
  /** The individual session is paid on its own, so it stays available without ФОКУС. */
  onOpenIndividual: () => void
}

function formatDate(value: string): string | null {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Explains why the group practice is closed and offers the individual session, so the plans page never opens without a reason. */
export function BookingAccessNotice({ expiredAt, onClose, onOpenPlans, onOpenIndividual }: BookingAccessNoticeProps) {
  const dateLabel = expiredAt ? formatDate(expiredAt) : null
  const text = dateLabel ? BOOKING_ACCESS_NOTICE.expired(dateLabel) : BOOKING_ACCESS_NOTICE.none

  return (
    <BaseModal
      isOpen
      onClose={onClose}
      fitVisualViewport
      containerClassName="z-[1000] items-center justify-center p-4"
      panelClassName="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
    >
      <div className="space-y-3 text-left" role="dialog" aria-label={BOOKING_ACCESS_NOTICE.title}>
        <h3 className="text-lg font-medium text-[var(--text-primary)]">{BOOKING_ACCESS_NOTICE.title}</h3>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
        <button type="button" onClick={onOpenIndividual} className="w-full rounded-2xl border border-[rgba(var(--accent-soft-rgb),0.7)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">
          {BOOKING_ACCESS_NOTICE.individual}
        </button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="rounded-2xl border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
            {BOOKING_ACCESS_NOTICE.close}
          </button>
          <button type="button" onClick={onOpenPlans} className="hero-cta-primary flex-1 rounded-2xl py-3 text-sm font-semibold">
            {BOOKING_ACCESS_NOTICE.plans}
          </button>
        </div>
      </div>
    </BaseModal>
  )
}
