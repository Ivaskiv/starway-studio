import type { GuideState } from './services/guide.api'

/** State to store when the hint opens or closes; null when nothing changes (no repeated writes). */
export function resolveGuideHintSave(current: GuideState | undefined, open: boolean): GuideState | null {
  if (current === 'DONE') return null
  const next: GuideState = open ? 'OPEN' : 'DISMISSED'
  return current === next ? null : next
}
