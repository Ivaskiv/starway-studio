import { LEVEL_RULES } from './gamification.rules.js'
import { LevelDefinition } from './types.js'

export const LEVELS: LevelDefinition[] = LEVEL_RULES.map(({ level, title, xpThreshold, meaning }) => ({
  level,
  title,
  xpThreshold,
  unlocks: [meaning],
}))

const MAX_LEVEL = LEVELS[LEVELS.length - 1].level

export function resolveLevel(xp: number): LevelDefinition {
  const normalized = Math.max(0, xp)
  let current = LEVELS[0]
  for (const def of LEVELS) {
    if (normalized >= def.xpThreshold) {
      current = def
    } else {
      break
    }
  }
  return current
}

export function getXpToNextLevel(xp: number): number {
  const current = resolveLevel(xp)
  if (current.level === MAX_LEVEL) return 0
  const next = LEVELS.find((l) => l.level === current.level + 1)
  return next ? Math.max(0, next.xpThreshold - xp) : 0
}

export function getLevelMultiplier(level: number): number {
  return 1 + Math.min(level - 1, MAX_LEVEL - 1) * 0.03
}
