import type { WebMapGoal, WebMapSystem } from '@/features/web-map/services/web-map.api'
import { isWheelSphereId, WHEEL_CATEGORY_MAP } from '@/features/wheel/types/wheel.types'
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'

type VisionSystemGraphProps = {
  system: WebMapSystem | null | undefined
  goals: WebMapGoal[]
  showAll?: boolean
}

function pickGoalItems(system: WebMapSystem | null | undefined, goals: WebMapGoal[], showAll: boolean) {
  const items = system?.goals?.length ? system.goals : goals
  return showAll ? items : items.slice(0, 4)
}

export function VisionSystemGraph({ system, goals, showAll = false }: VisionSystemGraphProps) {
  const items = pickGoalItems(system, goals, showAll)
  const centerLabel = system?.identityStatement || system?.statement || 'Твоя система переходу'
  const DetailContainer = showAll ? 'details' : 'div'

  return (
    <div className={showAll ? 'min-w-0' : 'rounded-3xl border border-white/10 bg-white/[0.03] p-5'}>
      <div className={showAll ? 'flex flex-col items-center gap-2' : 'flex flex-col items-center gap-5'}>
        <div className="flex w-full justify-center">
          <div className={showAll ? 'w-full rounded-xl border border-blue-400/25 bg-blue-500/10 px-3 py-2 text-center' : 'max-w-[420px] rounded-3xl border border-blue-400/25 bg-blue-500/10 px-5 py-4 text-center'}>
            <p className="text-[10px] uppercase tracking-[0.18em] text-blue-200/75">{showAll ? 'МОЄ БАЧЕННЯ ЖИТТЯ' : 'Vision core'}</p>
            {showAll ? <details><summary className="cursor-pointer text-sm font-semibold text-white">Я · МОЄ БАЧЕННЯ</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm text-white">{centerLabel}</p></details> : <p className="mt-2 text-base font-semibold text-white">{centerLabel}</p>}
          </div>
        </div>

        <div className={showAll ? 'h-3 w-px bg-blue-400/60' : 'h-8 w-px bg-white/10'} />

        <div className={showAll ? 'grid w-full grid-cols-1 gap-2' : 'grid w-full gap-4 md:grid-cols-2 xl:grid-cols-4'}>
          {items.map((goal, index) => (
            <div key={`${goal.sphere}-${index}`} className={showAll ? 'min-w-0' : 'flex flex-col gap-3'}>
              {!showAll && <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-white/10" />
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-sm font-semibold text-white">
                  {index + 1}
                </div>
                <div className="h-px flex-1 bg-white/10" />
              </div>}

              <div className={showAll ? 'min-w-0 rounded-xl border border-blue-400/25 bg-blue-500/5 p-2' : 'rounded-3xl border border-white/10 bg-white/[0.03] p-4'}>
                <p className="text-[10px] uppercase tracking-[0.18em] text-white/40">{isWheelSphereId(goal.sphere) ? WHEEL_CATEGORY_MAP.get(goal.sphere)?.nameUk : 'Інша сфера'}</p>
                <h3 className={showAll ? 'mt-1 break-words text-xs font-semibold text-white' : 'mt-2 text-sm font-semibold text-white'}>{displayWebMapText(goal.title, goal.sphere)}</h3>
                <DetailContainer>
                {showAll && <summary className="mt-2 cursor-pointer text-xs text-[var(--text-secondary)]">Детальніше</summary>}
                <p className="mt-2 text-xs leading-5 text-white/62">
                  {goal.description ? displayWebMapText(goal.description, goal.sphere) : 'Системний вузол переходу'}
                </p>

                <div className="mt-4 space-y-3">
                  {goal.factors?.length ? (
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.18em] text-white/35">Фактори</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(showAll ? goal.factors : goal.factors.slice(0, 2)).map((item) => (
                          <span key={item} className="rounded-full border border-white/10 px-2 py-1 text-[11px] text-white/60">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {showAll && goal.resources?.length ? (
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.18em] text-white/35">Ресурси</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {goal.resources.map((item) => <span key={item} className="rounded-full border border-white/10 px-2 py-1 text-[11px] text-white/60">{item}</span>)}
                      </div>
                    </div>
                  ) : null}

                  {goal.constraints?.length ? (
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.18em] text-amber-300/65">Обмеження</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(showAll ? goal.constraints : goal.constraints.slice(0, 2)).map((item) => (
                          <span key={item} className="rounded-full border border-amber-400/20 px-2 py-1 text-[11px] text-amber-200/80">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {goal.solutions?.length ? (
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.18em] text-emerald-300/65">Рішення</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(showAll ? goal.solutions : goal.solutions.slice(0, 2)).map((item) => (
                          <span key={item} className="rounded-full border border-emerald-400/20 px-2 py-1 text-[11px] text-emerald-200/80">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                </DetailContainer>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
