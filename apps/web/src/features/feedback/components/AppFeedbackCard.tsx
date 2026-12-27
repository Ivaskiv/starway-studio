import { useId, useState } from 'react'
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

  const valid = isFeedbackDraftValid({ rating, category, text })
  const hint = rating ? (isTextRequired(rating) ? FEEDBACK_COPY.hintRequired : FEEDBACK_COPY.hintOptional) : null

  const handleSubmit = async () => {
    if (!valid || !category || isLoading) return
    const trimmed = text.trim()
    try {
      await submit({
        rating,
        category,
        text: trimmed || undefined,
        screen: 'profile',
        source: isTelegramMiniApp() ? 'MINI_APP' : 'WEB',
      }).unwrap()
      setOutcome(feedbackOutcomeFromStatus(null, rating))
      setOpen(false)
      setRating(0)
      setCategory(null)
      setText('')
    } catch (error) {
      setOutcome(feedbackOutcomeFromStatus(httpStatusOf(error), rating))
      if (httpStatusOf(error) === 409) setOpen(false)
    }
  }

  return (
    <GlassCard className="p-4">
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

      {outcome ? (
        <p role="status" className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-3 text-sm text-[var(--text-primary)]">
          {FEEDBACK_OUTCOME_TEXT[outcome]}
        </p>
      ) : null}

      {open ? (
        <div className="mt-4 space-y-4">
          <div>
            <h4 className="text-base font-semibold text-[var(--text-primary)]">{FEEDBACK_COPY.title}</h4>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{FEEDBACK_COPY.subtitle}</p>
          </div>

          <div>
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
                    'flex h-12 flex-1 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-muted)] transition-colors',
                    value <= rating && 'border-[rgba(var(--accent-rgb),0.45)] bg-[rgba(var(--accent-rgb),0.10)] text-[rgb(var(--accent-soft-rgb))]',
                  )}
                >
                  <Star className={cn('h-5 w-5', value <= rating && 'fill-current')} aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="mt-2 min-h-[1.25rem] text-center text-xs text-[var(--text-muted)]">
              {rating ? FEEDBACK_COPY.ratingLabels[rating - 1] : ''}
            </p>
          </div>

          <div role="group" aria-labelledby={`${groupId}-cat`}>
            <p id={`${groupId}-cat`} className="mb-2 text-sm font-semibold text-[var(--text-primary)]">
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
                    'min-h-[40px] rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] px-4 text-sm text-[var(--text-secondary)] transition-colors',
                    category === item.code && 'border-[rgba(var(--accent-rgb),0.45)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--text-primary)]',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Textarea
              label={FEEDBACK_COPY.textLabel}
              placeholder={FEEDBACK_COPY.textPlaceholder}
              value={text}
              maxLength={FEEDBACK_RULES.maxTextLength}
              onChange={event => setText(event.target.value)}
              size="sm"
            />
            {hint ? <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p> : null}
          </div>

          <p className="text-xs text-[var(--text-muted)]">{FEEDBACK_COPY.notice}</p>

          <Button fullWidth disabled={!valid} loading={isLoading} onClick={handleSubmit}>
            {FEEDBACK_COPY.send}
          </Button>
        </div>
      ) : null}
    </GlassCard>
  )
}
