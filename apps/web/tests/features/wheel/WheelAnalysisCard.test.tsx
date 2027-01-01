// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('@/features/wheel/services/wheel.api', () => ({ useSaveWheelFocusMutation: () => [mock.save, { isLoading: false }] }))
import { WheelAnalysisCard } from '@/features/wheel/components/WheelAnalysisCard'
import { WHEEL_SPHERE_IDS, type WheelAssessment } from '@/features/wheel/types/wheel.types'
import { resolveSubmissionId } from '@/features/wheel/utils/submissionId'

const wheel: WheelAssessment = {
  id: 'new', userId: 'user', totalScore: 40, averageScore: 5, createdAt: '2027-01-01T12:00:00Z',
  scores: WHEEL_SPHERE_IDS.map(categoryId => ({ categoryId, score: 5 })),
  analysis: [{ title: 'Загальна картина', text: 'Середня оцінка: 5 з 10.' }],
  comparison: { previousCreatedAt: '2026-12-01T12:00:00Z', rows: [{ categoryId: 'finance', before: 3, after: 5, change: 2 }, { categoryId: 'mind', before: 6, after: 5, change: -1 }, { categoryId: 'health', before: null, after: 5, change: null }] },
  focusSphere: null,
  history: [{ id: 'new', createdAt: '2027-01-01T12:00:00Z' }, { id: 'old', createdAt: '2026-12-01T12:00:00Z' }],
}

async function render(value: WheelAssessment) {
  const onSelectWheel = vi.fn(), onOpenMap = vi.fn()
  const container = document.createElement('div'), root = createRoot(container)
  await act(async () => root.render(<WheelAnalysisCard userId="user" wheel={value} onSelectWheel={onSelectWheel} selectFailed={false} onOpenMap={onOpenMap} />))
  const button = (text: string) => [...container.querySelectorAll('button')].find(item => item.textContent === text)!
  return { container, root, onSelectWheel, onOpenMap, button }
}

describe('wheel analysis card', () => {
  beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; mock.save.mockReset() })
  it('shows before, after and change, and does not compare an unknown score', async () => {
    const { container, root } = await render(wheel)
    const cells = (id: string) => [...container.querySelectorAll(`[data-wheel-change="${id}"] > *`)].map(cell => cell.textContent)
    expect(cells('finance')).toEqual(['Гроші', '3', '5', '+2'])
    expect(cells('mind')).toEqual(['Духовність', '6', '5', '−1'])
    expect(cells('health')).toEqual(["Здоров'я", 'немає', '5', 'не порівнюється'])
    await act(async () => root.unmount())
  })
  it('opens another completed wheel by its date', async () => {
    const { container, root, onSelectWheel } = await render(wheel)
    const select = container.querySelector('select')!
    await act(async () => { select.value = 'old'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(onSelectWheel).toHaveBeenCalledWith('old')
    await act(async () => root.unmount())
  })
  it('explains the first wheel and leads to the map only after the person chose a focus', async () => {
    mock.save.mockReturnValue({ unwrap: () => Promise.resolve({ success: true }) })
    const { container, root, button, onOpenMap } = await render({ ...wheel, comparison: null, history: wheel.history?.slice(0, 1) })
    expect(container.textContent).toContain('Порівняння з’явиться після наступного проходження')
    expect(button('ПЕРЕЙТИ ДО КАРТИ ЦІЛЕЙ').disabled).toBe(true)
    await act(async () => button('Розвиток').click())
    expect(mock.save).toHaveBeenCalledWith({ userId: 'user', wheelId: 'new', sphere: 'selfDevelopment' })
    await act(async () => button('ПЕРЕЙТИ ДО КАРТИ ЦІЛЕЙ').click())
    expect(onOpenMap).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
  })
  it('returns the earlier choice when saving fails', async () => {
    mock.save.mockReturnValue({ unwrap: () => Promise.reject(new Error('offline')) })
    const { container, root, button } = await render({ ...wheel, focusSphere: 'mind' })
    await act(async () => button('Гроші').click())
    expect(button('Духовність').getAttribute('aria-pressed')).toBe('true')
    expect(container.textContent).toContain('Вибір не зберігся')
    await act(async () => root.unmount())
  })
  it('keeps one submission id for the same scores and a new one for changed scores', () => {
    const first = resolveSubmissionId(null, wheel.scores)
    expect(resolveSubmissionId(first, wheel.scores).id).toBe(first.id)
    expect(resolveSubmissionId(first, wheel.scores.map(item => ({ ...item, score: 6 }))).id).not.toBe(first.id)
  })
})
