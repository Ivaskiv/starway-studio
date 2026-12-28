import { describe, expect, it } from 'vitest'
import { PATH_TEXT, fullDaysWord } from './pathContent'

describe('Ukrainian plural of «повний день»', () => {
  it.each([
    [1, 'повний день'], [2, 'повних дні'], [3, 'повних дні'], [4, 'повних дні'], [5, 'повних днів'],
    [10, 'повних днів'], [11, 'повних днів'], [12, 'повних днів'], [14, 'повних днів'], [21, 'повний день'], [22, 'повних дні'], [25, 'повних днів'],
  ])('%i → %s', (count, word) => {
    expect(fullDaysWord(count)).toBe(word)
  })

  it('builds the sentence', () => {
    expect(PATH_TEXT.approxDays(10)).toBe('Це приблизно 10 повних днів.')
    expect(PATH_TEXT.approxDays(3)).toBe('Це приблизно 3 повних дні.')
    expect(PATH_TEXT.approxDays(1)).toBe('Це приблизно 1 повний день.')
  })
})
