import { useId, useState } from 'react'
import { Check, Star, X } from 'lucide-react'
import { Textarea } from '@/ui'
import { cn } from '@/lib/utils'
import { BaseModal } from '@/features/modals/BaseModal'
import { isTelegramMiniApp } from '@/features/social/utils/telegramWebApp'
import { useSubmitAppFeedbackMutation } from '../services/appFeedback.api'
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_COPY,
  FEEDBACK_OUTCOME_TEXT,
  FEEDBACK_RULES,
  feedbackOutcomeFromStatus,
  isFeedbackDraftValid,
  isTextRequired,
  resolveFeedbackCategory,
  type FeedbackCategoryCode,
  type FeedbackOutcome,
} from '../content/feedback.content'

const RATINGS = [1, 2, 3, 4, 5] as const
const SECTION = 'rounded-2xl border border-[var(--border)] bg-[rgba(255,255,255,0.03)] p-3'
const LABEL = 'mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]'
const SUBMIT_BUTTON =
  'flex h-12 w-full items-center justify-center rounded-2xl border border-[rgba(255,255,255,0.28)] bg-[rgb(var(--accent-soft-rgb))] text-base font-semibold text-white shadow-[0_10px_24px_rgba(var(--accent-rgb),0.35)] transition-opacity disabled:cursor-not-allowed disabled:opacity-45'

function httpStatusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : 0
}

interface AppFeedbackModalProps {
  isOpen: boolean
  onClose: () => void
  /** Screen the feedback was opened from, stored with the feedback. */
  screen: string
}

function AppFeedbackForm({ onClose, screen }: Omit<AppFeedbackModalProps, 'isOpen'>) {
  const [rating, setRating] = useState(0)
  const [chosenCategory, setCategory] = useState<FeedbackCategoryCode | null>(null)
  const [text, setText] = useState('')
  const [outcome, setOutcome] = useState<FeedbackOutcome | null>(null)
  const [submit, { isLoading }] = useSubmitAppFeedbackMutation()
  const groupId = useId()

  const category = resolveFeedbackCategory(rating, chosenCategory)
  const isOptional = rating > FEEDBACK_RULES.textRequiredUpToRating
  const textLabel = isOptional ? FEEDBACK_COPY.textLabelOptional : FEEDBACK_COPY.textLabel
  const valid = isFeedbackDraftValid({ rating, category, text })
  const hint = rating ? (isTextRequired(rating) ? FEEDBACK_COPY.hintRequired : FEEDBACK_COPY.hintOptional) : null
  const finished = outcome !== null && outcome !== 'error'

  const handleSubmit = async () => {
    if (!valid || !category || isLoading) return
    setOutcome(null)
    try {
      await submit({
        rating,
        category,
        text: text.trim() || undefined,
        screen,
        source: isTelegramMiniApp() ? 'MINI_APP' : 'WEB',
      }).unwrap()
      setOutcome(feedbackOutcomeFromStatus(null, rating))
    } catch (error) {
      setOutcome(feedbackOutcomeFromStatus(httpStatusOf(error), rating))
    }
  }

  const header = (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">{FEEDBACK_COPY.title}</h2>
        {finished ? null : <p className="mt-1 text-sm text-[var(--text-secondary)]">{FEEDBACK_COPY.subtitle}</p>}
      </div>
      <button type="button" onClick={onClose} aria-label={FEEDBACK_COPY.close} className="btn-icon h-9 w-9 shrink-0 rounded-full">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )

  if (finished && outcome) {
    return (
      <div className="space-y-5" role="dialog" aria-modal="true" aria-label={FEEDBACK_COPY.title}>
        {header}
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[rgba(var(--accent-rgb),0.18)] text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true">
            <Check className="h-6 w-6 text-[rgb(var(--accent-soft-rgb))]" />
          </span>
          <p role="status" className="text-base text-[var(--text-primary)]">{FEEDBACK_OUTCOME_TEXT[outcome]}</p>
        </div>
        <button type="button" onClick={onClose} className={SUBMIT_BUTTON}>{FEEDBACK_COPY.close}</button>
      </div>
    )
  }

  return (
    <div className="space-y-3" role="dialog" aria-modal="true" aria-label={FEEDBACK_COPY.title}>
      {header}

      <div className={SECTION}>
        <div role="radiogroup" aria-label={FEEDBACK_COPY.subtitle} className="flex gap-2">
          {RATINGS.map(value => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={FEEDBACK_COPY.ratingLabels[value - 1]}
              onClick={() => setRating(value)}
              className={cn(
                'flex h-12 flex-1 items-center justify-center rounded-xl border transition-colors',
                value <= rating
                  ? 'border-amber-400/60 bg-amber-400/15 text-amber-400'
                  : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-muted)]',
              )}
            >
              <Star className={cn('h-6 w-6', value <= rating ? 'fill-current text-amber-400' : 'text-[var(--text-muted)]')} aria-hidden="true" />
            </button>
          ))}
        </div>
        <p className="mt-2 min-h-[1.25rem] text-center text-xs text-[var(--text-secondary)]">
          {rating ? FEEDBACK_COPY.ratingLabels[rating - 1] : ''}
        </p>
      </div>

      <div role="group" aria-labelledby={`${groupId}-cat`} className={SECTION}>
        <p id={`${groupId}-cat`} className={LABEL}>{FEEDBACK_COPY.categoryQuestion}</p>
        <div className="flex flex-wrap gap-2">
          {FEEDBACK_CATEGORIES.map(item => (
            <button
              key={item.code}
              type="button"
              aria-pressed={category === item.code}
              onClick={() => setCategory(item.code)}
              className={cn(
                'min-h-[40px] rounded-full border px-4 text-sm transition-colors',
                category === item.code
                  ? 'border-[rgba(255,255,255,0.28)] bg-[rgb(var(--accent-soft-rgb))] font-semibold text-white'
                  : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className={SECTION}>
        <p className={LABEL}>{textLabel}</p>
        <Textarea
          aria-label={textLabel}
          placeholder={isOptional ? FEEDBACK_COPY.textPlaceholderOptional : FEEDBACK_COPY.textPlaceholder}
          value={text}
          maxLength={FEEDBACK_RULES.maxTextLength}
          onChange={event => setText(event.target.value)}
          size="sm"
        />
        {hint ? <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p> : null}
      </div>

      <p className="text-xs text-[var(--text-muted)]">{FEEDBACK_COPY.notice}</p>

      <button type="button" disabled={!valid || isLoading} aria-busy={isLoading} onClick={handleSubmit} className={SUBMIT_BUTTON}>
        {FEEDBACK_COPY.send}
      </button>
      {outcome === 'error' ? (
        <p role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-3 text-sm text-[var(--text-primary)]">
          {FEEDBACK_OUTCOME_TEXT.error}
        </p>
      ) : null}
    </div>
  )
}

/** Always centered both ways. The form is mounted only while open, so it always starts empty. */
export default function AppFeedbackModal({ isOpen, onClose, screen }: AppFeedbackModalProps) {
  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      fitVisualViewport
      containerClassName="z-[1000] items-center justify-center p-4"
      panelClassName="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
    >
      <AppFeedbackForm onClose={onClose} screen={screen} />
    </BaseModal>
  )
}
