import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

interface BottomNavBarProps {
  backLabel?: string
  backHref?: string
  onBack?: () => void
  nextLabel?: string
  nextHref?: string
  nextDisabled?: boolean
  centerText?: string
  onNext?: () => void
  appearance?: 'default' | 'daily-cycle'
}

export function BottomNavBar({
  backLabel = 'Назад',
  backHref,
  onBack,
  nextLabel = 'Далі',
  nextHref,
  nextDisabled = false,
  centerText,
  onNext,
  appearance = 'default',
}: BottomNavBarProps) {
  const navigate = useNavigate()
  const stepMatch = appearance === 'daily-cycle'
    ? centerText?.match(/^КРОК\s+(\d+)\s+З\s+(\d+)$/iu)
    : null

  return (
    <div className={appearance === 'daily-cycle' ? 'flex min-w-0 items-center justify-between gap-1' : 'glass-card flex items-center justify-between gap-3 px-4 py-2.5'}>
      <button
        type="button"
        className={appearance === 'daily-cycle' ? 'nav-btn-back min-h-11 uppercase' : 'nav-btn-back'}
        onClick={() => {
          if (backHref) navigate(backHref)
          else if (onBack) onBack()
          else navigate(-1)
        }}
      >
        <ChevronLeft className="h-4 w-4" />
        {backLabel}
      </button>

      {stepMatch ? (
        <div
          aria-label={centerText}
          className="flex h-11 min-w-0 shrink-0 flex-col items-center justify-center whitespace-nowrap px-1 text-[var(--text-secondary)]"
        >
          <span className="text-[10px] font-medium leading-tight">КРОК</span>
          <span className="text-sm font-semibold tabular-nums leading-tight">
            {stepMatch[1]} з {stepMatch[2]}
          </span>
        </div>
      ) : (appearance !== 'daily-cycle' || centerText) && (
        <p className="text-center text-xs font-semibold uppercase tracking-[0.22em] text-white/50">
          {centerText ?? ''}
        </p>
      )}

      <button
        type="button"
        disabled={nextDisabled}
        className={appearance === 'daily-cycle' ? 'nav-btn-next min-h-11 !bg-none !bg-[var(--accent)] !text-[var(--on-accent)] uppercase' : 'nav-btn-next'}
        onClick={() => {
          if (nextHref) navigate(nextHref)
          else onNext?.()
        }}
      >
        {nextLabel}
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )
}

export default BottomNavBar
