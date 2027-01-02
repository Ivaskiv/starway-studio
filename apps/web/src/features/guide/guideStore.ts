import { useSyncExternalStore } from 'react'

import { TOUR_STEPS } from './content/tourContent'

/**
 * The guide lives outside the screens: every section mounts its own layout,
 * so a tour kept inside a component would end at the first step that opens another section.
 */
export interface RunningTour {
  steps: readonly string[]
  index: number
  /** The whole tour is saved as progress; a single «show me» step is not. */
  full: boolean
  /** Folded to a chip so that the screen can be looked at. */
  folded: boolean
}

interface GuideStoreState {
  tour: RunningTour | null
  panelOpen: boolean
}

/** The tour offers itself once per visit, even when the answer could not be saved. */
let autoOffered = false
export function takeAutoOffer(): boolean {
  if (autoOffered || state.tour) return false
  autoOffered = true
  return true
}

let state: GuideStoreState = { tour: null, panelOpen: false }
const listeners = new Set<() => void>()

function update(next: Partial<GuideStoreState>): void {
  state = { ...state, ...next }
  listeners.forEach(listener => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const getGuideState = (): GuideStoreState => state
export const useGuideStore = (): GuideStoreState => useSyncExternalStore(subscribe, getGuideState, getGuideState)

export function startTour(fromStep = 0): void {
  const index = Number.isInteger(fromStep) && fromStep > 0 && fromStep < TOUR_STEPS.length ? fromStep : 0
  update({ panelOpen: false, tour: { steps: TOUR_STEPS.map(step => step.id), index, full: true, folded: false } })
}

/** Highlights one place on its real screen. */
export function showGuideStep(id: string): void {
  if (!TOUR_STEPS.some(step => step.id === id)) return
  update({ panelOpen: false, tour: { steps: [id], index: 0, full: false, folded: false } })
}

export function moveTour(delta: 1 | -1): void {
  const { tour } = state
  if (!tour) return
  const index = tour.index + delta
  if (index < 0 || index >= tour.steps.length) return
  update({ tour: { ...tour, index } })
}

export function foldTour(folded: boolean): void {
  if (state.tour) update({ tour: { ...state.tour, folded } })
}

export const closeTour = (): void => update({ tour: null })
export const setGuidePanelOpen = (panelOpen: boolean): void => update({ panelOpen })
