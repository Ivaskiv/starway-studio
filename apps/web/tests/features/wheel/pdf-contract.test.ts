// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ endpoints: {} as Record<string, any> }))
vi.mock('@/services/api', () => ({ api: { injectEndpoints: ({ endpoints }: any) => { state.endpoints = endpoints({ query: (x: unknown) => x, mutation: (x: unknown) => x }); return {} } } }))

describe('Wheel PDF download contract', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })
  it('validates the response type and preserves the existing filename', async () => {
    await import('@/features/wheel/services/wheel.api')
    const fn = state.endpoints.downloadWheelPdf.queryFn
    const create = vi.fn(() => 'blob:test')
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: vi.fn() }))
    vi.useFakeTimers()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    let filename = ''
    const append = vi.spyOn(document.body, 'appendChild').mockImplementation((node: any) => { filename = node.download; return node })
    const fetcher = vi.fn(async (args: any) => ({ data: await args.responseHandler({ ok: true, headers: new Headers({ 'content-type': 'application/pdf; charset=binary' }), blob: async () => new Blob(['pdf'], { type: 'application/pdf' }) }) }))
    const result = await fn({ wheelId: 'saved-id', createdAt: '2026-01-15T12:00:00Z' }, {}, {}, fetcher)
    expect(fetcher).toHaveBeenCalledWith(expect.objectContaining({ url: '/wheel/saved-id/pdf' }))
    expect(result).toEqual({ data: undefined })
    expect(filename).toBe('wheel-report-2026-01-15.pdf')
    expect(create).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    expect(append).toHaveBeenCalledOnce()
  })
  it('does not download non-PDF content or hide network errors', async () => {
    await import('@/features/wheel/services/wheel.api')
    const fn = state.endpoints.downloadWheelPdf.queryFn
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const nonPdf = await fn({ wheelId: 'saved-id', createdAt: '2026-01-15T12:00:00Z' }, {}, {}, async (args: any) => ({ data: await args.responseHandler({ ok: true, headers: new Headers({ 'content-type': 'text/html' }) }) }))
    expect(nonPdf.error.error).toBe('INVALID_WHEEL_PDF')
    const network = await fn({ wheelId: 'saved-id', createdAt: '2026-01-15T12:00:00Z' }, {}, {}, async () => ({ error: { status: 'FETCH_ERROR', error: 'offline' } }))
    expect(network.error.status).toBe('FETCH_ERROR')
    expect(click).not.toHaveBeenCalled()
  })
  it('returns the authenticated PDF for preview without triggering a download', async () => {
    await import('@/features/wheel/services/wheel.api')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }))
    const fetcher = vi.fn(async (args: any) => ({ data: await args.responseHandler({ ok: true, headers: new Headers({ 'content-type': 'application/pdf' }), blob: async () => new Blob(['pdf']) }) }))
    const result = await state.endpoints.downloadWheelPdf.queryFn({ wheelId: 'saved-id', createdAt: '2026-01-15', preview: true }, {}, {}, fetcher)
    expect(fetcher).toHaveBeenCalledWith(expect.objectContaining({ url: '/wheel/saved-id/pdf' }))
    expect(result).toEqual({ data: { url: 'blob:preview' } })
    expect(click).not.toHaveBeenCalled()
  })
})
