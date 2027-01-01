import type { CompletedWheel } from './history.js'
import { wheelSphereName } from './types.js'
import type { WheelAnalysisPart, WheelComparison, WheelInsights, WheelScore, WheelSphereId } from './types.js'
import { WHEEL_SPHERES } from './types.js'

// Working texts: to be approved by Nadya.
export const FIRST_WHEEL_TEXT = 'Це твоє перше колесо. Порівняння з’явиться після наступного проходження.'
const ATTENTION_TO = 5
const EVEN_GAP = 2

const round = (value: number) => Number(value.toFixed(1))
export const formatScore = (value: number) => round(value).toLocaleString('uk-UA')
export const formatChange = (change: number) => change === 0 ? 'без змін' : `${change > 0 ? '+' : '−'}${formatScore(Math.abs(change))}`

const pointsLabel = (value: number) => {
  if (!Number.isInteger(value)) return 'бала'
  const tens = value % 100
  const ones = value % 10
  if (ones === 1 && tens !== 11) return 'бал'
  return ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'бали' : 'балів'
}
const list = (scores: WheelScore[]) => scores.map(({ categoryId, score }) => `«${wheelSphereName(categoryId)}» (${formatScore(score)})`).join(', ')

/**
 * A coach's reading order: overall shape, highest scores, lowest scores. It states only what the
 * person's own scores show and asks open questions, without causes, advice or diagnoses.
 */
export function analyzeWheelScores(scores: WheelScore[]): WheelAnalysisPart[] {
  if (!scores.length) return []
  const values = scores.map(({ score }) => score)
  const low = Math.min(...values)
  const top = Math.max(...values)
  const gap = round(top - low)
  const average = values.reduce((sum, value) => sum + value, 0) / values.length
  const parts: WheelAnalysisPart[] = [{
    title: 'Загальна картина',
    text: [
      `Середня оцінка: ${formatScore(average)} з 10.`,
      gap === 0
        ? `Ти однаково оцінюєш усі сфери: ${formatScore(low)}.`
        : `${gap <= EVEN_GAP ? 'Твої оцінки близькі одна до одної' : 'Твої оцінки помітно різняться'}: між найвищою і найнижчою ${formatScore(gap)} ${pointsLabel(gap)}.`,
    ].join(' '),
    question: 'Що тебе найбільше дивує, коли дивишся на колесо загалом?',
  }]
  if (gap === 0) return parts

  const near = scores.filter(({ score }) => score > low && score <= ATTENTION_TO && score < top)
  parts.push(
    {
      title: 'Найвища оцінка',
      text: `${list(scores.filter(({ score }) => score === top))}.`,
      question: 'Що допомагає тобі тут і що з цього можна перенести в інші сфери?',
    },
    {
      title: 'Найнижча оцінка',
      text: `${list(scores.filter(({ score }) => score === low))}.${near.length ? ` Поруч: ${list(near)}.` : ''}`,
      question: low > 1
        ? `Чому саме ${formatScore(low)}, а не 1? Що мало б змінитися, щоб оцінка зросла на один бал?`
        : 'Що мало б змінитися, щоб оцінка зросла на один бал?',
    },
  )
  return parts
}

export function compareWheels(current: WheelScore[], previous: CompletedWheel | null): WheelComparison | null {
  if (!previous) return null
  const scoreIn = (scores: WheelScore[], id: WheelSphereId) => scores.find(({ categoryId }) => categoryId === id)?.score ?? null
  return {
    previousId: previous.id,
    previousCreatedAt: previous.createdAt.toISOString(),
    rows: WHEEL_SPHERES.map((categoryId) => {
      const before = scoreIn(previous.scores, categoryId)
      const after = scoreIn(current, categoryId)
      return { categoryId, before, after, change: before === null || after === null ? null : round(after - before) }
    }),
  }
}

export function describeWheel(
  scores: WheelScore[],
  previous: CompletedWheel | null = null,
  focusSphere: WheelSphereId | null = null,
): WheelInsights {
  const parts = analyzeWheelScores(scores)
  const summary = parts.slice(1).map(({ title, text }) => `${title}: ${text}`).join(' ')
  return { analysis: summary || parts[0]?.text || '', parts, comparison: compareWheels(scores, previous), focusSphere }
}
