import { useState, type MouseEvent, type KeyboardEvent } from 'react'
import type { LucideIcon } from 'lucide-react'

import { BaseModal } from '@/features/modals/BaseModal'
import { STATUS_HINTS } from '../../content/statusHints'

interface StatusIconTipProps {
  Icon: LucideIcon
  /** Tailwind text colour class. It is set on the icon itself: the global `svg.lucide` rule would override an inherited colour. */
  tone: string
  label: string
  /** `lg` draws a 44px outlined circle for the right edge of a calendar row. */
  size?: 'sm' | 'lg'
}

/** Coloured status icon: hover or focus shows a short hint, a click opens a centered modal. The label stays for screen readers. */
export function StatusIconTip({ Icon, tone, label, size = 'sm' }: StatusIconTipProps) {
  const [hover, setHover] = useState(false)
  const [open, setOpen] = useState(false)
  const hint = STATUS_HINTS[label]

  const stop = (event: MouseEvent | KeyboardEvent) => { event.stopPropagation() }
  const openModal = (event: MouseEvent | KeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (hint) setOpen(true)
  }

  return (
    <span className="relative inline-flex align-middle" onClick={stop} onKeyDown={stop}>
      <span
        role={hint ? 'button' : undefined}
        tabIndex={hint ? 0 : undefined}
        onClick={openModal}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') openModal(event) }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        className={`${size === 'lg' ? `h-11 w-11 border-[1.5px] border-current bg-white/[0.04] ${tone}` : 'h-6 w-6'} inline-flex items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--accent-soft-rgb),0.6)]`}
      >
        <Icon aria-hidden="true" className={`${size === 'lg' ? 'h-6 w-6' : 'h-4 w-4'} ${tone}`} />
        <span className="sr-only">{label}</span>
      </span>
      {hint && hover && !open ? (
        <span role="tooltip" className={`pointer-events-none absolute bottom-full ${size === 'lg' ? 'right-0' : 'left-0'} z-20 mb-1.5 w-52 rounded-xl border border-[rgba(255,255,255,0.16)] bg-[linear-gradient(145deg,#1a2a4d,#101b33)] px-2.5 py-2 text-left text-[11px] font-normal normal-case leading-snug tracking-normal text-[var(--text-secondary)] shadow-lg`}>
          {hint}
        </span>
      ) : null}
      {hint ? (
        <BaseModal
          isOpen={open}
          onClose={() => setOpen(false)}
          fitVisualViewport
          containerClassName="z-[1000] items-center justify-center p-4"
          panelClassName="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
        >
          <div className="space-y-3 text-left" role="dialog" aria-label={label}>
            <div className="flex items-center gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] ${tone}`}>
                <Icon aria-hidden="true" className={`h-5 w-5 ${tone}`} />
              </span>
              <h3 className="text-base font-medium text-[var(--text-primary)]">{label}</h3>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{hint}</p>
            <button type="button" onClick={() => setOpen(false)} className="hero-cta-primary mt-2 w-full rounded-2xl py-3 text-sm font-semibold">
              Зрозуміло
            </button>
          </div>
        </BaseModal>
      ) : null}
    </span>
  )
}
