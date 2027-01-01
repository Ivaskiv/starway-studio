import { SPHERE_LABELS } from './types.js'
import type { WheelAnalysisPart, WheelInsights, WheelScore } from './types.js'

export type PreviousWheel = { scores: WheelScore[]; createdAt: Date }

const STRONG_FROM = 8
const ATTENTION_TO = 5

const format = (value: number) => Number(value.toFixed(1)).toLocaleString('uk-UA')
const pointsLabel = (value: number) => {
  if (!Number.isInteger(value)) return 'бала'
  const tens = value % 100
  const ones = value % 10
  if (ones === 1 && tens !== 11) return 'бал'
  return ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'бали' : 'балів'
}
const points = (value: number) => `${format(value)} ${pointsLabel(Number(value.toFixed(1)))}`
const named = ({ categoryId, score }: WheelScore) => `«${SPHERE_LABELS[categoryId]}» (${format(score)})`
const list = (scores: WheelScore[]) => scores.map(named).join(', ')
const average = (scores: WheelScore[]) => scores.reduce((sum, { score }) => sum + score, 0) / scores.length
const range = (scores: WheelScore[]) => {
  const values = scores.map(({ score }) => score)
  return { low: Math.min(...values), top: Math.max(...values), gap: Number((Math.max(...values) - Math.min(...values)).toFixed(1)) }
}

function describeShape({ low, top, gap }: ReturnType<typeof range>): string {
  if (low >= STRONG_FROM) return 'Усі сфери оцінено високо.'
  if (top < ATTENTION_TO) return 'Усі сфери оцінено нижче середини шкали.'
  if (gap <= 2) return 'Колесо рівне: оцінки близькі одна до одної.'
  return 'Колесо нерівне: одні сфери наповнені більше, ніж інші.'
}

function describeChanges(scores: WheelScore[], previous: PreviousWheel): WheelAnalysisPart {
  const before = new Map(previous.scores.map(({ categoryId, score }) => [categoryId, score]))
  const changes = scores.flatMap(({ categoryId, score }) => {
    const change = Number((score - (before.get(categoryId) ?? score)).toFixed(1))
    return change === 0 ? [] : [{ categoryId, change }]
  })
  const show = (items: typeof changes) => items.map(({ categoryId, change }) => `«${SPHERE_LABELS[categoryId]}» (${change > 0 ? '+' : '−'}${format(Math.abs(change))})`).join(', ')
  const grown = changes.filter(({ change }) => change > 0)
  const fallen = changes.filter(({ change }) => change < 0)
  const text = [
    grown.length ? `Зросли: ${show(grown)}.` : '',
    fallen.length ? `Знизилися: ${show(fallen)}.` : '',
    changes.length ? '' : 'Оцінки не змінилися.',
    `Різниця між сферами: було ${format(range(previous.scores).gap)}, стало ${format(range(scores).gap)}.`,
  ].filter(Boolean).join(' ')
  const date = previous.createdAt.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Kyiv' })
  return { title: `Зміни від ${date}`, text, question: changes.length ? 'Що в твоєму житті вплинуло на ці зміни?' : 'Що зараз утримує картину такою самою?' }
}

/**
 * A coach's reading order: overall shape, support, areas of attention, links between areas, changes.
 * It states only what the scores show and asks open questions; the person explains the scores and
 * chooses the focus, which is not automatically the lowest one. Nothing is sent outside.
 */
export function analyzeWheelScores(scores: WheelScore[], previous?: PreviousWheel | null): WheelAnalysisPart[] {
  if (!scores.length) return []
  const shape = range(scores)
  const lowest = scores.filter(({ score }) => score === shape.low)
  const parts: WheelAnalysisPart[] = [{
    title: 'Загальна картина',
    text: `${describeShape(shape)} Середній бал ${format(average(scores))} з 10. ${shape.gap === 0 ? 'Різниці між сферами немає.' : `Між найвищою та найнижчою оцінкою ${points(shape.gap)}.`}`,
    question: 'Що тебе найбільше дивує, коли дивишся на колесо загалом?',
  }]

  if (shape.gap > 0) {
    const strong = scores.filter(({ score }) => score >= STRONG_FROM)
    const support = strong.length ? strong : scores.filter(({ score }) => score === shape.top)
    parts.push({
      title: 'На що можна спертися',
      text: `Найвищі оцінки: ${list(support)}.`,
      question: 'Що допомагає тобі тут і що з цього можна перенести в інші сфери?',
    })

    const others = scores.filter(({ score }) => score > shape.low && score <= ATTENTION_TO && score < shape.top)
    parts.push({
      title: 'Де зараз найменше наповнення',
      text: `Найнижча оцінка: ${list(lowest)}.${others.length ? ` Поруч: ${list(others)}.` : ''}`,
      question: shape.low > 1
        ? `Чому саме ${format(shape.low)}, а не 1? Що мало б змінитися, щоб оцінка зросла на один бал?`
        : 'Що мало б змінитися, щоб оцінка зросла на один бал?',
    })
    parts.push({
      title: 'Вибір фокусу',
      text: 'Найнижча оцінка не завжди означає, що починати треба саме з неї. Фокус обираєш ти.',
      question: 'Зміна в якій одній сфері підтримала б одразу кілька інших?',
    })
  }

  if (previous?.scores.length) parts.push(describeChanges(scores, previous))
  return parts
}

/** The short summary is stored with the wheel and read by the app; the full reading goes to the report. */
export function describeWheel(scores: WheelScore[], weakest: WheelScore, focus: WheelScore, previous?: PreviousWheel | null): WheelInsights {
  return {
    analysis: `Сфера фокусу — ${SPHERE_LABELS[focus.categoryId]}. Більше уваги варто приділити сфері «${SPHERE_LABELS[weakest.categoryId]}».`,
    parts: analyzeWheelScores(scores, previous),
  }
}
