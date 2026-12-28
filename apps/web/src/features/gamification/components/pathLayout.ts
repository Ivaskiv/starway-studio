export const ROAD_WIDTH = 390
const FRACTIONS = [0.15, 0.4, 0.65, 0.86, 0.65, 0.4] as const
const HEADER_HEIGHT = 40
const LABEL_WIDTH = 112

export interface RoadLayoutInput {
  id: string
  big: boolean
  /** Starts a new stage block with this title. */
  stage?: string
  now: boolean
}

export interface RoadNode {
  id: string
  x: number
  y: number
  radius: number
  labelX: number
  labelAnchor: 'start' | 'end'
  now: boolean
}

export interface RoadHeader {
  stage: string
  y: number
}

export interface RoadLayout {
  nodes: RoadNode[]
  headers: RoadHeader[]
  height: number
}

export function layoutRoad(items: readonly RoadLayoutInput[], width = ROAD_WIDTH): RoadLayout {
  const nodes: RoadNode[] = []
  const headers: RoadHeader[] = []
  let y = 6
  let index = 0
  items.forEach((item, order) => {
    if (item.stage) {
      if (order > 0) y += 14
      headers.push({ stage: item.stage, y })
      y += HEADER_HEIGHT + 4
    }
    const radius = item.big ? 28 : 22
    const position = index % FRACTIONS.length
    const x = Math.round(width * FRACTIONS[position])
    index += 1
    y += radius + 14 + (item.now ? 16 : 0)
    const labelRight = position <= 1 || position === 5
    nodes.push({
      id: item.id,
      x,
      y,
      radius,
      labelX: labelRight ? x + radius + 10 : x - radius - 10,
      labelAnchor: labelRight ? 'start' : 'end',
      now: item.now,
    })
    y += radius + 4
  })
  return { nodes, headers, height: y + 10 }
}

export function wrapLabel(text: string, maxChars: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (next.length > maxChars && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

export { LABEL_WIDTH }
