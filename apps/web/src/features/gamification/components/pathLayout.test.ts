import { describe, expect, it } from 'vitest'

import { layoutRoad, ROAD_WIDTH, wrapLabel } from './pathLayout'

const items = [
  { id: 'a', big: true, stage: 'СТАН', now: false },
  { id: 'b', big: false, now: false },
  { id: 'c', big: true, stage: 'ЦІЛЬ', now: true },
]

describe('road layout', () => {
  it('keeps every node inside the width and in increasing order', () => {
    const { nodes, headers, height } = layoutRoad(items)
    expect(headers.map(header => header.stage)).toEqual(['СТАН', 'ЦІЛЬ'])
    nodes.forEach(node => {
      expect(node.x - node.radius).toBeGreaterThan(0)
      expect(node.x + node.radius).toBeLessThan(ROAD_WIDTH)
    })
    expect(nodes[0].y).toBeLessThan(nodes[1].y)
    expect(nodes[1].y).toBeLessThan(nodes[2].y)
    expect(height).toBeGreaterThan(nodes[2].y)
  })

  it('puts the label on the inner side so it stays inside the width', () => {
    const { nodes } = layoutRoad(items)
    expect(nodes[0].labelAnchor).toBe('start')
  })

  it('wraps labels by word', () => {
    expect(wrapLabel('Ціль має план у WEB-карті', 14)).toEqual(['Ціль має план', 'у WEB-карті'])
  })
})
