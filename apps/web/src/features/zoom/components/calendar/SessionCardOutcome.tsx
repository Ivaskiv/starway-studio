
import type { SessionCardCtx } from './useSessionCard'

export function SessionCardOutcome({ ctx }: { ctx: SessionCardCtx }) {
  const { handleSelfReportedAttendanceChange, hasCompletionOutcome, isCompletedCoachGroupPractice, isCompletedUserGroupPractice, outcomeTopic, savingSelfReportedAttendance, selfReportedAttended, selfReportedError, selfReportedSaved, session, summary } = ctx
  return (
    <>
      {isCompletedCoachGroupPractice && hasCompletionOutcome && (
        <div className="mb-3 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.06] px-3 py-3 text-[12px] leading-snug text-white/70">
          {session.actualAttendeeCount !== undefined && (
            <section>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">УЧАСНИКИ</p>
              <p className="mt-1 text-white/90">{session.actualAttendeeCount} були присутні</p>
            </section>
          )}
          {session.outcomeTopic && (
            <section className={session.actualAttendeeCount !== undefined ? 'mt-3' : ''}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">ТЕМА</p>
              <p className="mt-1 text-white/90">{session.outcomeTopic}</p>
            </section>
          )}
          {session.summary && (
            <section className={(session.actualAttendeeCount !== undefined || session.outcomeTopic) ? 'mt-3' : ''}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">ПІДСУМОК</p>
              <p className="mt-1 text-white/90">{session.summary}</p>
            </section>
          )}
          {session.recordingUrl && session.canViewRecording && (
            <a
              href={session.recordingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex rounded-lg border border-sky-300/25 bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-100 transition hover:bg-sky-500/25"
            >
              Відкрити запис
            </a>
          )}
        </div>
      )}

      {isCompletedUserGroupPractice && (
        <div className="mb-3 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.06] px-3 py-3 text-[12px] leading-snug text-white/70">
          <p className="font-semibold text-emerald-200">Практика завершена</p>
          {session.isMyAttendanceConfirmed && (
            <p className="mt-1">Твоя присутність підтверджена</p>
          )}
          {session.canSelfReportAttendance && (
            <section className="mt-3 border-t border-emerald-300/15 pt-3">
              <label className="flex cursor-pointer items-center gap-2 text-white/90">
                <input
                  type="checkbox"
                  checked={selfReportedAttended}
                  disabled={savingSelfReportedAttendance}
                  onChange={(event) => void handleSelfReportedAttendanceChange(event.target.checked)}
                  className="h-4 w-4 rounded border-white/35 bg-[#0b1424] text-emerald-400 focus:ring-emerald-300"
                />
                <span className="font-semibold">ПІДТВЕРДЖУЮ СВОЮ УЧАСТЬ У ПРАКТИЦІ</span>
              </label>
              {savingSelfReportedAttendance && <p className="mt-1 text-white/55">Зберігаємо…</p>}
              {selfReportedError && <p role="alert" className="mt-1 text-red-200">{selfReportedError}</p>}
              {selfReportedSaved && !savingSelfReportedAttendance && !selfReportedError && (
                <p role="status" className="mt-1 text-emerald-200">Збережено</p>
              )}
            </section>
          )}
          {session.actualAttendeeCount !== undefined && (
            <section className="mt-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">УЧАСНИКИ</p>
              <p className="mt-1 text-white/90">{session.actualAttendeeCount} були присутні</p>
            </section>
          )}
          {session.outcomeTopic && (
            <section className="mt-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">ТЕМА</p>
              <p className="mt-1 text-white/90">{session.outcomeTopic}</p>
            </section>
          )}
          {session.summary && (
            <section className="mt-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">ПІДСУМОК</p>
              <p className="mt-1 text-white/90">{session.summary}</p>
            </section>
          )}
          {session.recordingUrl && session.canViewRecording && (
            <a
              href={session.recordingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex rounded-lg border border-sky-300/25 bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-100 transition hover:bg-sky-500/25"
            >
              Відкрити запис
            </a>
          )}
        </div>
      )}

      {!isCompletedCoachGroupPractice && hasCompletionOutcome && (
        <div className="mb-3 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.06] px-3 py-2 text-[12px] leading-snug text-white/70">
          <p className="font-semibold text-emerald-200">ЗАВЕРШЕНО</p>
          {session.actualAttendeeCount !== undefined && (
            <p className="mt-1">{session.actualAttendeeCount} були присутні</p>
          )}
          {session.outcomeTopic && <p className="mt-1">Тема: {session.outcomeTopic}</p>}
          {session.summary && <p className="mt-1">Підсумок: {session.summary}</p>}
          {session.recordingUrl && session.canViewRecording && (
            <a
              href={session.recordingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex rounded-lg border border-sky-300/25 bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-100 transition hover:bg-sky-500/25"
            >
              Відкрити запис
            </a>
          )}
        </div>
      )}
    </>
  )
}
