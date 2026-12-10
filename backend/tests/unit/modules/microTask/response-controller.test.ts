import { beforeEach, describe, expect, it, vi } from 'vitest'
const svc = vi.hoisted(() => ({ createResponse: vi.fn(), getResponsesByUser: vi.fn(), completeResponse: vi.fn() }))
vi.mock('../../../../src/modules/microTask/service.js', () => svc)
vi.mock('../../../../src/modules/microTask/engine.js', () => ({ microTaskEngine: {} }))
import { createResponseHandler, getResponses, completeResponseHandler } from '../../../../src/modules/microTask/controller.ts'

function response() {
  const res = { status: vi.fn(), json: vi.fn() }
  res.status.mockReturnValue(res)
  return res
}
beforeEach(() => vi.clearAllMocks())
describe('response ownership at HTTP boundary', () => {
  it('rejects unauthenticated writes', async () => {
    const res = response()
    await createResponseHandler({ body: { microTaskId: 'task', reflection: 'text' } } as never, res as never)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(svc.createResponse).not.toHaveBeenCalled()
  })
  it('takes ownership only from the authenticated session', async () => {
    const res = response(); svc.createResponse.mockResolvedValue({ id: 'response' })
    await createResponseHandler({ user: { id: 'owner' }, body: { userId: 'other', microTaskId: 'task', reflection: 'text' } } as never, res as never)
    expect(svc.createResponse).toHaveBeenCalledWith({ userId: 'owner', microTaskId: 'task', reflection: 'text', completed: undefined, allowAnalysis: undefined })
  })
  it('rejects attempts to list a different user and scopes completion', async () => {
    const res = response()
    await getResponses({ user: { id: 'owner' }, params: { userId: 'other' } } as never, res as never)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(svc.getResponsesByUser).not.toHaveBeenCalled()
    svc.completeResponse.mockResolvedValue(null)
    await completeResponseHandler({ user: { id: 'owner' }, params: { responseId: 'other' }, body: {} } as never, res as never)
    expect(svc.completeResponse).toHaveBeenCalledWith('other', 'owner', undefined, undefined)
    expect(res.status).toHaveBeenLastCalledWith(404)
  })
})
