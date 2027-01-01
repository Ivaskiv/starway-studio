import { SPHERE_LABELS } from './types.js'
import type { WheelInsights, WheelScore } from './types.js'

const pointsLabel = (value: number) => {
  if (!Number.isInteger(value)) return 'бала'
  const tens = value % 100
  const ones = value % 10
  if (ones === 1 && tens !== 11) return 'бал'
  return ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'бали' : 'балів'
}

/**
 * The written reading of a wheel. The spec (Додаток 4, 4.3) allows only recorded facts:
 * no advice, causes or judgements, so it is computed from the scores and nothing is sent outside.
 */
export function describeWheel(scores: WheelScore[], weakest: WheelScore, focus: WheelScore): WheelInsights {
  const top = Math.max(...scores.map(({ score }) => score))
  const named = (value: number) => scores.filter(({ score }) => score === value).map(({ categoryId }) => `«${SPHERE_LABELS[categoryId]}»`).join(', ')
  const gap = Number((top - weakest.score).toFixed(1))
  return {
    analysis: `Сфера фокусу — ${SPHERE_LABELS[focus.categoryId]}. Більше уваги варто приділити сфері «${SPHERE_LABELS[weakest.categoryId]}».`,
    diagnosis: gap === 0
      ? `Усі сфери мають однакову оцінку: ${top} з 10.`
      : `Найнижча оцінка: ${named(weakest.score)}, ${weakest.score} з 10. Найвища: ${named(top)}, ${top} з 10. Різниця між ними: ${gap} ${pointsLabel(gap)}.`,
  }
}
