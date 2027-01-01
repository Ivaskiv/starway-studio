import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const indexHtml = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8')
const loaderScript = indexHtml.match(
  /<script id="telegram-ngrok-app-loader">\s*([\s\S]*?)<\/script>/,
)?.[1]

describe('Telegram bundle bootstrap', () => {
  it('renders a recoverable retry screen when the Mini App bundle fetch fails', async () => {
    expect(loaderScript).toBeTruthy()

    const root = { innerHTML: '' }
    const retryButton = { addEventListener: vi.fn() }
    const reload = vi.fn()
    const document = {
      getElementById: vi.fn((id: string) => {
        if (id === 'root') return root
        if (id === 'telegram-bundle-bootstrap-retry') return retryButton
        return null
      }),
      body: { appendChild: vi.fn() },
      createElement: vi.fn(),
    }
    const fetch = vi.fn().mockRejectedValue(new Error('tunnel unavailable'))

    new Function(
      'window',
      'document',
      'URLSearchParams',
      'fetch',
      'console',
      loaderScript!,
    )(
      { location: { search: '', reload } },
      document,
      URLSearchParams,
      fetch,
      { error: vi.fn() },
    )

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(root.innerHTML).toContain('Не вдалося завантажити застосунок')
    expect(root.innerHTML).toContain('СПРОБУВАТИ ЩЕ РАЗ')
    expect(retryButton.addEventListener).toHaveBeenCalledWith('click', expect.any(Function))
  })

  function startApp(options: { busyField?: string }) {
    vi.useFakeTimers()
    const listeners = new Map<string, () => void>()
    const reload = vi.fn()
    const stored = new Map<string, string>()
    const sessionStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value) } }
    const script: { onload?: () => void } = {}
    let released = '"release-1"'
    const fetch = vi.fn(async () => ({ ok: true, headers: { get: () => released }, blob: async () => 'code' }))
    const document = {
      visibilityState: 'visible',
      getElementById: vi.fn(() => null),
      querySelector: () => null,
      querySelectorAll: () => (options.busyField ? [{ value: options.busyField }] : []),
      addEventListener: (name: string, handler: () => void) => { listeners.set(name, handler) },
      body: { appendChild: vi.fn() },
      createElement: () => script,
    }
    new Function('window', 'document', 'URLSearchParams', 'fetch', 'console', 'Blob', 'URL', loaderScript!)(
      { location: { search: '', reload }, setInterval, sessionStorage }, document, URLSearchParams, fetch, { error: vi.fn() },
      class {}, { createObjectURL: () => 'blob:app', revokeObjectURL: vi.fn() },
    )
    return { listeners, reload, script, release: () => { released = '"release-2"' } }
  }

  it('reloads an open window after a new release once the person is idle', async () => {
    const app = startApp({})
    await vi.advanceTimersByTimeAsync(0)
    app.script.onload!()
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(app.reload).not.toHaveBeenCalled()
    app.release()
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(app.reload).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('never reloads over text the person is writing', async () => {
    const app = startApp({ busyField: 'Моє питання' })
    await vi.advanceTimersByTimeAsync(0)
    app.script.onload!()
    app.release()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(app.reload).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
