import { useState } from 'react'

import { useSaveWheelFocusMutation } from '@/features/wheel/services/wheel.api'
import { WHEEL_CATEGORIES, type WheelAssessment, type WheelSphereId } from '@/features/wheel/types/wheel.types'

type Props = {
  userId: string
  wheel: WheelAssessment
  onSelectWheel: (wheelId: string) => void
  selectFailed: boolean
  onOpenMap: () => void
}

const CARD = 'min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4'
const formatDate = (value: string) => new Date(value).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
const formatScore = (value: number | null) => value === null ? 'немає' : value.toLocaleString('uk-UA')
const formatChange = (value: number | null) => {
  if (value === null) return 'не порівнюється'
  return value === 0 ? 'без змін' : `${value > 0 ? '+' : '−'}${formatScore(Math.abs(value))}`
}

/** Dates, the reading of the scores, the comparison with the previous wheel and the choice of focus. Working texts. */
export function WheelAnalysisCard({ userId, wheel, onSelectWheel, selectFailed, onOpenMap }: Props) {
  const [saveFocus, { isLoading }] = useSaveWheelFocusMutation()
  const [focus, setFocus] = useState<WheelSphereId | null>(wheel.focusSphere ?? null)
  const [focusFailed, setFocusFailed] = useState(false)
  const history = wheel.history ?? []
  const isLatest = !history.length || history[0].id === wheel.id
  if (!wheel.analysis?.length) return null

  const chooseFocus = async (sphere: WheelSphereId) => {
    if (isLoading || sphere === focus) return
    const before = focus
    setFocus(sphere)
    setFocusFailed(false)
    try {
      await saveFocus({ userId, wheelId: wheel.id, sphere }).unwrap()
    } catch {
      setFocus(before)
      setFocusFailed(true)
    }
  }

  return (
    <section aria-labelledby="wheel-analysis-title" className="mt-5 min-w-0 space-y-3">
      <h2 id="wheel-analysis-title" className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">АНАЛІЗ КОЛЕСА</h2>
      {history.length > 1 && (
        <label className="block text-sm text-[var(--text-secondary)]">Дата проходження
          <select value={wheel.id} onChange={event => onSelectWheel(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 text-sm text-[var(--text-primary)]">
            {history.map(item => <option key={item.id} value={item.id}>{formatDate(item.createdAt)}</option>)}
          </select>
        </label>
      )}
      {selectFailed && <p role="alert" className="text-sm text-[var(--text-secondary)]">Не вдалося відкрити це колесо. Показуємо останнє.</p>}

      <dl className="space-y-3">
        {wheel.analysis.map(part => (
          <div key={part.title} className={CARD}>
            <dt className="text-sm font-semibold text-[var(--text-primary)]">{part.title}</dt>
            <dd className="mt-1 break-words text-sm leading-relaxed text-[var(--text-secondary)]">{part.text}</dd>
            {part.question && <dd className="mt-3 break-words text-sm leading-relaxed text-[rgb(var(--accent-soft-rgb))]">{part.question}</dd>}
          </div>
        ))}
      </dl>

      {wheel.comparison === null && (
        <div className={CARD}>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Порівняння</h3>
          <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">Це твоє перше колесо. Порівняння з’явиться після наступного проходження.</p>
        </div>
      )}
      {wheel.comparison && (
        <div className={CARD}>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Порівняння з колесом від {formatDate(wheel.comparison.previousCreatedAt)}</h3>
          <table className="mt-3 w-full table-fixed text-sm text-[var(--text-secondary)]">
            <thead className="text-xs text-[var(--text-muted)]"><tr><th scope="col" className="w-[38%] pb-2 text-left font-normal">Сфера</th><th scope="col" className="pb-2 text-right font-normal">Було</th><th scope="col" className="pb-2 text-right font-normal">Стало</th><th scope="col" className="w-[26%] pb-2 text-right font-normal">Різниця</th></tr></thead>
            <tbody>
              {wheel.comparison.rows.map(row => (
                <tr key={row.categoryId} data-wheel-change={row.categoryId} className="border-t border-[var(--border)]">
                  <th scope="row" className="break-words py-2 text-left font-normal text-[var(--text-primary)]">{WHEEL_CATEGORIES.find(({ id }) => id === row.categoryId)?.nameUk}</th>
                  <td className="py-2 text-right tabular-nums">{formatScore(row.before)}</td>
                  <td className="py-2 text-right tabular-nums">{formatScore(row.after)}</td>
                  <td className="py-2 text-right tabular-nums text-[var(--text-primary)]">{formatChange(row.change)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isLatest ? (
        <div className={CARD}>
          <h3 id="wheel-focus-title" className="text-sm font-semibold text-[var(--text-primary)]">Мій фокус</h3>
          <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">Обери сферу, яка зараз важлива для тебе. Це не обов’язково найнижча оцінка.</p>
          <div role="group" aria-labelledby="wheel-focus-title" className="mt-3 grid grid-cols-2 gap-2">
            {WHEEL_CATEGORIES.map(({ id, nameUk }) => (
              <button key={id} type="button" aria-pressed={focus === id} disabled={isLoading} onClick={() => void chooseFocus(id)} className={`min-h-11 min-w-0 rounded-xl border px-3 py-2 text-sm ${focus === id ? 'border-[rgb(var(--accent-soft-rgb))] bg-[rgba(var(--accent-rgb),0.18)] font-semibold text-[var(--text-primary)]' : 'border-[var(--border)] text-[var(--text-secondary)]'}`}>{nameUk}</button>
            ))}
          </div>
          {focusFailed && <p role="alert" className="mt-3 text-sm text-[var(--text-secondary)]">Вибір не зберігся. Спробуй ще раз.</p>}
          <button type="button" disabled={!focus || isLoading} onClick={onOpenMap} className="hero-cta-primary mt-4 min-h-11 w-full rounded-xl px-4 text-sm font-semibold disabled:opacity-60">ПЕРЕЙТИ ДО КАРТИ ЦІЛЕЙ</button>
        </div>
      ) : focus && (
        <div className={CARD}>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Фокус, обраний тоді</h3>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{WHEEL_CATEGORIES.find(({ id }) => id === focus)?.nameUk}</p>
        </div>
      )}
    </section>
  )
}
