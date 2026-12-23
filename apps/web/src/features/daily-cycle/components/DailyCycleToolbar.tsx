import { X } from 'lucide-react'
import { createPortal } from 'react-dom'

type DailyCycleToolbarProps = {
  embedded: boolean
  hideClose?: boolean
  portalTarget?: HTMLElement | null
  session: 'morning' | 'evening'
  onSessionChange: (session: 'morning' | 'evening') => void
  onOpenMicroTasks?: () => void
  onBackToDashboard: () => void
  onOpenTelegram: () => void
  onClose?: () => void
  isGeneratingTelegramResume: boolean
  isSendingSessionHandoff: boolean
  telegramBotActive: boolean
  isTelegramLinkLoading: boolean
}

export function DailyCycleToolbar({
  embedded,
  hideClose = false,
  portalTarget,
  session,
  onSessionChange,
  onOpenMicroTasks,
  onBackToDashboard,
  onOpenTelegram,
  onClose,
  isGeneratingTelegramResume,
  isSendingSessionHandoff,
  telegramBotActive,
  isTelegramLinkLoading,
}: DailyCycleToolbarProps) {
  const content = (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {!embedded ? (
        <button
          type="button"
          onClick={onBackToDashboard}
          className="hero-cta-secondary min-h-11 px-3 py-1.5 text-xs uppercase"
        >
          ← Кабінет
        </button>
      ) : (
        null
      )}

      <div className="flex min-w-0 flex-1 flex-wrap items-stretch justify-center gap-2">
        {(['morning', 'day', 'evening'] as const).map(value => (
          <button
            key={value}
            type="button"
            onClick={() => value === 'day' ? onOpenMicroTasks?.() : onSessionChange(value)}
            className={[
              'min-h-12 min-w-0 flex-1 rounded-xl px-2 py-2 text-sm font-semibold uppercase tracking-normal backdrop-blur-md transition-all',
              value !== 'day' && session === value
                ? 'border border-[rgba(var(--accent-soft-rgb),0.58)] bg-[linear-gradient(180deg,rgba(var(--accent-rgb),0.16),rgba(var(--accent-rgb),0.08))] text-[rgb(var(--accent-soft-rgb))] shadow-[0_0_18px_rgba(var(--accent-soft-rgb),0.14),inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'border border-[rgba(var(--accent-rgb),0.26)] bg-[linear-gradient(160deg,rgba(var(--accent-rgb),0.12),rgba(var(--accent-rgb),0.04))] text-[var(--text-secondary)] hover:border-[rgba(var(--accent-soft-rgb),0.34)] hover:bg-[rgba(var(--accent-rgb),0.12)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            {value === 'morning' ? 'Ранок' : value === 'day' ? 'День' : 'Вечір'}
          </button>
        ))}


        {!embedded ? (
          <button
            type="button"
            onClick={onOpenTelegram}
            disabled={isGeneratingTelegramResume || isSendingSessionHandoff}
            className={[
              'min-h-11 rounded-xl border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.04em] transition-all',
              'border-[rgba(var(--accent-soft-rgb),0.34)] bg-[rgba(var(--accent-rgb),0.08)] text-[rgb(var(--accent-soft-rgb))]',
              (isGeneratingTelegramResume || isSendingSessionHandoff)
                ? 'opacity-70'
                : 'hover:border-[rgba(var(--accent-soft-rgb),0.46)] hover:bg-[rgba(var(--accent-rgb),0.14)]',
            ].join(' ')}
          >
            {telegramBotActive
              ? (isGeneratingTelegramResume ? 'Відкриваємо Telegram...' : 'Відповідати в Telegram')
              : (isTelegramLinkLoading ? 'Відкриваємо Telegram...' : 'Підключити Telegram')}
          </button>
        ) : null}
      </div>

      {embedded && !hideClose ? (
        <button
          type="button"
          onClick={() => onClose?.()}
          aria-label="Закрити сесію"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.04)] text-[var(--text-secondary)] transition-colors hover:bg-[rgba(255,255,255,0.08)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  )
  return portalTarget ? createPortal(content, portalTarget) : content
}
