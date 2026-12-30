import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  findUnique: vi.fn(),
  upsert: vi.fn(),
  findMany: vi.fn(),
}))

vi.mock('../../../../src/db/client.js', () => ({ prisma: { guideProgress: db } }))

import {
  parseGuideProgressInput,
  resolveGuideState,
  saveGuideProgress,
} from '../../../../src/modules/guide/guide.service.js'

describe('guide progress input', () => {
  it('accepts a valid state and defaults step to 0', () => {
    expect(parseGuideProgressInput('welcome', { state: 'OPEN' })).toEqual({ excursion: 'welcome', state: 'OPEN', step: 0 })
  })

  it('rejects unknown state, bad excursion key and out-of-range step', () => {
    expect(parseGuideProgressInput('welcome', { state: 'WHATEVER' })).toBeNull()
    expect(parseGuideProgressInput('Bad Key!', { state: 'OPEN' })).toBeNull()
    expect(parseGuideProgressInput('welcome', { state: 'OPEN', step: -1 })).toBeNull()
    expect(parseGuideProgressInput('welcome', { state: 'OPEN', step: 1.5 })).toBeNull()
    expect(parseGuideProgressInput('welcome', null)).toBeNull()
  })

  it('keeps DONE final and lets a dismissed hint be reopened', () => {
    expect(resolveGuideState('DONE', 'OPEN')).toBe('DONE')
    expect(resolveGuideState('DISMISSED', 'OPEN')).toBe('OPEN')
    expect(resolveGuideState(null, 'OFFERED')).toBe('OFFERED')
  })
})

describe('saveGuideProgress', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.upsert.mockImplementation(async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => ({
      excursion: create.excursion,
      ...update,
    }))
  })

  it('upserts one row per user and excursion and stamps closedAt on dismiss', async () => {
    db.findUnique.mockResolvedValue(null)
    const result = await saveGuideProgress('u1', { excursion: 'welcome', state: 'DISMISSED', step: 2 })
    expect(db.upsert.mock.calls[0][0].where).toEqual({ userId_excursion: { userId: 'u1', excursion: 'welcome' } })
    expect(result.state).toBe('DISMISSED')
    expect(result.closedAt).not.toBeNull()
  })

  it('does not reopen a finished excursion and clears closedAt when reopened from dismissed', async () => {
    db.findUnique.mockResolvedValue({ state: 'DONE', step: 5 })
    expect((await saveGuideProgress('u1', { excursion: 'welcome', state: 'OPEN', step: 1 })).state).toBe('DONE')
    db.findUnique.mockResolvedValue({ state: 'DISMISSED', step: 2 })
    const reopened = await saveGuideProgress('u1', { excursion: 'welcome', state: 'OPEN', step: 2 })
    expect(reopened.state).toBe('OPEN')
    expect(reopened.closedAt).toBeNull()
  })
})
