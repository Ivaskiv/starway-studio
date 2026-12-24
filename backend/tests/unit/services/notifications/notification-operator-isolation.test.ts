import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ create: vi.fn(), execute: vi.fn(), process: vi.fn() }))
vi.mock('../../../../src/services/notifications/NotificationService.ts', () => ({ notificationService: { processJob: mocks.process } }))
vi.mock('../../../../src/services/notifications/services/NotificationJobService.ts', () => ({ notificationJobService: {} }))
vi.mock('../../../../src/services/notifications/repositories/NotificationJobRepository.ts', () => ({ notificationJobRepository: { createOperatorJobOnce: mocks.create, executeOperatorJob: mocks.execute } }))

const input = { job: { type: 'AI_REMINDER' as const, payload: {}, runAt: new Date(0) }, idempotencyKey: 'test-key', operatorConfirmed: true }
describe('isolated operator entrypoint', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.create.mockResolvedValue({ job: { id: 'job' }, created: true }); mocks.execute.mockResolvedValue('processed') })
  it('requires confirmation before creating anything', async () => {
    const { createAndProcessIsolatedNotificationForOperator } = await import('../../../../src/services/notifications/worker.ts')
    expect(await createAndProcessIsolatedNotificationForOperator({ ...input, operatorConfirmed: false })).toEqual({ status: 'confirmation_required' })
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('does not repeat an existing delivery unless explicitly retried', async () => {
    const { createAndProcessIsolatedNotificationForOperator } = await import('../../../../src/services/notifications/worker.ts')
    mocks.create.mockResolvedValue({ job: { id: 'job' }, created: false })
    expect(await createAndProcessIsolatedNotificationForOperator(input)).toEqual({ status: 'existing', jobId: 'job' })
    expect(mocks.execute).not.toHaveBeenCalled()
    mocks.execute.mockImplementation(async (_id, run) => { await run({ id: 'job' }); return 'processed' })
    expect(await createAndProcessIsolatedNotificationForOperator({ ...input, retryExisting: true })).toEqual({ status: 'processed', jobId: 'job' })
    expect(mocks.process).toHaveBeenCalledTimes(1)
  })
  it('reports an error without scheduling a general worker retry', async () => {
    const { createAndProcessIsolatedNotificationForOperator } = await import('../../../../src/services/notifications/worker.ts')
    mocks.execute.mockResolvedValue('failed')
    expect(await createAndProcessIsolatedNotificationForOperator(input)).toEqual({ status: 'failed', jobId: 'job' })
    expect(mocks.execute).toHaveBeenCalledTimes(1)
  })
})
