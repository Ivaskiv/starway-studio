import { describe, expect, it } from 'vitest'

import { groupButtonsByRow } from '../../../../src/lib/telegram/inlineKeyboardRows.ts'

describe('groupButtonsByRow', () => {
  it('keeps buttons without a row alone and groups consecutive buttons of the same row', () => {
    const rows = groupButtonsByRow([{ id: 'a' }, { id: 'b', row: 1 }, { id: 'c', row: 1 }, { id: 'd' }])
    expect(rows.map(row => row.map(button => button.id))).toEqual([['a'], ['b', 'c'], ['d']])
  })

  it('does not merge separated buttons that share a row number', () => {
    const rows = groupButtonsByRow([{ id: 'a', row: 1 }, { id: 'b' }, { id: 'c', row: 1 }])
    expect(rows).toHaveLength(3)
  })
})
