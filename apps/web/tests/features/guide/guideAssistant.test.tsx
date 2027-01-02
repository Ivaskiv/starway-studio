// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getFirstSteps, getGuideNotes, type GuideFacts } from '@/features/guide/assistant/guideRules'
import { getNextZoomLabel } from '@/features/guide/assistant/useGuideFacts'
import { TOUR_STEPS } from '@/features/guide/content/tourContent'
import { closeTour, startTour } from '@/features/guide/guideStore'
import GuideTour from '@/features/guide/GuideTour'
import { placeBubble } from '@/features/guide/useSpotlight'

const save = vi.hoisted(() => vi.fn())
vi.mock('@/features/guide/services/guide.api', () => ({
  useGetGuideProgressQuery: () => ({ data: { items: [{ excursion: 'tour', state: 'OPEN', step: 0 }] }, isSuccess: true }),
  useSaveGuideProgressMutation: () => [save],
}))

const facts: GuideFacts = {
  dayAccess: true, nowMinutes: 10 * 60, eveningMinutes: 21 * 60, hasWheel: true, wheelAgeDays: 3,
  morningEver: true, eveningEver: false, taskEver: false, zoomEver: false,
  morningToday: false, eveningToday: false, openTasks: 0, nextZoomLabel: null,
}
const sameRoute = (route: string) => route
const ids = (items: ReadonlyArray<{ id: string }>) => items.map(item => item.id)

describe('guide notes', () => {
  it('offers the morning by day, the evening from 18:00, and nothing that is already done', () => {
    expect(ids(getGuideNotes(facts))).toEqual(['morning'])
    expect(ids(getGuideNotes({ ...facts, morningToday: true, openTasks: 2 }))).toEqual(['tasks'])
    expect(ids(getGuideNotes({ ...facts, nowMinutes: 18 * 60 }))).toEqual(['evening'])
    expect(ids(getGuideNotes({ ...facts, nowMinutes: 19 * 60, eveningToday: true }))).toEqual([])
    expect(ids(getGuideNotes({ ...facts, nowMinutes: 2 * 60 }))).toEqual([])
  })

  it('never calls to questions that are closed for the person', () => {
    expect(ids(getGuideNotes({ ...facts, dayAccess: false, openTasks: 3 }))).toEqual(['access'])
  })

  it('names only a meeting of the coming day', () => {
    const now = new Date('2027-01-02T10:00:00Z')
    const at = (scheduledAt: string, status = 'SCHEDULED') => ({ scheduledAt, status })
    expect(getNextZoomLabel([at('2027-01-02T17:00:00Z')], now)).toBe('сьогодні о 19:00')
    expect(getNextZoomLabel([at('2027-01-03T08:00:00Z')], now)).toBe('завтра о 10:00')
    expect(getNextZoomLabel([at('2027-01-02T17:00:00Z', 'CANCELLED'), at('2027-01-05T08:00:00Z')], now)).toBeNull()
  })
})

describe('first steps', () => {
  it('ticks from facts and says nothing about what could not be read', () => {
    expect(getFirstSteps(facts).filter(step => step.done).map(step => step.id)).toEqual(['wheel', 'morning'])
    expect(ids(getFirstSteps({ ...facts, hasWheel: null, zoomEver: null }))).toEqual(['morning', 'task', 'evening'])
  })
})

describe('live tour', () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  let root: Root
  const Path = () => <output>{useLocation().pathname}</output>
  const view = () => {
    Element.prototype.scrollIntoView = () => {}
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    act(() => root.render(<MemoryRouter initialEntries={['/miniapp/profile']}><Path /><GuideTour autoOpen={false} resolveRoute={sameRoute} /></MemoryRouter>))
  }
  const path = () => document.querySelector('output')?.textContent
  const step = () => document.querySelector('[data-guide-tour-step]')?.getAttribute('data-guide-tour-step')
  const click = (label: string) => act(() => {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === label || item.getAttribute('aria-label') === label)
    if (!button) throw new Error(`no button ${label}`)
    button.click()
  })
  afterEach(() => {
    act(() => { closeTour(); root?.unmount() })
    document.body.innerHTML = ''
    save.mockClear()
  })

  it('opens the real screen of the step and survives a remount of the layout', () => {
    view()
    act(() => startTour(TOUR_STEPS.findIndex(item => item.id === 'focus')))
    expect(path()).toBe('/miniapp/focus')
    click('Далі')
    expect(path()).toBe('/miniapp/tracker')
    act(() => root.unmount())
    document.body.innerHTML = ''
    view()
    expect(step()).toBe('absystem')
  })

  it('folds to a chip and stores where the person stopped', () => {
    view()
    act(() => startTour(2))
    click('Згорнути')
    expect(step()).toBeUndefined()
    click('Показати підказку')
    expect(step()).toBe('day')
    click('Пропустити')
    expect(save).toHaveBeenLastCalledWith({ excursion: 'tour', state: 'DISMISSED', step: 2 })
    expect(step()).toBeUndefined()
  })

  it('keeps the bubble on the screen and off the lit place', () => {
    const at = (top: number, height: number) => ({ top, height, left: 0, width: 10 })
    expect(placeBubble(at(100, 50), 200, 800)).toBe(164)
    expect(placeBubble(at(700, 60), 200, 800)).toBe(486)
    expect(placeBubble(null, 200, 800)).toBe(300)
  })
})
