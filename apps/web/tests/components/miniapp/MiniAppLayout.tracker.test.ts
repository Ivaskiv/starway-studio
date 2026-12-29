// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/auth/hooks/useSystemState', () => ({
  useSystemState: () => ({ getModuleAccess: () => ({ isLocked: false }) }),
}))

vi.mock('@/layout/DashboardSideRails', () => ({
  default: () => null,
}))
import {
  resolveUserStartRoute,
  resolveUserTabRoute,
} from '@/components/miniapp/MiniAppLayout'

describe('MiniAppLayout tracker navigation', () => {
  it('keeps the canonical tracker route for an authenticated user without Focus/core access', () => {
    expect(resolveUserTabRoute('tracker', false)).toBe('/miniapp/tracker')
  })

  it('keeps the same tracker route when Focus/core access is active', () => {
    expect(resolveUserTabRoute('tracker', true)).toBe('/miniapp/tracker')
  })

  it('maps startapp=tracker to the canonical tracker independently of core access', () => {
    expect(resolveUserStartRoute('/miniapp/tracker', false)).toBe('/miniapp/tracker')
    expect(resolveUserStartRoute('/miniapp/tracker', true)).toBe('/miniapp/tracker')
  })

  it('routes the USER Profile tab to the current profile screen rather than the legacy Zoom more panel', () => {
    expect(resolveUserTabRoute('profile', false)).toBe('/miniapp/profile')
    expect(resolveUserStartRoute('/miniapp/profile?panel=journey', false)).toBe(
      '/miniapp/profile?panel=journey',
    )
  })

  it('preserves the existing Calendar and Materials routes', () => {
    expect(resolveUserTabRoute('home', false)).toBe('/miniapp/zoom-calendar?zoomRole=user')
    expect(resolveUserTabRoute('library', false)).toBe(
      '/miniapp/zoom-calendar?zoomRole=user&panel=materials',
    )
  })
})
