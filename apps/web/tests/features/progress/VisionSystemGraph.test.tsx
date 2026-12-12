// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { VisionSystemGraph } from '@/features/vision/components/VisionSystemGraph'
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'

describe('embedded WEB map', () => {
  it('shows all saved goals and their actual resources without inventing data', () => {
    const goals = Array.from({ length: 5 }, (_, index) => ({ id: String(index), order: index, isMain: index === 0, sphere: `sphere-${index}`, title: `Мета ${index}`, actions: [], factors: [], resources: index === 4 ? ['Реальний ресурс'] : [], constraints: [], solutions: [], progress: 0, status: 'active' as const }))
    const embedded = renderToStaticMarkup(createElement(VisionSystemGraph, { system: null, goals, showAll: true }))
    expect(embedded).toContain('Мета 4')
    expect(embedded).toContain('Реальний ресурс')
    const website = renderToStaticMarkup(createElement(VisionSystemGraph, { system: null, goals }))
    expect(website).not.toContain('Мета 4')
  })
  it('uses canonical Ukrainian sphere names and keeps full details expandable', () => {
    const ids = ['mind', 'career', 'relationships', 'freedom', 'finance', 'energy', 'health', 'selfDevelopment']
    const goals = ids.map((sphere, index) => ({ id: sphere, order: index, isMain: false, sphere, title: `Ціль ${index}`, description: 'Повний збережений текст', actions: [], progress: 0, status: 'active' as const }))
    const markup = renderToStaticMarkup(createElement(VisionSystemGraph, { system: null, goals, showAll: true }))
    for (const label of ['Духовність', 'Реалізація', 'Відносини', 'Свобода', 'Гроші', 'Енергія', 'Здоров&#x27;я', 'Розвиток']) expect(markup).toContain(label)
    expect(markup).toContain('Повний збережений текст')
    expect(markup).toContain('<details>')
    expect(markup).toContain('grid-cols-1')
    expect(markup).not.toContain('grid-cols-2')
    for (const id of ids) expect(markup).not.toContain(`>${id}</p>`)
  })
  it('translates only exact known fallback templates and preserves user text', () => {
    expect(displayWebMapText('Стабілізувати сферу mind', 'mind')).toBe('Стабілізувати сферу «Духовність»')
    expect(displayWebMapText('Перехід від поточного стану до нової норми через короткий системний цикл у сфері "career".', 'career')).toContain('«Реалізація»')
    expect(displayWebMapText('Моя нотатка про career та mind', 'career')).toBe('Моя нотатка про career та mind')
  })
})
