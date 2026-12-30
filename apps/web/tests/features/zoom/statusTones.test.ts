import { describe, expect, it } from 'vitest'

import { STATUS_ICONS } from '@/features/zoom/components/calendar/StatusIcon'
import { STATUS_TONES } from '@/features/zoom/components/calendar/statusTones'
import { getDailySessionState, getUserDayIndicatorTone } from '@/features/zoom/components/calendar/userSessionPresentation'

const base = { completed: false, hasAnswers: false, dayKey: '2026-12-30', todayKey: '2026-12-30', time: '09:00', nowTime: '10:00' }

describe('status colours', () => {
  it('waiting is yellow, done is green, ahead is blue, missed is grey, cancelled is red', () => {
    expect(STATUS_ICONS['Очікує відповіді'].tone).toBe('text-amber-300')
    expect(STATUS_ICONS['У процесі'].tone).toBe('text-amber-300')
    expect(STATUS_ICONS['Активне'].tone).toBe('text-amber-300')
    expect(STATUS_ICONS['Виконано'].tone).toBe('text-emerald-300')
    expect(STATUS_ICONS['Заплановано'].tone).toBe('text-sky-300')
    expect(STATUS_ICONS['Пропущено'].tone).toBe('text-slate-400')
    expect(STATUS_ICONS['Прострочено'].tone).toBe('text-rose-300')
  })

  it('daily session waits for answers once its time has come', () => {
    expect(getDailySessionState(base)).toMatchObject({ label: 'Очікує відповіді', tone: STATUS_TONES.awaiting })
    expect(getDailySessionState({ ...base, hasAnswers: true }).label).toBe('У процесі')
    expect(getDailySessionState({ ...base, completed: true })).toMatchObject({ label: 'Виконано', tone: STATUS_TONES.done })
  })

  it('daily session is planned before its time or on a later day and missed on a past day', () => {
    expect(getDailySessionState({ ...base, nowTime: '08:00' }).label).toBe('Заплановано')
    expect(getDailySessionState({ ...base, dayKey: '2026-12-31' }).label).toBe('Заплановано')
    expect(getDailySessionState({ ...base, dayKey: '2026-12-29' }).label).toBe('Пропущено')
  })

  it('day dot is yellow while a request waits and red once it is rejected', () => {
    const session = (commerceStatus: string) => [{ commerceStatus }] as never
    expect(getUserDayIndicatorTone(session('REQUESTED'))).toBe(STATUS_TONES.awaiting.dot)
    expect(getUserDayIndicatorTone(session('REJECTED'))).toBe(STATUS_TONES.failed.dot)
  })
})
