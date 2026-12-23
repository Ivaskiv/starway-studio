import { afterEach, expect, it, vi } from 'vitest'
import { changedDeadline, deadlineFields } from '@/features/microTask/components/TaskDeadlineFields'

afterEach(() => vi.useRealTimers())
it('round trips Kyiv dates and rejects missing and nonexistent local times', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))
  expect(deadlineFields('2027-03-28T20:59:00Z')).toEqual({ date: '2027-03-28', time: '23:59' })
  expect(changedDeadline({ date: '2027-03-29', time: '00:00' })).toBe('2027-03-28T21:00:00.000Z')
  expect(changedDeadline({ date: '2027-03-28', time: '23:59' })).toBe('2027-03-28T20:59:00.000Z')
  expect(() => changedDeadline({ date: '2027-03-28', time: '03:30' })).toThrow()
  expect(() => changedDeadline({ date: '', time: '23:59' }, '2027-03-28T20:59:00Z')).toThrow()
  expect(changedDeadline({ date: '2027-03-28', time: '23:59' }, '2027-03-28T20:59:59.999Z')).toBeUndefined()
})
