import { Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { BaseModal } from '@/features/modals/BaseModal'
import { PATH_THEME } from './pathTheme'
import { ROAD_TEXT } from '../content/pathContent'
import type { RoadEntryView } from './PathRoad'

interface PathAwardModalProps {
  entry: RoadEntryView | null
  onClose: () => void
}

/** Always centered both ways; one action. */
export default function PathAwardModal({ entry, onClose }: PathAwardModalProps) {
  const navigate = useNavigate()
  return (
    <BaseModal
      isOpen={Boolean(entry)}
      onClose={onClose}
      fitVisualViewport
      containerClassName="z-[1000] items-center justify-center p-4"
      panelClassName={`max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)] ${PATH_THEME}`}
    >
      {entry ? (
        <div className="space-y-2 text-center" role="dialog" aria-label={entry.title}>
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 ${
              entry.reached ? 'border-[var(--semantic-success)] text-[var(--semantic-success)]' : 'border-[var(--border)] text-[var(--text-muted)]'
            }`}
          >
            <Check className="h-6 w-6" />
          </div>
          <h3 className="pt-1 text-lg font-medium text-[var(--text-primary)]">{entry.title}</h3>
          <p className={`text-xs font-semibold ${entry.reached ? 'text-[var(--semantic-success)]' : 'text-[var(--text-muted)]'}`}>
            {entry.reached ? ROAD_TEXT.received : ROAD_TEXT.notReceived}
          </p>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{entry.text}</p>
          {entry.href ? (
            <button
              type="button"
              onClick={() => { const href = entry.href; onClose(); if (href) navigate(href) }}
              className="hero-cta-primary mt-3 w-full rounded-2xl py-3 text-sm font-semibold"
            >
              {ROAD_TEXT.go}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className={entry.href
              ? 'min-h-11 w-full rounded-2xl text-sm font-medium text-[var(--text-secondary)]'
              : 'hero-cta-primary mt-3 w-full rounded-2xl py-3 text-sm font-semibold'}
          >
            {ROAD_TEXT.ok}
          </button>
        </div>
      ) : null}
    </BaseModal>
  )
}
