import { useEffect, useState } from 'react'

export interface SpotlightRect {
  top: number
  left: number
  width: number
  height: number
}

const MEASURE_MS = 250
const PADDING_PX = 6
/** A long list is marked by its top part: the bubble needs room too. */
const MAX_HEIGHT_SHARE = 0.3

function findVisible(selectors: readonly string[]): HTMLElement | null {
  for (const selector of selectors) {
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      if (element.getClientRects().length > 0) return element
    }
  }
  return null
}

const isSame = (a: SpotlightRect | null, b: SpotlightRect | null) =>
  a === b || Boolean(a && b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height)

/**
 * Follows the first visible element of the list. Screens load their data at their own pace,
 * so the place is measured again all the time: as soon as a better match appears, the light moves to it.
 */
export function useSpotlight(selectors: readonly string[], active: boolean): SpotlightRect | null {
  const [rect, setRect] = useState<SpotlightRect | null>(null)

  useEffect(() => {
    if (!active || selectors.length === 0) {
      setRect(null)
      return undefined
    }
    let shown: HTMLElement | null = null
    const measure = () => {
      const element = findVisible(selectors)
      if (element && element !== shown) element.scrollIntoView({ block: 'center' })
      shown = element
      const box = element?.getBoundingClientRect()
      const next = box ? {
        top: Math.round(box.top) - PADDING_PX,
        left: Math.max(4, Math.round(box.left) - PADDING_PX),
        width: Math.min(window.innerWidth - 8, Math.round(box.width) + PADDING_PX * 2),
        height: Math.round(Math.min(box.height, window.innerHeight * MAX_HEIGHT_SHARE)) + PADDING_PX * 2,
      } : null
      setRect(previous => isSame(previous, next) ? previous : next)
    }
    measure()
    const timer = window.setInterval(measure, MEASURE_MS)
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [active, selectors])

  return rect
}

const GAP_PX = 14
const EDGE_PX = 12

/** Bubble place: under the element, else above it, else at the bottom; without an element in the middle. */
export function placeBubble(rect: SpotlightRect | null, bubbleHeight: number, viewportHeight: number): number {
  const lowest = Math.max(EDGE_PX, viewportHeight - bubbleHeight - EDGE_PX)
  if (!rect) return Math.max(EDGE_PX, Math.round((viewportHeight - bubbleHeight) / 2))
  const under = rect.top + rect.height + GAP_PX
  if (under <= lowest) return Math.max(EDGE_PX, under)
  const above = rect.top - bubbleHeight - GAP_PX
  return above >= EDGE_PX ? above : lowest
}
