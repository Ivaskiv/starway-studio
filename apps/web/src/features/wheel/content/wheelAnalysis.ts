import { ACTION_MAP, analyzeWheel, resolveWheelSpheres } from '@/features/wheel/utils/wheel.utils'
import type { WheelScore, WheelSphere } from '@/features/wheel/types/wheel.types'

export type WheelAnalysisPart = { title: string; text: string }

const names = (spheres: WheelSphere[]) => spheres.map(sphere => `«${sphere.name}»`).join(', ')

function describeBalance(gap: number): string {
  if (gap <= 2) return 'Оцінки близькі одна до одної, різких перекосів немає.'
  if (gap <= 4) return 'Між сферами є помітна різниця: одні вже дають опору, інші просять більше уваги.'
  return 'Між найвищою і найнижчою оцінкою великий розрив: сильні сфери поки тримають на собі слабші.'
}

/** The written reading of a saved wheel. Uses only the person's own scores, so it is always available. */
export function buildWheelAnalysis(scores: WheelScore[]): WheelAnalysisPart[] {
  const spheres = resolveWheelSpheres({ scores })
  if (!spheres.length) return []

  const { strongest, weakest, gap } = analyzeWheel(spheres)
  const first = weakest[0]
  if (!first || !strongest) return []

  const parts: WheelAnalysisPart[] = [{ title: 'Загальна картина', text: describeBalance(gap) }]
  if (gap > 0) {
    parts.push({
      title: 'З чого почати',
      text: weakest.length === 1
        ? `«${first.name}», ${first.score} з 10. Це найнижча оцінка, тож навіть невеликий крок тут буде помітним.`
        : `${names(weakest)}: по ${first.score} з 10. Обери одну з цих сфер, щоб не розпорошуватися.`,
    })
    const strong = spheres.filter(sphere => sphere.score === strongest.score)
    parts.push({
      title: 'На що спертися',
      text: `${names(strong)}, ${strongest.score} з 10. Згадай, що допомагає тобі тут, і перенеси це туди, де зараз складніше.`,
    })
    const next = spheres.filter(sphere => sphere.score <= 5 && sphere.score > first.score && sphere.score < strongest.score)
    if (next.length) parts.push({ title: 'Що підтримати далі', text: `${names(next)}. До них варто повернутися після першого кроку.` })
  }
  parts.push({ title: 'Крок на цей тиждень', text: `${ACTION_MAP[first.id][0]}.` })
  return parts
}
