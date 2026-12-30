import { Info } from 'lucide-react'
import { useState } from 'react'

import { BaseModal } from '@/features/modals/BaseModal'
import { PATH_THEME } from './pathTheme'

interface InfoDotProps {
  /** Accessible name and modal title. */
  title: string
  /** Paragraphs: the first one is the hover hint, all of them are in the modal. */
  lines: readonly string[]
  /** Optional reference table shown in the modal under the paragraphs. */
  rows?: ReadonlyArray<readonly [string, string]>
  /** Called when the modal opens or closes (used to remember the guide hint state). */
  onOpenChange?: (open: boolean) => void
}

/** Note in a circle: hover or focus shows a short hint, a click opens a centered modal. */
export default function InfoDot({ title, lines, rows, onOpenChange }: InfoDotProps) {
  const [open, setOpenState] = useState(false)
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  return (
    <span
      className="group relative inline-flex"
      onClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={title}
        onClick={() => setOpen(true)}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-[rgba(255,255,255,0.14)] text-[var(--text-secondary)] outline-none transition-colors hover:border-[rgba(var(--accent-soft-rgb),0.7)] hover:text-[var(--text-primary)] focus-visible:border-[rgba(var(--accent-soft-rgb),0.7)]"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full right-0 z-20 mb-2 w-52 rounded-xl border border-[rgba(255,255,255,0.16)] bg-[linear-gradient(145deg,#1a2a4d,#101b33)] px-2.5 py-2 text-left text-[11.5px] font-normal normal-case leading-snug tracking-normal text-[var(--text-secondary)] opacity-0 shadow-[0_10px_26px_rgba(0,0,0,0.5)] transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 ${PATH_THEME}`}
      >
        <span className="mb-0.5 block font-semibold text-[var(--text-primary)]">{title}</span>
        {lines[0]}
      </span>
      <BaseModal
        isOpen={open}
        onClose={() => setOpen(false)}
        fitVisualViewport
        containerClassName="z-[1000] items-center justify-center p-4"
        panelClassName={`max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)] ${PATH_THEME}`}
      >
        <div className="space-y-3 text-left" role="dialog" aria-label={title}>
          <h3 className="text-lg font-medium text-[var(--text-primary)]">{title}</h3>
          {lines.map(text => (
            <p key={text} className="text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
          ))}
          {rows ? (
            <ul className="space-y-2 border-t border-[var(--border)] pt-3 text-sm">
              {rows.map(([label, value]) => (
                <li key={label} className="flex items-start justify-between gap-3">
                  <span className="text-[var(--text-secondary)]">{label}</span>
                  <span className="text-right text-[var(--text-primary)]">{value}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" onClick={() => setOpen(false)} className="hero-cta-primary mt-2 w-full rounded-2xl py-3 text-sm font-semibold">
            Зрозуміло
          </button>
        </div>
      </BaseModal>
    </span>
  )
}
