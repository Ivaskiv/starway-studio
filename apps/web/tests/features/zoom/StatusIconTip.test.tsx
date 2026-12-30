// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'

import { CommerceStatusLabel } from '@/features/zoom/components/calendar/CommerceStatusLabel'

async function mount(label: string) {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<CommerceStatusLabel label={label} />))
  return { container, unmount: () => act(async () => { root.unmount(); container.remove() }) }
}

describe('status icon with explanation', () => {
  it('puts the colour on the icon itself, shows a hint on hover and a centered modal on click', async () => {
    const { container, unmount } = await mount('ОЧІКУЄ ОПЛАТИ')
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('class')).toContain('text-amber-300')
    const trigger = container.querySelector('[role="button"]')!
    await act(async () => { trigger.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    await act(async () => { trigger.dispatchEvent(new MouseEvent('mouseenter')) })
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('Коуч підтвердив запит')
    await act(async () => (trigger as HTMLElement).click())
    const dialog = document.body.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Заверши оплату')
    await act(async () => (Array.from(dialog.querySelectorAll('button')).find(b => b.textContent === 'Зрозуміло') as HTMLButtonElement).click())
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    await unmount()
  })

  it('keeps the plain text for labels without an icon', async () => {
    const { container, unmount } = await mount('ВІЛЬНИЙ СЛОТ')
    expect(container.textContent).toBe('ВІЛЬНИЙ СЛОТ')
    await unmount()
  })
})
