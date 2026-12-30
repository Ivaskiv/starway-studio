import { describe, expect, it } from 'vitest'

import { resolveGuideHintSave } from '@/features/guide/guideHintState'

describe('guide hint state', () => {
  it('stores OPEN on open and DISMISSED on close', () => {
    expect(resolveGuideHintSave(undefined, true)).toBe('OPEN')
    expect(resolveGuideHintSave('OPEN', false)).toBe('DISMISSED')
  })

  it('can be reopened after being dismissed', () => {
    expect(resolveGuideHintSave('DISMISSED', true)).toBe('OPEN')
  })

  it('does not write the same state twice and never touches a finished excursion', () => {
    expect(resolveGuideHintSave('OPEN', true)).toBeNull()
    expect(resolveGuideHintSave('DISMISSED', false)).toBeNull()
    expect(resolveGuideHintSave('DONE', true)).toBeNull()
  })
})
