import { startTour } from './guideStore'
import type { GuideState } from './services/guide.api'

/** Starts the tour from the beginning (Profile row, coach chat chip, developer button). */
export function requestGuideTour(): void {
  startTour()
}

/**
 * The tour moves between screens, so it may start by itself only on the plain calendar:
 * a person who came by a reminder, a booking link or to a certain session is never taken away from it.
 */
export function isQuietStartScreen(pathname: string, search: string): boolean {
  if (pathname !== '/miniapp/zoom-calendar') return false
  const params = new URLSearchParams(search)
  return [...params.keys()].every(key => key === 'zoomRole' || key.startsWith('tgWebApp'))
}

/** The tour opens by itself once: when progress loaded and nothing is stored yet (or it was only offered). */
export function shouldAutoOpenTour(loaded: boolean, state: GuideState | undefined): boolean {
  return loaded && (state === undefined || state === 'OFFERED')
}

export type TourAction = 'open' | 'next' | 'back' | 'skip' | 'finish'

export interface TourSave {
  state: GuideState
  step: number
}

/** What to store after an action; null when nothing should be written (finished tour stays finished). */
export function resolveTourSave(current: GuideState | undefined, action: TourAction, step: number): TourSave | null {
  if (current === 'DONE') return null
  if (action === 'skip') return { state: 'DISMISSED', step }
  if (action === 'finish') return { state: 'DONE', step }
  return { state: 'OPEN', step }
}
