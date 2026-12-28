import { Bell } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  COACH_INBOX_COPY,
  COACH_INBOX_PERIOD_DAYS,
  feedbackCategoryLabel,
  feedbackRatingText,
  feedbackScreenLabel,
  feedbackStatusView,
  formatFeedbackWhen,
  nextCoachStatusAction,
  ratingTone,
  type FeedbackStatusTone,
  type RatingTone,
} from '../content/feedback.content'
import {
  useGetFeedbackSummaryQuery,
  useSetFeedbackStatusMutation,
  type FeedbackSummary,
} from '../services/appFeedback.api'

type FeedbackRow = FeedbackSummary['recent'][number]

const RATING_CLASS: Record<RatingTone, string> = {
  good: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  warn: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  bad: 'border-red-400/40 bg-red-500/15 text-red-200',
}

const STATUS_CLASS: Record<FeedbackStatusTone, string> = {
  new: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  progress: 'border-emerald-400/60 bg-transparent text-emerald-200',
  done: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
}

const CHIP = 'rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none'

function StatTile({ label, value, attention }: { label: string; value: number; attention?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.045] px-3 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-white/55">{label}</p>
      <p className={cn('mt-2 text-3xl font-semibold leading-none', attention && value > 0 ? 'text-amber-300' : 'text-white')}>
        {value}
      </p>
    </div>
  )
}

function FeedbackCard({ row, pending, onAdvance }: { row: FeedbackRow; pending: boolean; onAdvance: (row: FeedbackRow) => void }) {
  const status = feedbackStatusView(row.status)
  const action = nextCoachStatusAction(row.status)
  const initial = row.author.replace(/^@/, '').trim().charAt(0).toUpperCase() || '?'
  return (
    <li className="rounded-2xl border border-white/10 bg-white/[0.04] p-3" data-feedback-id={row.id}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-sm font-semibold text-sky-100" aria-hidden="true">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{row.author}</p>
          <p className="text-xs text-white/50">
            {feedbackScreenLabel(row.screen)} · {formatFeedbackWhen(row.createdAt)}
          </p>
        </div>
      </div>
      <p className={cn('mt-3 break-words text-sm leading-5', row.text ? 'text-white/85' : 'text-white/40')}>
        {row.text ?? COACH_INBOX_COPY.noText}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={cn(CHIP, RATING_CLASS[ratingTone(row.rating)])}>{feedbackRatingText(row.rating)}</span>
        <span className={cn(CHIP, 'border-white/15 bg-white/[0.05] text-white/70')}>{feedbackCategoryLabel(row.category)}</span>
        <span className={cn(CHIP, STATUS_CLASS[status.tone])}>{status.label}</span>
        {action ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => onAdvance(row)}
            className="ml-auto rounded-full border border-sky-300/40 bg-sky-500/20 px-3 py-1.5 text-[11px] font-semibold text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
          >
            {action.label}
          </button>
        ) : null}
      </div>
    </li>
  )
}

/** Coach Mini App screen: client feedback with a status workflow. Single owner of the coach notifications UI. */
export function CoachFeedbackInbox() {
  const { data, isLoading, isError, refetch } = useGetFeedbackSummaryQuery(COACH_INBOX_PERIOD_DAYS)
  const [setStatus, { isLoading: isSaving, isError: statusFailed, originalArgs }] = useSetFeedbackStatusMutation()

  const advance = (row: FeedbackRow) => {
    const action = nextCoachStatusAction(row.status)
    if (action) void setStatus({ id: row.id, status: action.status })
  }

  return (
    <section id="notifications" className="flex flex-col gap-3 scroll-mt-4" aria-labelledby="coach-inbox-title">
      <header className="flex items-center gap-3 rounded-2xl border border-sky-400/15 bg-slate-950/55 p-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/15">
          <Bell className="h-5 w-5 text-sky-200" aria-hidden="true" />
        </span>
        <div>
          <h1 id="coach-inbox-title" className="text-xl font-semibold leading-tight text-white">{COACH_INBOX_COPY.title}</h1>
          <p className="text-xs text-sky-100/65">{COACH_INBOX_COPY.subtitle} · {COACH_INBOX_COPY.period}</p>
        </div>
      </header>

      {isLoading ? <p className="px-1 text-sm text-white/55">{COACH_INBOX_COPY.loading}</p> : null}

      {isError ? (
        <div className="rounded-2xl border border-red-400/25 bg-red-500/10 p-3 text-sm text-red-200">
          <p>{COACH_INBOX_COPY.error}</p>
          <button type="button" onClick={() => void refetch()} className="mt-2 rounded-full border border-red-300/40 px-3 py-1.5 text-xs font-semibold">
            {COACH_INBOX_COPY.retry}
          </button>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <StatTile label={COACH_INBOX_COPY.needsAttention} value={data.needsAttention} attention />
            <StatTile label={COACH_INBOX_COPY.totalFeedback} value={data.total} />
          </div>
          {statusFailed ? <p className="px-1 text-xs text-red-200" role="alert">{COACH_INBOX_COPY.statusError}</p> : null}
          {data.recent.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 px-3 py-4 text-sm text-white/45">{COACH_INBOX_COPY.empty}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.recent.map((row) => (
                <FeedbackCard key={row.id} row={row} pending={isSaving && originalArgs?.id === row.id} onAdvance={advance} />
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  )
}

export default CoachFeedbackInbox
