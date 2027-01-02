import type { GeneratedTask } from './helpers.js'

/**
 * Backup daily actions, used when the personal suggestion cannot be prepared in time.
 * Draft wording from the coach's voice: TODO(coach) to confirm.
 */
const FALLBACK_TEXT = {
  goalTitle: (goal: string) => `Один крок до цілі: ${goal}`,
  goalInsight: 'Маленький конкретний крок щодня тримає ритм і наближає до цілі.',
  goalSteps: ['Запиши, який один крок до цілі ти зробиш сьогодні.', 'Зроби його й познач виконання тут.'],
  pauseTitle: 'Три хвилини тиші для себе',
  pauseInsight: 'Коротка пауза допомагає почути, що зараз важливо саме тобі.',
  pauseSteps: ['Сядь зручно й зроби п’ять повільних вдихів.', 'Запиши одним реченням, що ти відчуваєш зараз.'],
} as const

const MAX_GOAL_LENGTH = 60

function shortenGoal(goal: string): string {
  const text = goal.replace(/\s+/g, ' ').trim()
  // A dash or dots typed just to go on is not a goal.
  if (!/\p{L}/u.test(text)) return ''
  return text.length <= MAX_GOAL_LENGTH ? text : `${text.slice(0, MAX_GOAL_LENGTH - 1).trimEnd()}…`
}

export function buildFallbackTasks(input: { userGoal: string }): GeneratedTask[] {
  const goal = shortenGoal(input.userGoal)
  const tasks: GeneratedTask[] = []
  if (goal) {
    tasks.push({
      title: FALLBACK_TEXT.goalTitle(goal),
      insight: FALLBACK_TEXT.goalInsight,
      steps: [...FALLBACK_TEXT.goalSteps],
      sphere: 'daily',
      daysToComplete: 1,
      durationDays: 1,
      xpReward: 20,
      priority: 'medium',
    })
  }
  tasks.push({
    title: FALLBACK_TEXT.pauseTitle,
    insight: FALLBACK_TEXT.pauseInsight,
    steps: [...FALLBACK_TEXT.pauseSteps],
    sphere: 'daily',
    daysToComplete: 1,
    durationDays: 1,
    xpReward: 20,
    priority: 'medium',
  })
  return tasks
}
