import type { GuideState } from './services/guide.api'

export const GUIDE_TOUR_OPEN_EVENT = 'starway:guide-tour-open'

/** Asks the mounted tour to open (used by the Profile row). */
export function requestGuideTour(): void {
  window.dispatchEvent(new Event(GUIDE_TOUR_OPEN_EVENT))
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
