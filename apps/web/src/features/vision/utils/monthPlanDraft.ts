import { displayWebMapText } from '@/features/vision/utils/webMap.utils'
import type { MonthPlan, WebMapGoal } from '@/features/web-map/services/web-map.api'
import { isWheelSphereId } from '@/features/wheel/types/wheel.types'
import { ACTION_MAP } from '@/features/wheel/utils/wheel.utils'

const MAX_ACTIONS = 3
const MAX_FOCUS = 240
const clean = (items: string[] | undefined) => (items ?? []).map(item => item.trim()).filter(Boolean)

/**
 * An editable month plan built only from what is already saved in the map:
 * unfinished steps of last month first, then the goal's own steps, then the sphere's basic steps.
 * Nothing leaves the app, so no consent is needed.
 */
export function buildMonthPlanDraft(
  goal: WebMapGoal,
  months: MonthPlan[],
  period: { month: number; year: number },
): { focus: string; actions: string[] } {
  const previousDate = new Date(period.year, period.month - 2, 1)
  const previous = months.find(item =>
    item.month === previousDate.getMonth() + 1 && item.year === previousDate.getFullYear() && item.goalIds.includes(goal.id))
  const done = new Set(months.filter(item => item.goalIds.includes(goal.id))
    .flatMap(item => [...clean(item.doneActions), ...clean(item.completedActions)]))

  const candidates = [
    ...clean(previous?.missedActions),
    ...clean(goal.actions),
    ...(isWheelSphereId(goal.sphere) ? ACTION_MAP[goal.sphere] : []),
  ].filter(action => !done.has(action)).map(action => displayWebMapText(action, goal.sphere))

  return {
    focus: displayWebMapText(goal.title.trim(), goal.sphere).slice(0, MAX_FOCUS),
    actions: [...new Set(candidates)].slice(0, MAX_ACTIONS),
  }
}
