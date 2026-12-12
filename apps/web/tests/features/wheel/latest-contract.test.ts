import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ endpoints: {} as Record<string, any> }))
vi.mock('@/services/api', () => ({ api: { injectEndpoints: ({ endpoints }: any) => { state.endpoints = endpoints({ query: (x: unknown) => x, mutation: (x: unknown) => x }); return {} } } }))

describe('latest Wheel DTO boundary', () => {
  const ids = ['finance', 'career', 'relationships', 'energy', 'freedom', 'mind', 'health', 'selfDevelopment']
  const run = async (response: unknown) => {
    await import('@/features/wheel/services/wheel.api')
    return state.endpoints.getLatestWheelAssessment.queryFn('owner', {}, {}, async () => response)
  }
  it('preserves all actual scores including zero', async () => {
    const scores = Object.fromEntries(ids.map((id, index) => [id, index]))
    const result = await run({ data: { wheel: { id: 'w', userId: 'owner', createdAt: '2026-01-01T00:00:00Z', scores } } })
    expect(result.data.scores.map((item: any) => item.score)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })
  it.each([{ finance: 4 }, Object.fromEntries(ids.map((id, i) => [id, i === 0 ? null : i])), Object.fromEntries(ids.map((id, i) => [id, i === 0 ? 11 : i]))])('rejects incomplete or invalid scores', async scores => {
    expect((await run({ data: { wheel: { scores } } })).error).toEqual(expect.objectContaining({ status: 'CUSTOM_ERROR' }))
  })
  it('distinguishes empty from a failed or malformed response', async () => {
    expect(await run({ data: { wheel: null } })).toEqual({ data: null })
    expect((await run({ error: { status: 404, data: {} } })).error.status).toBe(404)
    expect((await run({ error: { status: 500, data: {} } })).error.status).toBe(500)
    expect((await run({ data: {} })).error.status).toBe('CUSTOM_ERROR')
    expect((await run({ data: null })).error.status).toBe('CUSTOM_ERROR')
  })
  it('does not turn an invalid POST response into a saved assessment', async () => {
    await import('@/features/wheel/services/wheel.api')
    const transform = state.endpoints.createWheelAssessment.transformResponse
    expect(() => transform({ wheel: null })).toThrow('INVALID_WHEEL_RESPONSE')
    expect(() => transform({ wheel: { id: 'w', scores: { finance: 5 } } })).toThrow('INVALID_WHEEL_RESPONSE')
    const scores = Object.fromEntries(ids.map(id => [id, 5]))
    expect(transform({ wheel: { id: 'w', userId: 'owner', createdAt: '2026-01-01T00:00:00Z', scores } }).id).toBe('w')
  })
  it('uses the authenticated base query for the persisted Wheel PDF', async () => {
    await import('@/features/wheel/services/wheel.api')
    const fetchWithBQ = vi.fn(async () => ({ error: { status: 403, data: 'forbidden' } }))
    const result = await state.endpoints.downloadWheelPdf.queryFn({ wheelId: 'saved-id', createdAt: '2026-01-01T00:00:00Z' }, {}, {}, fetchWithBQ)
    expect(fetchWithBQ).toHaveBeenCalledWith(expect.objectContaining({ url: '/wheel/saved-id/pdf' }))
    expect(result.error.status).toBe(403)
  })
})
