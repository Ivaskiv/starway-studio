
import type { SessionCardCtx } from './useSessionCard'

export function SessionCardCompletionForm({ ctx }: { ctx: SessionCardCtx }) {
  const { actualParticipantUserIds, attendeeCount, canComplete, canLoadCompletionDraft, completing, completionDraftFailed, completionDraftMessage, completionOpen, handleComplete, handleLoadCompletionDraft, isGroupPractice, loadingCompletionDraft, maxSlots, outcomeTopic, recordingRef, session, setActualParticipantUserIds, setAttendeeCount, setCompletionOpen, setOutcomeTopic, setRecordingRef, setSummary, summary, userId } = ctx
  return (
    <>
      {canComplete && (
        <div className="mb-3">
          {!completionOpen ? (
            <button
              type="button"
              onClick={() => setCompletionOpen(true)}
              className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold text-emerald-100 transition hover:bg-emerald-500/18"
            >
              Завершити сесію
            </button>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="grid gap-3">
                {session.attendees && session.attendees.length > 0 && (
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/45">Фактичні присутні</p>
                    <div className="grid gap-2">
                      {session.attendees.map((attendee) => {
                        const checked = actualParticipantUserIds.includes(attendee.userId);
                        return (
                          <label key={attendee.userId} className="flex items-center gap-2 text-[12px] text-white/70">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(event) => {
                                setActualParticipantUserIds((current) => event.target.checked
                                  ? [...new Set([...current, attendee.userId])]
                                  : current.filter((userIdValue) => userIdValue !== attendee.userId));
                              }}
                            />
                            <span>{attendee.name ?? attendee.userId}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLoadCompletionDraft()}
                    disabled={!canLoadCompletionDraft || loadingCompletionDraft}
                    className="rounded-lg border border-sky-300/25 bg-sky-500/14 px-3 py-2 text-[12px] font-semibold text-sky-100 transition hover:bg-sky-500/24 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {loadingCompletionDraft ? 'Обробляємо запис...' : completionDraftFailed ? 'Повторити' : 'Заповнити з запису'}
                  </button>
                  {completionDraftMessage && (
                    <p className="text-[11px] text-white/50">{completionDraftMessage}</p>
                  )}
                  {!canLoadCompletionDraft && (
                    <p className="text-[11px] text-white/50">Запис ще не готовий.</p>
                  )}
                </div>
                <label className="grid gap-1 text-[12px] text-white/60">
                  Фактично були присутні
                  {!attendeeCount.trim() && <span>НЕ ПІДТВЕРДЖЕНО</span>}
                  <input
                    type="number"
                    min="0"
                    max={isGroupPractice ? maxSlots : undefined}
                    step={1}
                    value={attendeeCount}
                    onChange={(event) => setAttendeeCount(event.target.value)}
                    className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white outline-none"
                  />
                </label>
                <label className="grid gap-1 text-[12px] text-white/60">
                  Тема / що обговорювали
                  <input
                    value={outcomeTopic}
                    onChange={(event) => setOutcomeTopic(event.target.value)}
                    className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white outline-none"
                  />
                </label>
                <label className="grid gap-1 text-[12px] text-white/60">
                  Короткий підсумок
                  <textarea
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                    className="min-h-20 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white outline-none"
                  />
                </label>
                <label className="grid gap-1 text-[12px] text-white/60">
                  Посилання на запис
                  <input
                    value={recordingRef}
                    onChange={(event) => setRecordingRef(event.target.value)}
                    className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white outline-none"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleComplete()}
                    disabled={completing}
                    className="rounded-lg border border-emerald-400/25 bg-emerald-500/14 px-3 py-2 text-[12px] font-semibold text-emerald-100 transition hover:bg-emerald-500/24 disabled:opacity-50"
                  >
                    {completing ? 'Збереження...' : 'Зберегти та завершити'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompletionOpen(false)}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[12px] text-white/60 transition hover:text-white"
                  >
                    Скасувати
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}

export function SessionCardFooter({ ctx }: { ctx: SessionCardCtx }) {
  const { canCancelCoachSession, canDeleteFreeIndividualSlot, isTerminalGroupPractice, linkActive, onCancel, onDeleteSlot, onEdit, session } = ctx
  return (
    <>
      {!isTerminalGroupPractice && (
        <div className="flex flex-wrap gap-2">
          {session.zoomLink ? (
            <a
              href={linkActive ? session.zoomLink : undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!linkActive}
              className={[
                'flex-1 text-center text-[13px] font-semibold py-2 rounded-lg border transition-all',
                linkActive
                  ? 'bg-[rgba(var(--accent-rgb),0.12)] border-[rgba(var(--accent-rgb),0.3)] text-[rgb(var(--accent-rgb))] hover:bg-[rgba(var(--accent-rgb),0.2)]'
                  : 'border-white/10 text-white/25 cursor-not-allowed pointer-events-none',
              ].join(' ')}
            >
              ▶ Zoom
            </a>
          ) : null}

          {canCancelCoachSession && (
            <>
              <button
                onClick={() => onEdit?.(session.id)}
                className="px-3 py-2 rounded-lg border border-white/10 bg-white/[0.04] text-[12px] text-white/60 hover:text-white/90 hover:bg-white/[0.08] transition-all"
              >
                Редагувати
              </button>
              <button
                onClick={() => onCancel?.(session.id)}
                className="px-3 py-2 rounded-lg border border-red-500/20 bg-red-500/[0.05] text-[12px] text-red-400/70 hover:bg-red-500/[0.1] transition-all"
              >
                СКАСУВАТИ СЕСІЮ
              </button>
            </>
          )}
          {canDeleteFreeIndividualSlot && (
            <button
              type="button"
              onClick={() => onDeleteSlot?.(session.id)}
              className="px-3 py-2 rounded-lg border border-rose-400/35 bg-rose-500/[0.08] text-[12px] font-semibold text-rose-100 hover:bg-rose-500/[0.16] transition-all"
            >
              ВИДАЛИТИ СЛОТ
            </button>
          )}
        </div>
      )}
    </>
  )
}
