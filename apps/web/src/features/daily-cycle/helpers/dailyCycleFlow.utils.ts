import type { DayAnalysis } from '@/features/daily-cycle/types/daily.types'

import type { DailyDraftState } from './dailyCycleFlow.types'

export function toDateKey(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getDraftKey(userId: string, session: 'morning' | 'evening', dateKey: string) {
  return `starway_daily_cycle_draft:${userId || 'guest'}:${session}:${dateKey}`
}

export function loadDraft(
  userId: string,
  session: 'morning' | 'evening',
  dateKey: string,
): DailyDraftState | null {
  try {
    const raw = window.localStorage.getItem(getDraftKey(userId, session, dateKey))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DailyDraftState>
    return {
      answers: parsed.answers && typeof parsed.answers === 'object'
        ? parsed.answers as Record<string, string>
        : {},
      step: typeof parsed.step === 'number' ? parsed.step : 0,
      questions: Array.isArray(parsed.questions)
        ? parsed.questions.filter(question =>
          question
          && typeof question === 'object'
          && typeof question.id === 'string'
          && typeof question.label === 'string'
          && typeof question.placeholder === 'string'
          && (question.type === 'text' || question.type === 'textarea'),
        )
        : undefined,
    }
  } catch {
    return null
  }
}

export function saveDraft(
  userId: string,
  session: 'morning' | 'evening',
  dateKey: string,
  draft: DailyDraftState,
) {
  try {
    window.localStorage.setItem(getDraftKey(userId, session, dateKey), JSON.stringify(draft))
  } catch {
    // ignore persistence errors
  }
}

export function clearDraft(userId: string, session: 'morning' | 'evening', dateKey: string) {
  try {
    window.localStorage.removeItem(getDraftKey(userId, session, dateKey))
  } catch {
    // ignore persistence errors
  }
}

export function getDateKey(daysOffset = 0) {
  const date = new Date()
  date.setDate(date.getDate() + daysOffset)
  return [
    String(date.getFullYear()),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

export function getSessionAnswersFromContent(content: unknown, session: 'morning' | 'evening') {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return null
  const sessionContent = (content as Record<string, unknown>)[session]
  if (!sessionContent || typeof sessionContent !== 'object' || Array.isArray(sessionContent)) return null
  return sessionContent as Record<string, string>
}

export function getSessionMeta(content: unknown, session: 'morning' | 'evening') {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return null
  const metaKey = session === 'morning' ? 'morningMeta' : 'eveningMeta'
  const meta = (content as Record<string, unknown>)[metaKey]
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  return meta as Record<string, unknown>
}

export function getSessionResumeIndex(content: unknown, session: 'morning' | 'evening') {
  const meta = getSessionMeta(content, session)
  if (!meta) return 0
  const rawIndex = typeof meta.lastQuestionIndex === 'number' ? meta.lastQuestionIndex : 0
  return Math.max(0, rawIndex)
}

export function getSessionCompletedAt(content: unknown, session: 'morning' | 'evening') {
  const meta = getSessionMeta(content, session)
  return typeof meta?.completedAt === 'string' ? meta.completedAt : null
}

export function formatCompactDateKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number)
  if (!year || !month || !day) return dayKey
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`
}

export function parseDateKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return null
  date.setHours(0, 0, 0, 0)
  return date
}

const ANALYSIS_FALLBACK_TEXT = 'AI-аналіз тимчасово недоступний. Відповіді збережено без втрати даних.'

function normalizeLevel(value: unknown): DayAnalysis['energy_level'] {
  return value === 'high' || value === 'medium' || value === 'low' ? value : 'medium'
}

function trimText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function trimList(value: unknown, maxItems: number) {
  if (!Array.isArray(value)) return []
  return value
    .map(item => trimText(item))
    .filter(Boolean)
    .slice(0, maxItems)
}

export function normalizeDailyAnalysis(
  rawAnalysis: unknown,
  _fallbackAnswers: Record<string, string> | null | undefined,
): DayAnalysis | null {
  let parsed: unknown = rawAnalysis
  if (typeof rawAnalysis === 'string') {
    const trimmed = rawAnalysis.trim()
    if (!trimmed || trimmed === ANALYSIS_FALLBACK_TEXT) return null
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      parsed = { main_insight: trimmed }
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  const activePattern = record.active_pattern && typeof record.active_pattern === 'object' && !Array.isArray(record.active_pattern)
    ? record.active_pattern as Record<string, unknown> : {}
  return {
    energy_level: normalizeLevel(record.energy_level),
    focus_level: normalizeLevel(record.focus_level),
    drain_level: normalizeLevel(record.drain_level),
    main_insight: trimText(record.main_insight),
    state_comparison: trimText(record.state_comparison),
    goals_actions: trimText(record.goals_actions),
    obstacle_analysis: trimText(record.obstacle_analysis),
    decision_chain: trimText(record.decision_chain),
    what_worked: trimList(record.what_worked, 3),
    active_pattern: { title: trimText(activePattern.title), description: trimText(activePattern.description) },
    energy_drain_summary: trimText(record.energy_drain_summary),
    drain_chips: trimList(record.drain_chips, 2),
    tomorrow: trimList(record.tomorrow, 3),
  }
}

function startOfDay(value: Date) {
  const next = new Date(value)
  next.setHours(0, 0, 0, 0)
  return next
}

function getDaysDiff(from: Date, to: Date) {
  const diff = startOfDay(to).getTime() - startOfDay(from).getTime()
  return Math.floor(diff / (24 * 60 * 60 * 1000))
}

export function getCycleDayForDate(input: {
  dateKey: string
  fallbackDay: number
  trialStartedAt?: string | null
  paidStartedAt?: string | null
  isPaidCycle: boolean
}) {
  const targetDate = parseDateKey(input.dateKey)
  if (!targetDate) return Math.max(1, input.fallbackDay || 1)

  const anchorRaw = input.isPaidCycle ? input.paidStartedAt : input.trialStartedAt
  if (!anchorRaw) return Math.max(1, input.fallbackDay || 1)

  const anchorDate = new Date(anchorRaw)
  if (Number.isNaN(anchorDate.getTime())) return Math.max(1, input.fallbackDay || 1)

  return Math.max(1, getDaysDiff(anchorDate, targetDate) + 1)
}
