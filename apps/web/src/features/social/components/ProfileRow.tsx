import type { ReactNode } from 'react'
import { ChevronRight, ExternalLink, type LucideIcon } from 'lucide-react'

interface ProfileRowProps {
  icon: LucideIcon
  title: string
  sub?: string
  onClick: () => void
  /** `external` marks rows that leave the Mini App. */
  trailing?: 'chevron' | 'external'
  disabled?: boolean
  ariaHasPopup?: 'dialog'
  badge?: ReactNode
}

/** The single row pattern of the profile page: outlined circle icon, title, short sub line, trailing mark. */
export default function ProfileRow({ icon: Icon, title, sub, onClick, trailing = 'chevron', disabled, ariaHasPopup, badge }: ProfileRowProps) {
  const Trailing = trailing === 'external' ? ExternalLink : ChevronRight
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-haspopup={ariaHasPopup}
      data-profile-row={title}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[rgba(255,255,255,0.03)] disabled:opacity-50"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[rgba(var(--accent-soft-rgb),0.45)] text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-[var(--text-primary)]">{title}</span>
        {sub && <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{sub}</span>}
      </span>
      {badge}
      <Trailing className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
    </button>
  )
}
