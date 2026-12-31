import { BaseModal } from '@/features/modals/BaseModal'

import { INDIVIDUAL_BOOKING_SUCCESS } from '../../content/bookingLabels'

interface IndividualBookingSuccessProps {
  dateLabel: string
  timeLabel: string
  onClose: () => void
}

/** Confirms a sent individual request; closing it reveals the booked day in the calendar. */
export function IndividualBookingSuccess({ dateLabel, timeLabel, onClose }: IndividualBookingSuccessProps) {
  return (
    <BaseModal
      isOpen
      onClose={onClose}
      fitVisualViewport
      containerClassName="z-[1000] items-center justify-center p-4"
      panelClassName="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
    >
      <div className="space-y-3 text-left" role="dialog" aria-label={INDIVIDUAL_BOOKING_SUCCESS.title}>
        <h3 className="text-lg font-medium text-[var(--text-primary)]">{INDIVIDUAL_BOOKING_SUCCESS.title}</h3>
        <p className="text-sm font-semibold capitalize text-[var(--accent-soft)]">{INDIVIDUAL_BOOKING_SUCCESS.when(dateLabel, timeLabel)}</p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{INDIVIDUAL_BOOKING_SUCCESS.confirmation}</p>
        <div className="flex items-center gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-2xl border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
            {INDIVIDUAL_BOOKING_SUCCESS.close}
          </button>
          <button type="button" onClick={onClose} className="hero-cta-primary flex-1 rounded-2xl py-3 text-sm font-semibold">
            {INDIVIDUAL_BOOKING_SUCCESS.showInCalendar}
          </button>
        </div>
      </div>
    </BaseModal>
  )
}
