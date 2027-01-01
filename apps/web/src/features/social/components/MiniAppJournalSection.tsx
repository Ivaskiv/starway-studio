import { useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useGetDailyEntryByDateQuery } from '@/features/daily-cycle/services/daily.api'
import { EVENING_QUESTIONS, STATIC_MORNING_QUESTIONS_LIST } from '@/features/daily-cycle/helpers/dailyCycleFlow.constants'
import { getSessionAnswersFromContent, getSessionCompletedAt } from '@/features/daily-cycle/helpers/dailyCycleFlow.utils'
import { useGetJournalRangeQuery } from '@/features/journal/journal.api'
import { addDays, parseDateKey, toDateKey } from '@/features/journal/utils'
import { useGetMicroTaskResponsesQuery } from '@/features/microTask/services/microTask.api'

function Answers({ content, session }: { content: unknown; session: 'morning' | 'evening' }) {
  const answers = getSessionAnswersFromContent(content, session)
  const questions = session === 'morning' ? STATIC_MORNING_QUESTIONS_LIST : EVENING_QUESTIONS
  const items = Object.entries(answers ?? {}).filter(([, value]) => typeof value === 'string' && value.trim())
  if (!items.length) return <p>Відповідей поки немає.</p>
  return <div className="space-y-3">{items.map(([id, value]) => <div key={id}>
    <p className="text-xs text-[var(--text-muted)]">{questions.find(question => question.id === id)?.label ?? (id === 'webMapAlignmentAnswer' ? 'Зв’язок із головною ціллю' : 'Відповідь')}</p>
    <p className="mt-1 whitespace-pre-wrap break-words">{value}</p>
  </div>)}</div>
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const contentId = useId()
  return <section className="dashboard-liquid-card--soft rounded-2xl px-4 py-3">
    <button type="button" aria-expanded={open} aria-controls={contentId} onClick={() => setOpen(value => !value)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-semibold text-[var(--text-primary)]">
      {title}<span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    <div id={contentId} hidden={!open} className="mt-3 text-sm leading-6 text-[var(--text-secondary)]">{children}</div>
  </section>
}

const SESSION_TITLE = { morning: 'РАНКОВІ ВІДПОВІДІ', evening: 'ВЕЧІРНІ ВІДПОВІДІ' } as const

/** Answers of one session. While the day can still be answered, an empty session is one tap away from its question. */
function SessionBlock({ content, session, date }: { content: unknown; session: 'morning' | 'evening'; date: string }) {
  const answered = Object.values(getSessionAnswersFromContent(content, session) ?? {}).some(value => typeof value === 'string' && value.trim())
  const now = new Date()
  const canAnswer = (date === toDateKey(now) || date === toDateKey(addDays(now, -1)))
    && !getSessionCompletedAt(content, session)
  const to = `/miniapp/daily-cycle?session=${session}&date=${date}`
  if (canAnswer && !answered) {
    return <Link to={to} className="dashboard-liquid-card--soft flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">
      {SESSION_TITLE[session]}<span className="text-[rgb(var(--accent-soft-rgb))]">ВІДПОВІСТИ</span>
    </Link>
  }
  return <Block title={SESSION_TITLE[session]}>
    <Answers content={content} session={session} />
    {canAnswer && <Link to={to} className="mt-3 flex min-h-11 items-center font-semibold text-[rgb(var(--accent-soft-rgb))]">ПРОДОВЖИТИ</Link>}
  </Block>
}

export default function MiniAppJournalSection({ showHeader = true }: { showHeader?: boolean }) {
  const [searchParams] = useSearchParams()
  const requestedDate = searchParams.get('date')
  const [date, setDate] = useState(() => requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && toDateKey(parseDateKey(requestedDate)) === requestedDate ? requestedDate : toDateKey(new Date()))
  const start = new Date(`${date}T00:00:00`)
  const end = new Date(`${date}T23:59:59.999`)
  const { currentData: entry, isFetching: entryLoading, isError: entryError } = useGetDailyEntryByDateQuery(date)
  const { currentData: journal, isFetching: journalLoading, isError: journalError } = useGetJournalRangeQuery({ start: start.toISOString(), end: end.toISOString() })
  const { data: responses, isLoading: responsesLoading, isError: responsesError } = useGetMicroTaskResponsesQuery()
  const day = journal?.days.find(item => item.dateKey === date)
  const rawAnalysis = entry?.aiAnalysis ?? entry?.content?.analysis
  let summary: unknown = rawAnalysis
  if (typeof summary === 'string') {
    try { summary = JSON.parse(summary) } catch { /* Plain-text summaries are supported. */ }
  }
  const summaryRecord = summary && typeof summary === 'object' && !Array.isArray(summary) ? summary as Record<string, unknown> : null
  const summaryText = typeof summary === 'string' ? summary : typeof summaryRecord?.main_insight === 'string' ? summaryRecord.main_insight : ''
  const worked = Array.isArray(summaryRecord?.what_worked) ? summaryRecord.what_worked.filter((item): item is string => typeof item === 'string') : []
  const tomorrow = Array.isArray(summaryRecord?.tomorrow) ? summaryRecord.tomorrow.filter((item): item is string => typeof item === 'string') : []
  const energySummary = typeof summaryRecord?.energy_drain_summary === 'string' ? summaryRecord.energy_drain_summary : ''

  return <div className="space-y-3">
    {showHeader && <h1 className="text-lg font-semibold text-[var(--text-primary)]">МІЙ ЩОДЕННИК</h1>}
    <div className="dashboard-liquid-card--soft flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-3 text-sm text-[var(--text-primary)]">
      <button type="button" aria-label="Попередній день" onClick={() => setDate(current => toDateKey(addDays(parseDateKey(current), -1)))} className="min-h-11 min-w-11 rounded-xl border border-white/10 text-lg">‹</button>
      <input aria-label="Дата щоденника" type="date" value={date} onChange={event => { if (event.target.value) setDate(event.target.value) }} onClick={event => {
        if (typeof event.currentTarget.showPicker === 'function') {
          try { event.currentTarget.showPicker(); event.preventDefault() } catch { /* Let the native input handle selection. */ }
        }
      }} className="min-h-11 min-w-0 max-w-full rounded-xl border border-white/10 bg-transparent px-2 text-[var(--text-primary)]" />
      <button type="button" aria-label="Наступний день" onClick={() => setDate(current => toDateKey(addDays(parseDateKey(current), 1)))} className="min-h-11 min-w-11 rounded-xl border border-white/10 text-lg">›</button>
      <button type="button" onClick={() => setDate(toDateKey(new Date()))} className="min-h-11 rounded-xl border border-white/10 px-3 text-xs font-semibold">СЬОГОДНІ</button>
    </div>
    {(entryLoading || journalLoading || responsesLoading) && <p className="text-sm text-[var(--text-muted)]">Завантаження…</p>}
    {(entryError || journalError || responsesError) && <p role="alert" className="text-sm text-rose-200">Не вдалося завантажити всі дані щоденника. Спробуйте оновити сторінку.</p>}
    {entryError || entryLoading
      ? <Block title={SESSION_TITLE.morning}><p>{entryError ? 'Дані недоступні.' : 'Завантаження…'}</p></Block>
      : <SessionBlock content={entry?.content} session="morning" date={date} />}
    <Block title="МІКРОЗАВДАННЯ">{journalError ? <p>Дані недоступні.</p> : journalLoading ? <p>Завантаження…</p> : day?.microTasks.items.length ? <div className="space-y-3">{day.microTasks.items.map(task => {
      const taskId = task.id.split(':')[1]
      const result = responses?.find(response => response.microTaskId === taskId)
      return <div key={task.id} className="break-words"><p className="font-medium">{task.title}</p>{result?.reflection && <p className="mt-1 whitespace-pre-wrap">Мій результат: {result.reflection}</p>}</div>
    })}</div> : <p>На цей день мікрозавдань немає.</p>}</Block>
    {entryError || entryLoading
      ? <Block title={SESSION_TITLE.evening}><p>{entryError ? 'Дані недоступні.' : 'Завантаження…'}</p></Block>
      : <SessionBlock content={entry?.content} session="evening" date={date} />}
    <Block title="ПІДСУМОК ДНЯ">{entryError ? <p>Дані недоступні.</p> : entryLoading ? <p>Завантаження…</p> : summaryText || worked.length || energySummary || tomorrow.length ? <div className="space-y-2 whitespace-pre-wrap break-words">{summaryText && <p>{summaryText}</p>}{worked.length > 0 && <p>Що вдалося: {worked.join('; ')}</p>}{energySummary && <p>{energySummary}</p>}{tomorrow.length > 0 && <p>На завтра: {tomorrow.join('; ')}</p>}</div> : <p>Підсумок з’явиться після вечірніх відповідей.</p>}</Block>
  </div>
}
