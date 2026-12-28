export interface GamificationProfile {
  userId: string
  bitMind: number
  mindXP: number
  neuroGems: number
  level: number
  xpToNextLevel: number
  levelTitle: string
  unlocks: string[]
  currentStreakDays?: number
}

export interface StreakSummary {
  currentStreak: number
  longestStreak: number
  totalDays: number
  stabilityDays: number
  drainDays: number
}

export interface GamificationSummary {
  streak: {
    current: number
    longest: number
    lastActivityAt: string | null
  }
  xp: {
    total: number
    level: number
    currentLevelXp: number
    nextLevelXp: number
  }
  rewards: {
    bitMind: number
    neuroGems: number
  }
  flags: {
    streakAtRisk: boolean
    levelUpAvailable: boolean
  }
}

export type GamificationEventType =
  | 'DAILY_COMPLETED'
  | 'AI_MESSAGE_SENT'
  | 'TASK_COMPLETED'

export type PathHistoryKind = 'morning' | 'evening' | 'day' | 'action' | 'microTask' | 'wheel' | 'mentorChat' | 'rhythm' | 'battle' | 'practice' | 'individual' | 'conclusion' | 'correction' | 'other'

export type PathBadgeKey = 'morning' | 'evening' | 'fullDay' | 'wheel' | 'coach'

export interface PathView {
  levels: Array<{ level: number; title: string; stage: string; meaning: string; startsAt: number; reached: boolean }>
  badges: Record<PathBadgeKey, boolean>
  points: number
  level: { level: number; title: string; stage: string; meaning: string; startsAt: number }
  next: { title: string; stage: string; pointsLeft: number; approxFullDays: number; startsAt: number } | null
  rhythm: { current: number; record: number; activeToday: boolean; week: Array<{ day: string; active: boolean }> }
  milestones: Array<{ days: number; points: number; text: string; reached: boolean }>
  history: Array<{ kind: PathHistoryKind; points: number; at: string; days?: number }>
  stages: Array<{ stage: string; reached: boolean; current: boolean }>
}
