/**
 * Single source of the gamification rules approved by the customer (points, levels, rhythm milestones, texts).
 * Points are earned only for a completed action, once per event per day; nothing is ever deducted.
 */

export const POINTS = {
  morning: 5,
  evening: 5,
  day: 5,
  action: 5,
  microTask: 2,
  wheel: 50,
  mentorChat: 5,
  battleWin: 30,
  battleShared: 15,
} as const

export const DAILY_LIMITS = {
  action: 2,
  microTask: 2,
} as const

/** The wheel of balance is rewarded once per this many days. */
export const WHEEL_COOLDOWN_DAYS = 7

/** A full day (morning + evening + day completed) gives this many points. */
export const FULL_DAY_POINTS = POINTS.morning + POINTS.evening + POINTS.day

export interface LevelRule {
  level: number
  title: string
  stage: 'СТАН' | 'ЦІЛЬ' | 'ВИБІР' | 'РІШЕННЯ' | 'ДІЯ'
  xpThreshold: number
  /** What the level means: shown on the path screen. */
  meaning: string
  /** Text of the level-up message (Telegram) and popup. */
  reachedText: string
}

export const LEVEL_RULES: readonly LevelRule[] = [
  { level: 1, title: 'СТАН I', stage: 'СТАН', xpThreshold: 0, meaning: 'Починаю помічати свій стан', reachedText: 'Починаємо з головного: помічати свій стан.' },
  { level: 2, title: 'СТАН II', stage: 'СТАН', xpThreshold: 120, meaning: 'Стан стає передбачуваним у ранку й вечорі', reachedText: 'Стан стає передбачуваним у ранку й вечорі.' },
  { level: 3, title: 'ЦІЛЬ I', stage: 'ЦІЛЬ', xpThreshold: 300, meaning: 'Формулюю, чого хочу', reachedText: 'Етап СТАН пройдено. Тепер головне — сформулювати, чого ти хочеш.' },
  { level: 4, title: 'ЦІЛЬ II', stage: 'ЦІЛЬ', xpThreshold: 600, meaning: 'Ціль має план у WEB-карті', reachedText: 'Ціль має план у WEB-карті.' },
  { level: 5, title: 'ВИБІР I', stage: 'ВИБІР', xpThreshold: 1000, meaning: 'Порівнюю варіанти', reachedText: 'Етап ЦІЛЬ пройдено. Тепер головне — порівняти варіанти.' },
  { level: 6, title: 'ВИБІР II', stage: 'ВИБІР', xpThreshold: 1500, meaning: 'Обираю один і залишаюсь з ним', reachedText: 'Ти обираєш один варіант і залишаєшся з ним.' },
  { level: 7, title: 'РІШЕННЯ I', stage: 'РІШЕННЯ', xpThreshold: 2100, meaning: 'Фіксую рішення', reachedText: 'Етап ВИБІР пройдено. Тепер головне — зафіксувати рішення.' },
  { level: 8, title: 'РІШЕННЯ II', stage: 'РІШЕННЯ', xpThreshold: 2800, meaning: 'Рішення стають кроками', reachedText: 'Рішення стають кроками.' },
  { level: 9, title: 'ДІЯ I', stage: 'ДІЯ', xpThreshold: 3600, meaning: 'Дію щодня', reachedText: 'Етап РІШЕННЯ пройдено. Тепер головне — діяти щодня.' },
  { level: 10, title: 'ДІЯ II', stage: 'ДІЯ', xpThreshold: 4500, meaning: 'Дію системно', reachedText: 'Ти діяєш системно.' },
]

export interface RhythmMilestone {
  days: number
  points: number
  /** Text approved by the customer. */
  text: string
}

export const RHYTHM_MILESTONES: readonly RhythmMilestone[] = [
  { days: 7, points: 30, text: 'Тиждень у ритмі. Це вже система, а не випадок.' },
  { days: 14, points: 50, text: 'Два тижні. Ритм став звичкою.' },
  { days: 30, points: 100, text: 'Місяць у ритмі. Подивись, як змінилась твоя карта цілей.' },
  { days: 100, points: 300, text: 'Сто днів. Підсумок шляху готовий.' },
]

/** Events retired by the approved rules: they must never reach a client. */
export const RETIRED_NOTIFICATION_EVENTS = ['STREAK_RISK', 'STREAK_BROKEN', 'NEAR_LEVEL_UP'] as const

/** One switch that stops every gamification message without a code change. */
export const isGamificationNotificationsEnabled = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.GAMIFICATION_NOTIFICATIONS_ENABLED?.trim().toLowerCase() !== 'false'

/** Working rules for group practices and individual sessions (not yet confirmed by the coach). */
export const PRACTICE_RULES = {
  practicePoints: 20,
  /** 40 points a local day for practices. */
  practicesPerDay: 2,
  /** Individual session: only a badge in the history. */
  individualPoints: 0,
} as const

export const awardKeys = {
  practice: (day: string, sessionId: string) => `practice:${day}:${sessionId}`,
  practiceDayPrefix: (day: string) => `practice:${day}:`,
  practiceRevoke: (day: string, sessionId: string) => `practice-revoke:${day}:${sessionId}`,
  conclusion: (day: string, sessionId: string) => `conclusion:${day}:${sessionId}`,
  individual: (day: string, sessionId: string) => `individual:${day}:${sessionId}`,
  individualRevoke: (day: string, sessionId: string) => `individual-revoke:${day}:${sessionId}`,
  session: (day: string, session: 'morning' | 'evening') => `daily:${day}:${session}`,
  day: (day: string) => `daily:${day}:day`,
  action: (day: string, actionId: string) => `action:${day}:${actionId}`,
  microTask: (day: string, taskId: string) => `micro:${day}:${taskId}`,
  wheel: (day: string) => `wheel:${day}`,
  mentorChat: (day: string) => `mentor:${day}`,
  rhythm: (runStart: string, days: number) => `rhythm:${runStart}:${days}`,
} as const
