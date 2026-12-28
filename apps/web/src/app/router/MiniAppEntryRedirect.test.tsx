// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { MiniAppEntryRedirect } from './MiniAppEntryRedirect'

function Probe() {
  const location = useLocation()
  return createElement('div', { 'data-testid': 'at' }, `${location.pathname}${location.search}`)
}

async function renderAt(entry: string): Promise<string> {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [entry] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/miniapp', element: createElement(MiniAppEntryRedirect) }),
          createElement(Route, { path: '*', element: createElement(Probe) }),
        ),
      ),
    )
  })
  const text = host.textContent ?? ''
  await act(async () => root.unmount())
  return text
}

describe('MiniAppEntryRedirect', () => {
  it('keeps startapp so bot buttons can reach their screen', async () => {
    expect(await renderAt('/miniapp?startapp=profile')).toBe('/miniapp/zoom-calendar?startapp=profile')
  })

  it('still lands on the calendar without a query', async () => {
    expect(await renderAt('/miniapp')).toBe('/miniapp/zoom-calendar')
  })
})
