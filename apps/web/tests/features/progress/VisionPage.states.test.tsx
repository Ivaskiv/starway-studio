// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ view: {} as any, vision: vi.fn() }))
vi.mock('@/features/vision/hooks/useVisionPage', () => ({ useVisionPage: () => state.view }))
vi.mock('@/features/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useLocation: () => ({ key: 'test', state: null }) }))
vi.mock('@/features/app/useAppFlowStore', () => ({ useAppFlowStore: () => vi.fn() }))
vi.mock('@/features/analytics/services/events.api', () => ({ useTrackFrontendEventMutation: () => [vi.fn()] }))
vi.mock('@/features/web-map/services/web-map.api', () => ({ useUpdateGoalProgressMutation: () => [vi.fn(), { isLoading: false }], useSetPrimaryGoalMutation: () => [vi.fn(), { isLoading: false, isError: false }] }))
vi.mock('@/features/vision/services/vision.api', () => ({ useGetVisionQuery: (...args: unknown[]) => state.vision(...args) }))
vi.mock('@/features/vision/components/tabs/CoachTab', () => ({ CoachTab: () => <div>COACH PANEL</div> }))
vi.mock('@/features/vision/components/tabs/GoalsTab', () => ({ GoalsTab: () => <div>GOALS PANEL</div> }))
vi.mock('@/features/vision/components/tabs/MonthsTab', () => ({ MonthsTab: () => <div>MONTHS PANEL</div> }))

describe('WEB map embedded read states', () => {
  beforeEach(() => {
    state.vision.mockReset()
    state.vision.mockReturnValue({ data: undefined, isFetching: false, isError: false, isUninitialized: false })
    state.view = { locked: false, loading: false, webMap: null, webMapError: false, isDraft: true, refetchWebMap: vi.fn(), goals: { goals: [] }, months: { months: [] }, header: {}, progress: { userBehavior: { riskLevel: 'low', momentumLevel: 0 } }, Setup: () => <div>FORM</div> }
  })
  it('does not treat a read failure as an empty map', async () => {
    state.view.webMapError = true
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const markup = renderToStaticMarkup(createElement(VisionPage, { embedded: true }))
    expect(markup).toContain('Не вдалося завантажити WEB-Карту')
    expect(markup).not.toContain('FORM')
  })
  it('protects an existing draft and permits a new map form only when absent', async () => {
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    state.view.webMap = { status: 'draft' }
    expect(renderToStaticMarkup(createElement(VisionPage, { embedded: true }))).not.toContain('FORM')
    state.view.webMap = null
    expect(renderToStaticMarkup(createElement(VisionPage, { embedded: true }))).toContain('FORM')
  })
  it('preserves the existing access gate instead of exposing tabs', async () => {
    state.view.locked = true
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const markup = renderToStaticMarkup(createElement(VisionPage, { embedded: true }))
    expect(markup).toContain('WEB-Карта доступна після підключення доступу')
    expect(markup).not.toContain('Розділи WEB-Карти')
  })
  it.each([true, false])('renders the saved personal period in %s embedded mode across month and year changes', async (embedded) => {
    state.view.webMap = { status: 'active', createdAt: '2026-12-10T12:00:00.000Z', updatedAt: '2026-12-10T12:00:00.000Z', goals: [], months: [], system: null }
    state.view.isDraft = false
    state.view.header = { year: 2026 }
    state.view.activeTab = 'goals'
    state.view.analysis = { currentMonth: null }
    state.view.coach = {}
    state.view.setTab = vi.fn()
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const render = () => {
      const wrapper = document.createElement('div')
      wrapper.innerHTML = renderToStaticMarkup(createElement(VisionPage, { embedded }))
      const title = [...wrapper.querySelectorAll('h1, h2')].find((node) => node.textContent === 'WEB-КАРТА')
      expect(title).toBeDefined()
      expect(title?.nextElementSibling?.textContent).toBe('Твоя стратегія: від поточного стану до результату')
      return title?.nextElementSibling?.nextElementSibling?.textContent
    }
    vi.useFakeTimers()
    try {
      for (const date of ['2026-12-31T12:00:00Z', '2027-01-01T12:00:00Z']) {
        vi.setSystemTime(new Date(date))
        state.view.months.selectedMonth = date.startsWith('2026') ? { year: 2026, month: 12 } : { year: 2027, month: 1 }
        state.view.webMap.updatedAt = date
        expect(render()).toBe('10.12.2026 — 10.12.2027')
      }
      state.view.webMap.createdAt = '2024-02-28T23:30:00.000Z'
      expect(render()).toBe('29.02.2024 — 28.02.2025')
      state.view.webMap.createdAt = '2026-11-08T22:30:00.000Z'
      expect(render()).toBe('09.11.2026 — 09.11.2027')
      state.view.webMap.createdAt = undefined
      expect(render()).not.toMatch(/\d{2}\.\d{2}\.\d{4}|^2026$/)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([true, false])('shows the verified draft period without changing draft controls in %s embedded mode', async (embedded) => {
    state.view.webMap = { status: 'draft', createdAt: '2026-11-08T14:38:29.341Z', goals: [], months: [] }
    state.view.isDraft = true
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const wrapper = document.createElement('div')
    wrapper.innerHTML = renderToStaticMarkup(createElement(VisionPage, { embedded }))
    const title = [...wrapper.querySelectorAll('h1, h2')].find((node) => node.textContent === 'WEB-КАРТА')
    expect(title?.nextElementSibling?.textContent).toBe('Твоя стратегія: від поточного стану до результату')
    expect(title?.nextElementSibling?.nextElementSibling?.textContent).toBe('08.11.2026 — 08.11.2027')
    expect(wrapper.textContent).toContain(embedded ? 'Збережена WEB-Карта ще не завершена.' : 'FORM')
    expect(wrapper.textContent).not.toContain(embedded ? 'FORM' : 'Збережена WEB-Карта ще не завершена.')
  })

  it.each([true, false])('shows AI recommendations without the adaptation paywall in %s embedded mode', async (embedded) => {
    state.view.webMap = { status: 'active', createdAt: '2026-12-10T12:00:00.000Z', goals: [], months: [], system: null }
    state.view.isDraft = false
    state.view.activeTab = 'coach'
    state.view.analysis = { currentMonth: null }
    state.view.coach = {}
    state.view.setTab = vi.fn()
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const markup = renderToStaticMarkup(createElement(VisionPage, { embedded }))
    expect(markup).not.toContain('Закритий шар адаптації')
    expect(markup).not.toContain('Відкрити повністю')
    for (const card of ['Оптимальний порядок дій', embedded ? 'Ризики бездіяльності' : 'Ризики якщо ігнорувати', embedded ? 'Прогноз на 14 днів' : 'Прогноз через 14 днів']) expect(markup).toContain(card)
  })

  it('places one sticky tab bar before content and switches existing sections', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    state.view.webMap = { status: 'active', createdAt: '2026-12-10T12:00:00.000Z', goals: [], months: [] }
    state.view.isDraft = false
    state.view.header = { year: 2026, identity: 'Я живу з опорою на довгу відповідь.' }
    state.view.header.mainGoal = { title: 'Моя річна ціль', sphere: 'mind' }
    state.view.webMap.system = { statement: 'Я свідомо рухаюсь до життя, де довга відповідь. Моя нова норма — інша довга відповідь.', orchestrator: { resources: ['Збережений ресурс'], recommendedFocus: '' }, dailyCycle: { prompt: '' } }
    state.view.activeTab = 'goals'
    state.view.analysis = { currentMonth: null }
    state.view.coach = {}
    state.view.setTab = vi.fn((tab: string) => { state.view.activeTab = tab })
    const { default: VisionPage } = await import('@/features/vision/pages/VisionPage')
    const container = document.createElement('div'), root = createRoot(container)
    const render = () => root.render(createElement(VisionPage, { embedded: true }))
    await act(async () => render())
    const tabBar = container.querySelector('[aria-label="Розділи WEB-Карти"]')!
    expect(container.querySelector('h1')?.textContent).toBe('WEB-КАРТА')
    expect(container.querySelector('h1')?.nextElementSibling?.textContent).toBe('Твоя стратегія: від поточного стану до результату')
    expect(container.querySelector('h1')?.nextElementSibling?.nextElementSibling?.textContent).toBe('10.12.2026 — 10.12.2027')
    expect(container.textContent!.indexOf('WEB-КАРТА')).toBeLessThan(container.textContent!.indexOf('Цілі'))
    const visionDetails = [...container.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent?.includes('МОЄ БАЧЕННЯ ЖИТТЯ'))!
    expect(visionDetails.open).toBe(false)
    expect(visionDetails.querySelector('svg')).not.toBeNull()
    expect(visionDetails.parentElement?.textContent).toContain('Твоє бачення')
    expect(visionDetails.parentElement?.textContent).not.toContain('Я свідомо рухаюсь')
    expect(visionDetails.parentElement?.textContent).not.toContain('Я живу з опорою')
    expect(container.textContent).not.toContain('ПРОГРЕС КАРТИ ·')
    expect(container.textContent).not.toContain('Побудована на основі твого стану та цілей')
    const mainGoalCard = [...container.querySelectorAll('section')].find(item => item.textContent?.includes('ГОЛОВНА ЦІЛЬ РОКУ'))!
    expect(mainGoalCard.textContent).toContain('Моя річна ціль')
    expect(mainGoalCard.querySelector('[aria-label="ЗМІНИТИ ГОЛОВНУ ЦІЛЬ"]')).not.toBeNull()
    expect(mainGoalCard.textContent).not.toContain('Редагування після першого збереження закрите')
    expect(mainGoalCard.querySelector('svg')).not.toBeNull()
    expect(state.vision).toHaveBeenLastCalledWith(undefined, { skip: false })
    state.vision.mockReturnValue({ data: { idealLife: '  Моє бачення\nбез змін  ', noLongerNormal: 'Мій попередній стан', pointB: 'Моя точка Б' }, isFetching: false, isError: false, isUninitialized: false })
    await act(async () => render())
    expect(visionDetails.parentElement?.textContent).toContain('Моє бачення без змін')
    await act(async () => { visionDetails.open = true; visionDetails.dispatchEvent(new Event('toggle')) })
    expect(state.vision).toHaveBeenLastCalledWith(undefined, { skip: false })
    expect(visionDetails.textContent).toContain('Мій попередній стан')
    expect([...visionDetails.querySelectorAll('dd')].map(item => item.textContent)).toEqual(['  Моє бачення\nбез змін  ', 'Мій попередній стан', 'Моя точка Б'])
    expect(visionDetails.textContent).not.toContain('Моя нова норма')
    expect(visionDetails.textContent).toContain('Прогрес карти')
    expect(visionDetails.textContent).toContain('0/0')
    expect(visionDetails.textContent).not.toContain('Імпульс')
    expect(visionDetails.textContent).not.toContain('Ти в потоці')
    await act(async () => { visionDetails.open = false; visionDetails.dispatchEvent(new Event('toggle')) })
    expect(visionDetails.open).toBe(false)
    expect(tabBar.className).toContain('sticky')
    expect(container.querySelectorAll('[aria-label="Розділи WEB-Карти"]')).toHaveLength(1)
    expect([...tabBar.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Цілі', 'Місяці', 'Аналіз', 'Коуч'])
    expect(container.textContent!.indexOf('Цілі')).toBeLessThan(container.textContent!.indexOf('GOALS PANEL'))
    const section = (text: string) => [...container.querySelectorAll('section')].find(item => item.textContent?.includes(text))!
    for (const [label, active, text] of [['Місяці', 'months', 'MONTHS PANEL'], ['Аналіз', 'analysis', 'КАРТА ЗВ’ЯЗКІВ'], ['Коуч', 'coach', 'ПОРАДИ AI-МЕНТОРА']] as const) {
      await act(async () => { [...tabBar.querySelectorAll('button')].find(button => button.textContent === label)!.click(); render() })
      expect(state.view.setTab).toHaveBeenLastCalledWith(active)
      if (active === 'months') {
        expect(container.textContent).toContain('MONTHS PANEL')
      }
      if (active === 'analysis') {
        expect(section(text).querySelector('details')?.open).toBe(true)
        expect(section(text).textContent).toContain('Збережений ресурс')
      }
      if (active === 'coach') {
        expect(section(text).querySelectorAll('.absolute.inset-0')).toHaveLength(0)
        expect(container.textContent).not.toContain('Закритий шар адаптації')
        expect(container.textContent).not.toContain('Відкрити повністю')
        expect(section(text).textContent).toContain('Оптимальний порядок дій')
        expect(section(text).textContent).toContain('Ризики бездіяльності')
        expect(section(text).textContent).toContain('Прогноз на 14 днів')
      }
    }
    expect(container.textContent).toContain('МОЄ БАЧЕННЯ ЖИТТЯ')
    expect(container.textContent).not.toMatch(/vision core|identity statement|web graph|growth loop|daily cycle|ai recommendations/i)
    await act(async () => root.unmount())
  })
})
