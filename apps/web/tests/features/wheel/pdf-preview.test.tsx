// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ pages: [] as number[], destroy: vi.fn(async () => {}), terminate: vi.fn(), fail: false }))
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline', () => ({ default: class { terminate = state.terminate } }))
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  PDFWorker: class { destroy() {} },
  getDocument: () => ({
    promise: state.fail ? Promise.reject(new Error('bad PDF')) : Promise.resolve({
      numPages: 2,
      getPage: async (number: number) => {
        state.pages.push(number)
        return { getViewport: () => ({ width: 200, height: 300 }), render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }), cleanup: vi.fn() }
      },
    }),
    destroy: state.destroy,
  }),
}))

describe('shared PDF preview', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); state.pages = []; state.fail = false; state.destroy.mockClear(); state.terminate.mockClear() })
  it('renders pages in order, downloads only on request, and cleans up', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container), close = vi.fn()
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', onClose: close })))
    expect(state.pages).toEqual([1, 2])
    expect([...container.querySelectorAll('canvas')].map(canvas => canvas.getAttribute('aria-label'))).toEqual(['Сторінка 1', 'Сторінка 2'])
    expect(container.querySelector('iframe')).toBeNull()
    expect(click).not.toHaveBeenCalled()
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗАВАНТАЖИТИ PDF')!.click())
    expect(click).toHaveBeenCalledOnce()
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗАКРИТИ')!.click())
    expect(close).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
    expect(state.destroy).toHaveBeenCalledOnce()
    expect(state.terminate).toHaveBeenCalledOnce()
  })
  it('shows a truthful error for malformed PDF', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    state.fail = true
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:bad', pdfPreviewTitle: 'Report', onClose: vi.fn() })))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Не вдалося відкрити PDF')
    await act(async () => root.unmount())
  })
  it('provides the Wheel preview with an accessible 44px close button and a separate download', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container), close = vi.fn()
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', onClose: close, iconClose: true })))
    const button = container.querySelector('button[aria-label="Закрити"]') as HTMLButtonElement
    expect(button.className).toContain('h-11 w-11')
    expect(button.className).toContain('right-3 top-3')
    expect(container.textContent).toContain('ЗАВАНТАЖИТИ PDF')
    await act(async () => button.click())
    expect(close).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
  })
  it.each(['macos', 'ios', 'tdesktop', 'android', 'unknown'])('does not navigate to a blob URL in Telegram %s', async platform => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    const openLink = vi.fn()
    vi.stubGlobal('Telegram', { WebApp: { platform, initData: 'test-session', openLink } })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', pdfBlob: new Blob(['pdf'], { type: 'application/pdf' }), onClose: vi.fn() } as any)))
    expect(container.textContent).not.toContain('звичайному браузері')
    expect(container.querySelectorAll('button')).toHaveLength(1)
    expect(container.textContent).not.toContain('ЗАВАНТАЖИТИ PDF')
    expect(click).not.toHaveBeenCalled(); expect(open).not.toHaveBeenCalled(); expect(openLink).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('успішно збережено')
    await act(async () => root.unmount()); vi.unstubAllGlobals()
  })
  it('downloads the prepared PDF without another fetch or external navigation', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    vi.stubGlobal('Telegram', undefined)
    const createUrl = vi.fn(() => 'blob:download')
    const revokeUrl = vi.fn()
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }))
    let anchorHref = '', anchorName = ''
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { anchorHref = this.href; anchorName = this.download })
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy)
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container)
    const pdfBlob = new Blob(['pdf'], { type: 'application/pdf' })
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', pdfDownloadFilename: 'wheel-report.pdf', pdfBlob, onClose: vi.fn() } as any)))
    expect(createUrl).toHaveBeenCalledWith(pdfBlob); expect(click).not.toHaveBeenCalled()
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗАВАНТАЖИТИ PDF')!.click())
    expect(anchorHref).toBe('blob:download'); expect(anchorName).toBe('wheel-report.pdf')
    expect(click).toHaveBeenCalledOnce(); expect(fetchSpy).not.toHaveBeenCalled(); expect(open).not.toHaveBeenCalled()
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗАВАНТАЖИТИ PDF')!.click())
    expect(click).toHaveBeenCalledTimes(2); expect(fetchSpy).not.toHaveBeenCalled()
    vi.useFakeTimers()
    await act(async () => root.unmount())
    expect(revokeUrl).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60000); expect(revokeUrl).toHaveBeenCalledWith('blob:download')
    vi.useRealTimers(); vi.unstubAllGlobals()
  })
  it('sends only once on rapid Telegram clicks and reports confirmed delivery', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    const openTelegramLink = vi.fn()
    vi.stubGlobal('Telegram', { WebApp: { platform: 'ios', initData: 'test-session', openTelegramLink } })
    let finish!: (username: string) => void
    const send = vi.fn(() => new Promise<string>(resolve => { finish = resolve }))
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container)
    document.body.appendChild(container)
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', pdfBlob: new Blob(['pdf']), onClose: vi.fn(), onTelegramDownload: send })))
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'ОТРИМАТИ PDF У ЧАТ')!
    button.focus()
    await act(async () => { button.click(); button.click() })
    expect(send).toHaveBeenCalledOnce()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => finish('actual_sender_bot'))
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog.textContent).toContain('PDF ГОТОВИЙ')
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    const go = [...dialog.querySelectorAll('button')].find(item => item.textContent === 'ПЕРЕЙТИ ДО БОТА')!
    await act(async () => go.click())
    expect(openTelegramLink).toHaveBeenCalledWith('https://t.me/actual_sender_bot')
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(container.querySelector('canvas')).not.toBeNull()
    expect(document.activeElement).toBe(button)
    expect(send).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
    container.remove()
  })
  it('does not report success when Telegram delivery fails', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    vi.stubGlobal('Telegram', { WebApp: { platform: 'macos', initData: 'test-session' } })
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', pdfBlob: new Blob(['pdf']), onClose: vi.fn(), onTelegramDownload: async () => { throw new Error('failure') } })))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ОТРИМАТИ PDF У ЧАТ')!.click())
    expect(container.textContent).not.toContain('PDF НАДІСЛАНО В ЧАТ')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    await act(async () => root.unmount())
  })
  it('shows the success modal without a bot action when the sender is unavailable', async () => {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as any)
    vi.stubGlobal('Telegram', { WebApp: { platform: 'ios', initData: 'test-session' } })
    const { PdfPreviewPanel } = await import('@/features/daily-cycle/components/PdfPreviewPanel')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(PdfPreviewPanel, { pdfPreviewUrl: 'blob:report', pdfPreviewTitle: 'Report', pdfBlob: new Blob(['pdf']), onClose: vi.fn(), onTelegramDownload: async () => undefined })))
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'ОТРИМАТИ PDF У ЧАТ')!.click())
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog.textContent).toContain('PDF ГОТОВИЙ')
    expect(dialog.textContent).not.toContain('ПЕРЕЙТИ ДО БОТА')
    const close = dialog.querySelector('button[aria-label="Закрити"]') as HTMLButtonElement
    expect(close.className).toContain('h-11 w-11')
    await act(async () => close.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(container.querySelector('canvas')).not.toBeNull()
    await act(async () => root.unmount())
  })
})
