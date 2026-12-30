/**
 * Single rule for laying out inline buttons: buttons that share the same `row` number stand side by side,
 * a button without `row` stands alone. Order is preserved; only consecutive buttons are grouped.
 */
export function groupButtonsByRow<T extends { row?: number }>(buttons: readonly T[]): T[][] {
  const rows: T[][] = []
  let lastRow: number | undefined
  for (const button of buttons) {
    const sameRow = button.row !== undefined && button.row === lastRow && rows.length > 0
    if (sameRow) rows[rows.length - 1]?.push(button)
    else rows.push([button])
    lastRow = button.row
  }
  return rows
}
