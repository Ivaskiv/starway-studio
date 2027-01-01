import { analyzeWheel, resolveWheelSpheres } from '@/features/wheel/utils/wheel.utils'
import type { WheelScore, WheelSphere } from '@/features/wheel/types/wheel.types'

export type WheelAnalysisPart = { title: string; text: string }

const names = (spheres: WheelSphere[]) => spheres.map(sphere => `«${sphere.name}»`).join(', ')
const points = new Intl.PluralRules('uk-UA')
const POINT_FORMS: Record<string, string> = { one: 'бал', few: 'бали', many: 'балів', other: 'бала' }

/** Spec (Додаток 4, 4.3): the analysis only records what the scores show, without advice or judgement. */
export function buildWheelAnalysis(scores: WheelScore[]): WheelAnalysisPart[] {
  const spheres = resolveWheelSpheres({ scores })
  if (!spheres.length) return []

  const { strongest, weakest, gap } = analyzeWheel(spheres)
  if (!strongest || !weakest.length) return []
  if (gap === 0) return [{ title: 'Різниця між сферами', text: `Усі сфери мають однакову оцінку: ${strongest.score} з 10.` }]

  const difference = Number(gap.toFixed(1))
  return [
    { title: 'Найнижча оцінка', text: `${names(weakest)}, ${weakest[0].score} з 10` },
    { title: 'Найвища оцінка', text: `${names(spheres.filter(sphere => sphere.score === strongest.score))}, ${strongest.score} з 10` },
    { title: 'Різниця між сферами', text: `${difference} ${POINT_FORMS[points.select(difference)]}` },
  ]
}
