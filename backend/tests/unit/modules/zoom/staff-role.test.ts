import { expect, it } from 'vitest'
import { resolveStaffRole } from '@/modules/zoom/shared/zoom.staff-role.ts'

it('keeps coach rights when the stored active role is the default USER', () => {
  expect(resolveStaffRole({ role: 'SUPERADMIN', activeRole: 'USER' })).toBe('SUPERADMIN')
  expect(resolveStaffRole({ role: 'EXPERT', activeRole: null })).toBe('EXPERT')
  expect(resolveStaffRole({ role: 'SUPERADMIN', activeRole: 'EXPERT' })).toBe('SUPERADMIN')
})

it('gives a client nothing', () => {
  expect(resolveStaffRole({ role: 'USER', activeRole: 'USER' })).toBeNull()
  expect(resolveStaffRole(undefined)).toBeNull()
})
