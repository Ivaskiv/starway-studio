import { useId, useRef, useState } from 'react'
import { MessageSquare, Star } from 'lucide-react'
import { Button, GlassCard, Textarea } from '@/ui'
import { cn } from '@/lib/utils'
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
  type FeedbackCategoryCode,
  type FeedbackOutcome,
} from '../content/feedback.content'

const RATINGS = [1, 2, 3, 4, 5] as const
const SECTION = 'rounded-2xl border border-[var(--border)] bg-[rgba(255,255,255,0.03)] p-3'
const LABEL = 'mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]'

function httpStatusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : 0
}

export default function AppFeedbackCard() {
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [category, setCategory] = useState<FeedbackCategoryCode | null>(null)
  const [text, setText] = useState('')
  const [outcome, setOutcome] = useState<FeedbackOutcome | null>(null)
  const [submit, { isLoading }] = useSubmitAppFeedbackMutation()
  const groupId = useId()
  const cardRef = useRef<HTMLDivElement>(null)
  const showOutcome = (value: FeedbackOutcome) => {
    setOutcome(value)
    if (value === 'success' || value === 'successLow' || value === 'dailyLimit') {
      requestAnimationFrame(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  const valid = isFeedbackDraftValid({ rating, category, text })
  const hint = rating ? (isTextRequired(rating) ? FEEDBACK_COPY.hintRequired : FEEDBACK_COPY.hintOptional) : null

  const handleSubmit = async () => {
    if (!valid || !category || isLoading) return
    const trimmed = text.trim()
    setOutcome(null)
    try {
      await submit({
        rating,
        category,
        text: trimmed || undefined,
        screen: 'profile',
        source: isTelegramMiniApp() ? 'MINI_APP' : 'WEB',
      }).unwrap()
      showOutcome(feedbackOutcomeFromStatus(null, rating))
      setOpen(false)
      setRating(0)
      setCategory(null)
      setText('')
    } catch (error) {
      showOutcome(feedbackOutcomeFromStatus(httpStatusOf(error), rating))
      if (httpStatusOf(error) === 409) setOpen(false)
    }
  }

  return (
    <GlassCard className="p-4" ref={cardRef}>
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 text-left"
      >
        <span className="btn-icon h-10 w-10 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true">
          <MessageSquare className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[var(--text-primary)]">{FEEDBACK_COPY.entryButton}</span>
          <span className="mt-0.5 block text-xs text-[var(--text-muted)]">{FEEDBACK_COPY.entrySub}</span>
        </span>
      </button>

      {outcome && !open ? (
        <p role="status" className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-3 text-sm text-[var(--text-primary)]">
          {FEEDBACK_OUTCOME_TEXT[outcome]}
        </p>
      ) : null}

      {open ? (
        <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
          <div>
            <h4 className="text-base font-semibold text-[var(--text-primary)]">{FEEDBACK_COPY.title}</h4>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{FEEDBACK_COPY.subtitle}</p>
          </div>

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
                  <Star className={cn('h-6 w-6', value <= rating && 'fill-current')} aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="mt-2 min-h-[1.25rem] text-center text-xs text-[var(--text-secondary)]">
              {rating ? FEEDBACK_COPY.ratingLabels[rating - 1] : ''}
            </p>
          </div>

          <div role="group" aria-labelledby={`${groupId}-cat`} className={SECTION}>
            <p id={`${groupId}-cat`} className={LABEL}>
              {FEEDBACK_COPY.categoryQuestion}
            </p>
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
                      ? 'border-transparent bg-[rgb(var(--accent-rgb))] font-semibold text-white'
                      : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className={SECTION}>
            <p className={LABEL}>{FEEDBACK_COPY.textLabel}</p>
            <Textarea
              aria-label={FEEDBACK_COPY.textLabel}
              placeholder={FEEDBACK_COPY.textPlaceholder}
              value={text}
              maxLength={FEEDBACK_RULES.maxTextLength}
              onChange={event => setText(event.target.value)}
              size="sm"
            />
            {hint ? <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p> : null}
          </div>

          <p className="text-xs text-[var(--text-muted)]">{FEEDBACK_COPY.notice}</p>

          <Button
            fullWidth
            disabled={!valid}
            loading={isLoading}
            onClick={handleSubmit}
            className="bg-[linear-gradient(180deg,rgb(var(--accent-soft-rgb)),rgb(var(--accent-rgb)))]"
          >
            {FEEDBACK_COPY.send}
          </Button>
          {outcome ? (
            <p role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-3 text-sm text-[var(--text-primary)]">
              {FEEDBACK_OUTCOME_TEXT[outcome]}
            </p>
          ) : null}
        </div>
      ) : null}
    </GlassCard>
  )
}
