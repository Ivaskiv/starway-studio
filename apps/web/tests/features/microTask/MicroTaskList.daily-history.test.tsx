// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

vi.mock('@/features/microTask/components/MicroTaskCard', () => ({
  MicroTaskCard: ({ task, position }: {
    task: { id: string; status: string }
    position: number
  }) => (
    <article data-task-id={task.id}
      data-position={position}
      data-status={task.status} />
  ),
}))

import { MicroTaskList, matchesStatus } from '@/features/microTask/components/MicroTaskList'
import type { MicroTask } from '@/features/microTask/types/types'

const tasks = [
  { id: 'a', title: 'Recommended', status: 'PENDING', taskKind: 'auto' },
  { id: 'b', title: 'Expired recommendation', status: 'expired', taskKind: 'auto' },
  { id: 'd', title: 'Second own action', status: 'expired', taskKind: 'manual', createdAt: '2026-12-17T09:00:00Z' },
  { id: 'c', title: 'First own action', status: 'COMPLETED', taskKind: 'manual', createdAt: '2026-12-17T08:00:00Z' },
] as MicroTask[]

it('shows all daily actions in separate numbered groups', () => {
  const markup = renderToStaticMarkup(
    <MicroTaskList tasks={tasks} onComplete={vi.fn()} compactDay compactFilters />
  )

  expect(markup.match(/data-task-id=/g)).toHaveLength(4)
  expect(markup).toContain('data-status="expired"')
  expect(markup).toContain('data-status="COMPLETED"')

  const recommended = markup.split('data-task-group="recommended"')[1].split('</section>')[0]
  const manual = markup.split('data-task-group="manual"')[1].split('</section>')[0]

  expect(recommended).toContain('data-task-id="a"')
  expect(recommended).toContain('data-task-id="b"')
  expect(manual).toContain('data-task-id="c" data-position="1"')
  expect(manual).toContain('data-task-id="d" data-position="2"')
})

it('preserves active filtering outside compact mode', () => {
  const markup = renderToStaticMarkup(
    <MicroTaskList tasks={tasks} onComplete={vi.fn()} />
  )

  expect(markup.match(/data-task-id=/g)).toHaveLength(1)
})


it('distinguishes skipped and expired tasks for both task origins', () => {
  for (const taskKind of ['manual', 'auto'] as const) {
    const skipped = { ...tasks[0], taskKind, status: 'skipped' as const }
    const expired = { ...tasks[0], taskKind, status: 'expired' as const }

    expect(matchesStatus(skipped, 'missed')).toBe(true)
    expect(matchesStatus(skipped, 'expired')).toBe(false)

    expect(matchesStatus(expired, 'expired')).toBe(true)
    expect(matchesStatus(expired, 'missed')).toBe(false)

    expect(matchesStatus(skipped, 'all')).toBe(true)
    expect(matchesStatus(expired, 'all')).toBe(true)

    expect(matchesStatus(skipped, 'active')).toBe(false)
    expect(matchesStatus(expired, 'active')).toBe(false)
  }
})
