// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import reducer, { syncFromStorage } from '@/features/auth/services/auth.slice'

const user = {
  id: 'user-test',
  role: 'USER',
}

describe('Cross-tab session synchronization', () => {
  beforeEach(() => localStorage.clear())

  afterEach(() => vi.restoreAllMocks())

  it('adopts stored credentials without rewriting storage', () => {
    localStorage.setItem('starway_access_token', 'updated-token')
    localStorage.setItem('starway_auth_user', JSON.stringify(user))

    const write = vi.spyOn(Storage.prototype, 'setItem')

    const state = reducer(undefined, syncFromStorage())

    expect(state.accessToken).toBe('updated-token')
    expect(state.status).toBe('authenticated')
    expect(state.user?.id).toBe(user.id)
    expect(write).not.toHaveBeenCalled()
  })

  it('adopts logout without rewriting storage', () => {
    localStorage.setItem('starway_access_token', 'initial-token')
    localStorage.setItem('starway_auth_user', JSON.stringify(user))

    const authenticated = reducer(undefined, syncFromStorage())

    localStorage.clear()

    const remove = vi.spyOn(Storage.prototype, 'removeItem')
    const write = vi.spyOn(Storage.prototype, 'setItem')

    const state = reducer(authenticated, syncFromStorage())

    expect(state.status).toBe('guest')
    expect(state.user).toBeNull()
    expect(state.accessToken).toBeNull()
    expect(remove).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
  })

  it('does not log out during a partial storage update', () => {
    localStorage.setItem('starway_access_token', 'initial-token')
    localStorage.setItem('starway_auth_user', JSON.stringify(user))

    const authenticated = reducer(undefined, syncFromStorage())

    localStorage.removeItem('starway_access_token')

    expect(reducer(authenticated, syncFromStorage())).toEqual(authenticated)
  })
})
