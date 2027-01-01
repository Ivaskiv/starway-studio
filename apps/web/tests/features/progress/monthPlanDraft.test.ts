import { describe, expect, it } from 'vitest'

import { buildMonthPlanDraft } from '@/features/vision/utils/monthPlanDraft'

const goal = { id: 'g', order: 0, isMain: true, sphere: 'finance', title: 'Мати подушку безпеки', actions: ['Порахувати витрати', 'Відкрити рахунок', 'Відкласти першу суму', 'Ще крок'], progress: 0, status: 'active' as const }
const december = { id: 'd', month: 12, year: 2026, focus: null, goalIds: ['g'], actions: [], status: 'done' as const, doneActions: ['Порахувати витрати'], missedActions: ['Знайти вигідний банк'] }

describe('month plan draft', () => {
  it('carries over last month’s unfinished step and skips finished ones, across the year boundary', () => {
    expect(buildMonthPlanDraft(goal, [december], { month: 1, year: 2027 })).toEqual({
      focus: 'Мати подушку безпеки',
      actions: ['Знайти вигідний банк', 'Відкрити рахунок', 'Відкласти першу суму'],
    })
  })
  it('ignores months of another goal and fills a goal without steps from its sphere', () => {
    const draft = buildMonthPlanDraft({ ...goal, actions: [] }, [{ ...december, goalIds: ['other'] }], { month: 1, year: 2027 })
    expect(draft.actions).toEqual(['Переглянь витрати за 7 днів', 'Автоматизуй 1 джерело доходу'])
  })
})
