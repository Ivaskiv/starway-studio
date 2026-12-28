import type { DailyEntryForAi, DayAnalysisResult } from './types.js'

type FallbackContext = Pick<DailyEntryForAi, 'morning' | 'evening'> & {
  tasks: Array<{ text: string; completed: boolean }>
  goalsProgress?: Array<{ title: string; progress: number; status: string }>
}

const MAX_TOMORROW_ITEMS = 3

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/**
 * Rule-based day report used when the generated analysis is unavailable (provider error, quota, guard skip).
 * It only reorders what the user wrote and the real task/goal statuses: no invented conclusions, no system wording.
 * Returns null when there is nothing meaningful to show, so the caller can retry later.
 */
export function buildFallbackDayAnalysis(context: FallbackContext): DayAnalysisResult | null {
  const mainInsight = clean(context.evening?.win) || clean(context.morning?.focus)
  if (!mainInsight) return null

  const unfinishedTasks = context.tasks.filter(task => !task.completed).map(task => clean(task.text))
  const openGoals = (context.goalsProgress ?? [])
    .filter(goal => goal.progress < 100 && goal.status !== 'COMPLETED' && goal.status !== 'DONE')
    .map(goal => clean(goal.title))
  const plannedGoals = Array.isArray(context.morning?.goals) ? context.morning.goals.map(clean) : []

  const tomorrow = [...new Set([...unfinishedTasks, ...openGoals, ...plannedGoals, clean(context.morning?.focus)])]
    .filter(Boolean)
    .slice(0, MAX_TOMORROW_ITEMS)
  if (tomorrow.length === 0) return null

  return { main_insight: mainInsight, tomorrow }
}
