import { useState } from 'react'
import { Button, GlassCard } from '@/ui'
import { cn } from '@/lib/utils'
import { useGetFeedbackSummaryQuery } from '../services/appFeedback.api'
import { FEEDBACK_CATEGORIES, FEEDBACK_SUMMARY_COPY as COPY } from '../content/feedback.content'

const BAR_WIDTH = ['w-0', 'w-[10%]', 'w-[20%]', 'w-[30%]', 'w-[40%]', 'w-[50%]', 'w-[60%]', 'w-[70%]', 'w-[80%]', 'w-[90%]', 'w-full'] as const
const barWidth = (count: number, max: number): string => BAR_WIDTH[max > 0 ? Math.round((count / max) * 10) : 0]
const CATEGORY_LABEL = Object.fromEntries(FEEDBACK_CATEGORIES.map(item => [item.code, item.label])) as Record<string, string>
const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.24em] text-[rgb(var(--accent-soft-rgb))]'

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

function BarRow({ label, count, max }: { label: string; count: number; max: number }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-32 shrink-0 text-[var(--text-secondary)]">{label}</span>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-secondary)]">
        <span className={cn('block h-full rounded-full bg-[rgb(var(--accent-soft-rgb))]', barWidth(count, max))} />
      </span>
      <span className="w-8 shrink-0 text-right text-[var(--text-primary)]">{count}</span>
    </div>
  )
}

export default function FeedbackSummaryPage() {
  const [days, setDays] = useState<number>(30)
  const { data, isLoading, isError, refetch } = useGetFeedbackSummaryQuery(days)

  const ratingCounts = [5, 4, 3, 2, 1].map(rating => ({ rating, count: data?.byRating[String(rating)] ?? 0 }))
  const ratingMax = Math.max(0, ...ratingCounts.map(item => item.count))
  const categoryCounts = FEEDBACK_CATEGORIES.map(item => ({ ...item, count: data?.byCategory[item.code] ?? 0 }))
  const categoryMax = Math.max(0, ...categoryCounts.map(item => item.count))

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div>
        <p className={EYEBROW}>Starway</p>
        <h1 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">{COPY.title}</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{COPY.subtitle}</p>
      </div>

      <div className="flex gap-2" role="group" aria-label={COPY.title}>
        {COPY.periods.map(period => (
          <Button key={period.days} size="sm" variant={days === period.days ? 'solid' : 'outline'} onClick={() => setDays(period.days)}>
            {period.label}
          </Button>
        ))}
      </div>

      {isError ? (
        <GlassCard className="space-y-3 p-4">
          <p className="text-sm text-[var(--text-primary)]">{COPY.error}</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Оновити</Button>
        </GlassCard>
      ) : isLoading || !data ? null : data.total === 0 ? (
        <GlassCard className="p-4 text-sm text-[var(--text-muted)]">{COPY.empty}</GlassCard>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <GlassCard className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{COPY.total}</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{data.total}</p>
            </GlassCard>
            <GlassCard className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{COPY.average}</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{data.average ?? COPY.noAverage}</p>
            </GlassCard>
          </div>

          <GlassCard className="space-y-2 p-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">{COPY.ratings}</h2>
            {ratingCounts.map(item => <BarRow key={item.rating} label={`${item.rating}/5`} count={item.count} max={ratingMax} />)}
          </GlassCard>

          <GlassCard className="space-y-2 p-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">{COPY.categories}</h2>
            {categoryCounts.map(item => <BarRow key={item.code} label={item.label} count={item.count} max={categoryMax} />)}
          </GlassCard>

          <GlassCard className="space-y-3 p-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">{COPY.recent}</h2>
            <ul className="space-y-3">
              {data.recent.map(item => (
                <li key={item.id} className="border-t border-[var(--border)] pt-3 first:border-t-0 first:pt-0">
                  <p className="text-xs text-[var(--text-muted)]">
                    <span className="font-semibold text-[var(--text-primary)]">{item.rating}/5</span> · {CATEGORY_LABEL[item.category] ?? item.category} · {item.author} · {formatDate(item.createdAt)}
                  </p>
                  {item.text ? <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{item.text}</p> : null}
                </li>
              ))}
            </ul>
          </GlassCard>
        </>
      )}
    </div>
  )
}
