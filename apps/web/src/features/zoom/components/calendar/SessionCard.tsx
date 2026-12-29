import { useEffect, useRef, useState } from 'react'
import { CommerceStatusLabel } from './CommerceStatusLabel'
import { useActivateFocusSimulationMutation, useGetFocusSimulationQuery } from '@/features/auth/services/accessApi'
import { openExternalPaymentUrl } from '@/features/subscription/utils/openExternalPaymentUrl'

import {
  useBookPrivateSlotMutation,
  useBookSlotMutation,
  useCancelZoomCommerceRequestMutation,
  useCancelPrivateBookingMutation,
  useCompleteZoomSessionMutation,
  useLazyGetZoomCompletionDraftQuery,
  useCreateSwapRequestMutation,
  useSaveSelfReportedAttendanceMutation,
  useUnbookSlotMutation,
} from '../../zoom.api'
import type {
  ZoomCalendarMode,
  ZoomCalendarSession,
  ZoomCompletionPayload,
} from '../../zoom.types'
import {
  formatUkrDate,
  getIndividualPresentation,
  getNormalizedSessionType,
  getRemainingLabel,
  getSessionBadgeClass,
  getSessionMeta,
  getUserZoomCommercePresentation,
  getZoomPaymentBadgeLabel,
  isBattleReviewSession,
  isGroupPracticeSession,
  isIndividualSession,
  isIntensiveSession,
  isPastDate,
  isPrivateSession,
  isZoomLinkActive,
  isUserCalendarSession,
  hasUserZoomCommitment,
  sessionStatusVariant,
} from '../../zoom.utils'
import { formatKyivTime, KYIV_TIME_LABEL } from '../../utils/zoomDateTime.utils'

import { BookingStatus } from './BookingStatus'
import { PRIMARY_BOOKING_BUTTON_CLASS } from './booking-ui'

type CompletionPayloadInput = {
  actualParticipantUserIds: string[]
  attendeeCount: string
  maxAttendeeCount?: number
  outcomeTopic: string
  summary: string
  recordingRef: string
}

export function buildZoomCompletionPayload({
  actualParticipantUserIds,
  attendeeCount,
  maxAttendeeCount,
  outcomeTopic,
  summary,
  recordingRef,
}: CompletionPayloadInput): ZoomCompletionPayload {
  const payload: ZoomCompletionPayload = {}

  if (actualParticipantUserIds.length > 0) {
    payload.actualParticipantUserIds = actualParticipantUserIds
  }

  const parsedCount = Number(attendeeCount)
  if (attendeeCount.trim() && Number.isFinite(parsedCount) && parsedCount >= 0) {
    const normalizedCount = Math.floor(parsedCount)
    payload.attendeeCount = maxAttendeeCount !== undefined
      ? Math.min(normalizedCount, maxAttendeeCount)
      : normalizedCount
  }

  if (outcomeTopic.trim()) payload.topic = outcomeTopic.trim()
  if (summary.trim()) payload.summary = summary.trim()
  if (recordingRef.trim()) payload.recordingRef = recordingRef.trim()

  return payload
}

function formatCompletedGroupPracticeDateTime(
  scheduledAt: string,
  durationMinutes?: number,
): string {
  const startLabel = formatUkrDate(scheduledAt).replace(', ', ' · ')
  if (!durationMinutes || durationMinutes <= 0) return startLabel

  const endTime = formatKyivTime(new Date(new Date(scheduledAt).getTime() + durationMinutes * 60_000))
  return `${startLabel}–${endTime}`
}

export function SessionCard({
  session,
  mode,
  userId,
  onClose,
  showCloseControl = true,
  onEdit,
  onCancel,
  onDeleteSlot,
  onRequestBooking,
  onFindAvailableSlots,
  hasFocusAccess,
  onRestrictedGroupAction,
  onAddToCalendar,
  initialCompletionOpen = false,
  initialCompletionDraft = false,
}: {
  session: ZoomCalendarSession;
  mode: ZoomCalendarMode;
  userId: string;
  onClose: () => void;
  showCloseControl?: boolean;
  onEdit?: (id: string) => void;
  onCancel?: (id: string) => void;
  onDeleteSlot?: (id: string) => void;
  onRequestBooking?: (session: ZoomCalendarSession) => void;
  onFindAvailableSlots?: () => void;
  hasFocusAccess?: boolean;
  onRestrictedGroupAction?: () => void;
  onAddToCalendar: (session: ZoomCalendarSession) => void;
  initialCompletionOpen?: boolean;
  initialCompletionDraft?: boolean;
}) {
  const linkActive = isZoomLinkActive(session.scheduledAt) && !!session.zoomLink;
  const { data: focusSimulation } = useGetFocusSimulationQuery(undefined, { skip: mode !== 'user' || !isGroupPracticeSession(session) || hasFocusAccess !== false });
  const [activateFocusSimulation, { isLoading: activatingSimulation, isError: simulationFailed }] = useActivateFocusSimulationMutation();
  const [bookSlot, { isLoading: booking }] = useBookSlotMutation();
  const [unbookSlot, { isLoading: unbooking }] = useUnbookSlotMutation();
  const [bookPrivateSlot, { isLoading: bookingPrivate }] = useBookPrivateSlotMutation();
  const [cancelPrivateBooking, { isLoading: cancelingPrivate }] = useCancelPrivateBookingMutation();
  const [cancelCommerceRequest, { isLoading: cancelingCommerceRequest }] = useCancelZoomCommerceRequestMutation();
  const [createSwapRequest, { isLoading: creatingSwap }] = useCreateSwapRequestMutation();
  const [completeZoomSession, { isLoading: completing }] = useCompleteZoomSessionMutation();
  const [loadCompletionDraft, { isFetching: loadingCompletionDraft }] = useLazyGetZoomCompletionDraftQuery();
  const [saveSelfReportedAttendance, { isLoading: savingSelfReportedAttendance }] = useSaveSelfReportedAttendanceMutation();
  const initialActualIds = session.attendees?.filter((attendee) => attendee.attended).map((attendee) => attendee.userId) ?? [];
  const autoDraftSession = useRef<string | null>(null);
  const [completionOpen, setCompletionOpen] = useState(initialCompletionOpen);
  const [actualParticipantUserIds, setActualParticipantUserIds] = useState<string[]>(initialActualIds);
  const [attendeeCount, setAttendeeCount] = useState(session.actualAttendeeCount != null
    ? String(session.actualAttendeeCount)
    : initialActualIds.length > 0 ? String(initialActualIds.length) : '');
  const [outcomeTopic, setOutcomeTopic] = useState(session.outcomeTopic ?? '');
  const [summary, setSummary] = useState(session.summary ?? '');
  const [recordingRef, setRecordingRef] = useState(session.recordingUrl ?? '');
  const [completionDraftMessage, setCompletionDraftMessage] = useState<string | null>(null);
  const [completionDraftFailed, setCompletionDraftFailed] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [selfReportedAttended, setSelfReportedAttended] = useState(session.selfReportedAttended === true);
  const [selfReportedSaved, setSelfReportedSaved] = useState(session.selfReportedAttended !== null && session.selfReportedAttended !== undefined);
  const [selfReportedError, setSelfReportedError] = useState<string | null>(null);

  useEffect(() => {
    setSelfReportedAttended(session.selfReportedAttended === true);
    setSelfReportedSaved(session.selfReportedAttended !== null && session.selfReportedAttended !== undefined);
    setSelfReportedError(null);
  }, [session.id, session.selfReportedAttended]);

  const maxSlots = (session.remainingSlots !== undefined && session.attendeesCount !== undefined)
    ? session.remainingSlots + session.attendeesCount
    : undefined;
  const isBattleReview = isBattleReviewSession(session);
  const isPrivate = isPrivateSession(session);
  const isGroupPractice = isGroupPracticeSession(session);
  const isTerminalGroupPractice = isGroupPractice
    && (session.status === 'COMPLETED' || session.status === 'CANCELLED');
  const isTerminalCoachGroupPractice = mode === 'coach' && isTerminalGroupPractice;
  const isCompletedGroupPractice = isGroupPractice && session.status === 'COMPLETED';
  const isCompletedCoachGroupPractice = isTerminalCoachGroupPractice
    && session.status === 'COMPLETED';
  const isIndividual = isIndividualSession(session);
  const isIntensive = isIntensiveSession(session);
  const individualPresentation = getIndividualPresentation(session);
  const isIndividualSlot = individualPresentation?.kind === 'INDIVIDUAL_SLOT'
    && !(mode === 'user' && hasUserZoomCommitment(session));
  const isExpiredIndividualSlot = individualPresentation?.state === 'INDIVIDUAL_SLOT_EXPIRED';
  const isCancelledIndividualSlot = individualPresentation?.state === 'INDIVIDUAL_SLOT_CANCELLED';
  const isCoachIndividualPresentation = mode === 'coach' && Boolean(individualPresentation);
  const individualParticipantName = session.participantNames?.find((name) => Boolean(name?.trim()))
    ?? session.attendees?.find((attendee) => Boolean(attendee.name?.trim()))?.name
  const statusVariant = sessionStatusVariant(session.battleStatus ?? session.status)
  const showsGroupCapacity = ['group_practice', 'group', 'intensive'].includes(getNormalizedSessionType(session))
  const coachStatusLabel = session.status === 'CANCELLED'
    ? 'СКАСОВАНО'
    : session.status === 'COMPLETED'
      ? 'ЗАВЕРШЕНО'
      : statusVariant.label

  const tooLateToUnbook = new Date(session.scheduledAt).getTime() - Date.now() < 24 * 60 * 60 * 1000;
  const canUnbook = session.isMyBooking
    && !tooLateToUnbook
    && session.status !== 'COMPLETED'
    && session.status !== 'CANCELLED'
    && (isPrivate || isIndividual || isGroupPractice);
  const canCancelCoachSession = mode === 'coach'
    && Boolean(session.canEdit)
    && !isPastDate(session.scheduledAt)
    && session.status !== 'COMPLETED'
    && session.status !== 'CANCELLED'
    && !isIndividualSlot;
  const canDeleteFreeIndividualSlot = mode === 'coach'
    && isIndividualSlot
    && session.isDisposableIndividualSlot === true
    && (session.status === 'SCHEDULED' || session.status === 'CANCELLED')
    && !session.commerceRequestId
  const canComplete = mode === 'coach' && !individualPresentation && Boolean(session.canEdit) && session.status !== 'COMPLETED' && session.status !== 'CANCELLED' && new Date(session.scheduledAt).getTime() <= Date.now();
  const isCompletedUserGroupPractice = mode === 'user' && isCompletedGroupPractice;
  const hasCompletionOutcome = !isIndividualSlot
    && !isCompletedUserGroupPractice
    && session.status === 'COMPLETED'
    && (session.actualAttendeeCount !== undefined || Boolean(session.summary) || Boolean(session.outcomeTopic) || Boolean(session.recordingUrl));
  const canLoadCompletionDraft = isGroupPractice || Boolean(session.recordingAvailable || session.recordingUrl || session.audioFileId);
  const commercePresentation = getUserZoomCommercePresentation(session);
  const paymentBadgeLabel = isIndividualSlot
    ? null
    : mode === 'user' && session.commerceStatus
    ? commercePresentation.label
    : session.commerceLabel ?? getZoomPaymentBadgeLabel(session);
  const hasCommerceState = !isIndividualSlot && Boolean(session.commerceLabel);
  const detailTypeBadge = isGroupPractice
    ? 'ГРУПОВА ПРАКТИКА'
    : mode === 'user' && (isIndividual || isPrivate)
    ? 'ІНДИВІДУАЛЬНА СЕСІЯ'
    : isCoachIndividualPresentation
    ? isIndividualSlot ? 'ІНДИВІДУАЛЬНИЙ СЛОТ' : 'ІНДИВІДУАЛЬНА'
    : getSessionMeta(session);
  const detailStatusBadge = isGroupPractice
    ? commercePresentation.label
    : mode === 'user' && (session.status === 'COMPLETED' || session.status === 'CANCELLED')
      ? coachStatusLabel
    : isCoachIndividualPresentation || isIndividualSlot
    ? individualPresentation?.statusLabel ?? coachStatusLabel
    : mode === 'user' && (isIndividual || isPrivate || isBattleReview)
      ? commercePresentation.label
      : coachStatusLabel;
  const detailTitle = isCoachIndividualPresentation
    ? individualPresentation?.title
    : isIndividualSlot
      ? individualPresentation?.title
      : session.topic;
  const isOccupiedForUser = session.slotStatus === 'booked' || (session.remainingSlots ?? 1) <= 0;
  const isPendingIndividualPayment =
    mode === 'user'
    && (isIndividual || isPrivate)
    && session.commerceStatus === 'APPROVED_PENDING_PAYMENT'
    && session.isMyPendingPayment === true
    && !isPastDate(session.scheduledAt)
    && session.status !== 'COMPLETED'
    && session.status !== 'CANCELLED'
    && Boolean(session.checkoutUrl);
  const isExpiredIndividualRequest =
    mode === 'user'
    && (isIndividual || isPrivate)
    && session.commerceStatus === 'EXPIRED'
    && session.status !== 'COMPLETED'
    && session.status !== 'CANCELLED';
  const canRepeatExpiredIndividualBooking = isExpiredIndividualRequest
    && !isPastDate(session.scheduledAt)
    && !isOccupiedForUser
    && (session.remainingSlots ?? 1) > 0;
  const isExpiredIndividualSlotUnavailable = isExpiredIndividualRequest
    && !canRepeatExpiredIndividualBooking;

  const pendingPaymentAmount = session.priceCents !== undefined
    ? `${new Intl.NumberFormat('uk-UA', {
        minimumFractionDigits: session.priceCents % 100 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(session.priceCents / 100)} ${session.currency === 'UAH' ? 'ГРН' : session.currency ?? 'EUR'}`
    : null;

  const pendingPaymentDeadlineLabel = session.paymentDeadline
    ? `${formatKyivTime(new Date(session.paymentDeadline))} (${KYIV_TIME_LABEL})`
    : null;

  useEffect(() => {
    if (initialCompletionOpen && canComplete) {
      setCompletionOpen(true);
    }
  }, [canComplete, initialCompletionOpen, session.id]);


  const handleLoadCompletionDraft = async () => {
    if (!canLoadCompletionDraft || loadingCompletionDraft) return;

    setCompletionDraftMessage(null);
    setCompletionDraftFailed(false);
    try {
      const draft = await loadCompletionDraft(session.id).unwrap();
      if (!draft.available) {
        setCompletionDraftMessage(
          draft.reason === 'transcript_missing'
            ? 'Обробляємо запис...'
            : draft.reason === 'recording_missing'
              ? 'Запис ще не готовий.'
              : 'AI draft недоступний для цієї сесії.',
        );
        return;
      }

      let applied = false;
      if (!outcomeTopic.trim() && draft.topic?.trim()) {
        setOutcomeTopic(draft.topic.trim());
        applied = true;
      }

      if (!recordingRef.trim() && draft.recordingUrl?.trim()) {
        setRecordingRef(draft.recordingUrl.trim());
        applied = true;
      }

      if (!summary.trim()) {
        const keyPoints = draft.keyPoints
          .map((point) => point.trim())
          .filter(Boolean);
        const nextSummary = [
          draft.summary?.trim() ?? '',
          keyPoints.length ? `Ключові пункти:\n${keyPoints.map((point) => `• ${point}`).join('\n')}` : '',
        ].filter(Boolean).join('\n\n');

        if (nextSummary) {
          setSummary(nextSummary);
          applied = true;
        }
      }

      setCompletionDraftMessage(
        applied
          ? 'AI draft заповнив порожні поля. Перевір і відредагуй перед збереженням.'
          : 'Поля вже заповнені вручну. AI draft не перезаписав їх.',
      );
    } catch {
      setCompletionDraftFailed(true);
      setCompletionDraftMessage('Не вдалося обробити запис');
    }
  };

  useEffect(() => {
    if (!initialCompletionDraft || !canComplete || !canLoadCompletionDraft || autoDraftSession.current === session.id) return;
    autoDraftSession.current = session.id;
    void handleLoadCompletionDraft();
  }, [initialCompletionDraft, canComplete, canLoadCompletionDraft, session.id]);

  const handleComplete = async () => {
    const payload = buildZoomCompletionPayload({
      actualParticipantUserIds,
      attendeeCount,
      maxAttendeeCount: isGroupPractice ? maxSlots : undefined,
      outcomeTopic,
      summary,
      recordingRef,
    });

    await completeZoomSession({ id: session.id, payload }).unwrap();
    setCompletionOpen(false);
  };

  const handleUnbook = async () => {
    if (!canUnbook) {
      return;
    }

    setCancelError(null);
    try {
      if (isPrivate || isIndividual) {
        await cancelPrivateBooking(session.id).unwrap();
        return;
      }

      if (isGroupPractice) {
        await unbookSlot(session.id).unwrap();
      }
    } catch {
      setCancelError('Не вдалося скасувати запис. Спробуй ще раз.');
    }
  };

  const handleCancelCommerceRequest = async () => {
    if (!session.commerceRequestId || cancelingCommerceRequest) return;
    setCancelError(null);
    try {
      await cancelCommerceRequest(session.commerceRequestId).unwrap();
      onClose();
    } catch {
      setCancelError('Не вдалося скасувати запит. Спробуй ще раз.');
    }
  };

  const handleSelfReportedAttendanceChange = async (attended: boolean) => {
    if (!session.canSelfReportAttendance || savingSelfReportedAttendance) return;

    setSelfReportedError(null);
    try {
      const result = await saveSelfReportedAttendance({ sessionId: session.id, attended }).unwrap();
      setSelfReportedAttended(result.selfReportedAttended === true);
      setSelfReportedSaved(true);
    } catch {
      setSelfReportedError('Не вдалося зберегти. Спробуй ще раз.');
    }
  };

  if (isPendingIndividualPayment) {
    return (
      <div className="rounded-2xl border border-amber-300/25 bg-[#0d1117] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.38)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-300">
              {commercePresentation.label}
            </p>
            <h3 className="mt-1 truncate text-[16px] font-semibold text-white">
              {session.topic || 'Zoom-сесія'}
            </h3>
            <p className="mt-1 text-[12px] text-white/55">
              {formatUkrDate(session.scheduledAt)}
              {session.durationMinutes ? ` · ${session.durationMinutes} хв` : ''}
            </p>
            {session.coach && <p className="mt-1 text-[12px] text-white/70">{session.coach.name}</p>}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-lg text-white/50 transition hover:text-white"
          >
            ×
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-400/[0.08] p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] font-semibold text-amber-200">
              Оплата
            </span>

            {pendingPaymentAmount && (
              <span className="text-[14px] font-bold text-white">
                {pendingPaymentAmount}
              </span>
            )}
          </div>

          <p className="mt-2 text-[12px] leading-relaxed text-white/70">
            Цей час тимчасово заброньований за тобою.
          </p>

          <p className="mt-1 text-[11px] leading-relaxed text-amber-100/75">
            Після цього бронювання автоматично скасується, а час стане доступним для інших.
          </p>

          {pendingPaymentDeadlineLabel && (
            <p className="mt-2 text-[11px] font-semibold text-amber-100">
              Заверши оплату до {pendingPaymentDeadlineLabel}.
            </p>
          )}
        </div>

        {session.goalText && (
          <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.1em] text-white/35">
              Твоє питання
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-white/70">
              {session.goalText}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => openExternalPaymentUrl(session.checkoutUrl!)}
          className={`mt-4 w-full text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
        >
          ОПЛАТИТИ
        </button>

        <button
          type="button"
          onClick={() => void handleCancelCommerceRequest()}
          disabled={cancelingCommerceRequest || !session.commerceRequestId}
          className="mt-2 w-full rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-[13px] font-semibold text-red-100 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {cancelingCommerceRequest ? 'СКАСОВУЄМО…' : 'СКАСУВАТИ ЗАПИТ'}
        </button>

        {cancelError && <p role="alert" className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-100">{cancelError}</p>}

        <p className="mt-2 text-center text-[10px] text-white/35">
          Zoom-посилання стане доступним після підтвердження оплати.
        </p>
      </div>
    );
  }

  if (mode === 'user' && !isUserCalendarSession(session)) return null;

  return (
    <div className={['mt-2 rounded-2xl border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]', statusVariant.surfaceClass].join(' ')}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${getSessionBadgeClass(session)}`}>
              {detailTypeBadge}
            </span>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${statusVariant.badgeClass}`}>
              {isGroupPractice ? detailStatusBadge : <CommerceStatusLabel label={detailStatusBadge} />}
            </span>
          </div>
          <h3 className={['mt-2 text-[15px] font-semibold leading-snug', statusVariant.textClass].join(' ')}>
            {detailTitle}
          </h3>
          <p className="text-[12px] text-white/50 mt-0.5">
            {isCompletedGroupPractice
              ? formatCompletedGroupPracticeDateTime(session.scheduledAt, session.durationMinutes)
              : formatUkrDate(session.scheduledAt)}
          </p>
          {mode === 'coach' && isGroupPracticeSession(session) && session.previousScheduledAt && (
            <div className="mt-1 text-[11px] font-semibold text-sky-200"><p>ПЕРЕНЕСЕНО · Було: {formatUkrDate(session.previousScheduledAt)}</p><p>Перенесено: {session.rescheduledAt ? formatUkrDate(session.rescheduledAt) : 'недоступно'}</p></div>
          )}
          {session.durationMinutes && !isCompletedGroupPractice && (
            <p className="text-[11px] text-white/30 mt-0.5">{session.durationMinutes} хв</p>
          )}
        </div>
        {showCloseControl && (
          <button
            onClick={onClose}
            className="text-white/30 hover:text-white/60 text-lg leading-none flex-shrink-0"
          >
            ×
          </button>
        )}
      </div>

      {mode === 'coach' && isGroupPracticeSession(session) && (
        <div className="mb-3 space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/75">
          <p className="font-semibold">Учасники</p>
          {session.attendees?.length ? session.attendees.map((attendee) => (
            <div key={attendee.userId}><p>{attendee.name?.trim() || 'Учасник'} · ЗАПИСАНИЙ</p><p>{attendee.question?.trim() || 'БЕЗ ПИТАННЯ'}</p></div>
          )) : <p>Немає записаних учасників</p>}
        </div>
      )}

      {mode === 'coach' && (
        <div className="mb-3 flex flex-wrap gap-2">
          {(isIndividual || isPrivate) && !isIndividualSlot && individualParticipantName && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/50">
              Учасник: {individualParticipantName}
            </span>
          )}
          {showsGroupCapacity && !isTerminalCoachGroupPractice && session.attendeesCount !== undefined && maxSlots !== undefined && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/50">
              {session.attendeesCount} / {maxSlots} заброньовано
            </span>
          )}
          {paymentBadgeLabel && !isTerminalCoachGroupPractice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/70">
              <CommerceStatusLabel label={paymentBadgeLabel} />
            </span>
          )}
          {individualPresentation?.kind === 'INDIVIDUAL_SESSION' && session.commerceStatus === 'PAID' && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-200">
              Оплата: Оплачено
            </span>
          )}
          {individualPresentation?.kind === 'INDIVIDUAL_SESSION' && session.zoomLink && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-100">
              Zoom: Посилання готове
            </span>
          )}
          {session.notifiedAt24h && !isTerminalCoachGroupPractice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-400/80">
              ✓ 24h надіслано
            </span>
          )}
          {session.notifiedAt2h && !isTerminalCoachGroupPractice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-400/80">
              ✓ 2h надіслано
            </span>
          )}
        </div>
      )}

      {mode === 'user' && session.goalText && (
        <p className="text-[12px] text-white/60 bg-white/[0.03] rounded-lg px-3 py-2 mb-3">
          {session.goalText}
        </p>
      )}

      {mode === 'user' && (isIndividual || isPrivate) && commercePresentation.detail && (
        <div className="mb-3 rounded-xl border border-sky-300/20 bg-sky-500/[0.08] px-3 py-2 text-[12px] leading-snug text-sky-100">
          {commercePresentation.detail}
        </div>
      )}

      {isExpiredIndividualSlotUnavailable && (
        <div className="mb-3 rounded-xl border border-rose-300/20 bg-rose-500/[0.08] px-3 py-2 text-[12px] leading-snug text-rose-100">
          <p className="font-semibold">СЛОТ НЕДОСТУПНИЙ</p>
          <p className="mt-1 text-rose-100/80">Обери інший доступний час для нового запиту.</p>
        </div>
      )}

      {mode === 'coach' && isIndividualSlot && (
        <div className="mb-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[12px] leading-snug text-white/70">
          <p className="font-semibold text-white/90">{isCancelledIndividualSlot ? 'Скасований слот' : isExpiredIndividualSlot ? 'Слот завершився' : 'Вільний слот'}</p>
          {isCancelledIndividualSlot ? (
            <>
              <p className="mt-1">Слот було скасовано.</p>
              <p className="mt-1">Він не має записів, оплат чи історії участі.</p>
            </>
          ) : isExpiredIndividualSlot ? (
            <>
              <p className="mt-1">На цей час ніхто не записався.</p>
              <p className="mt-1">Слот автоматично завершився.</p>
              <p className="mt-1">Додаткових дій не потрібно.</p>
            </>
          ) : (
            <>
              <p className="mt-1">Це вільний слот у твоїй доступності.</p>
              <p className="mt-1">Користувач ще не записався.</p>
            </>
          )}
          {session.topic && session.topic !== 'Індивідуальна сесія' && (
            <p className="mt-2 text-white/50">Тема: {session.topic}</p>
          )}
        </div>
      )}

      {mode === 'coach' && individualPresentation?.kind === 'INDIVIDUAL_SESSION' && (
        <div className="mb-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[12px] leading-snug text-white/70">
          {individualParticipantName && <p>Учасник: {individualParticipantName}</p>}
          {session.topic && <p className={individualParticipantName ? 'mt-1' : ''}>Тема: {session.topic}</p>}
          {individualPresentation.state === 'INDIVIDUAL_SESSION_PASSED' && (
            <>
              <p className="mt-2 font-semibold text-white/90">Сесію завершено</p>
            </>
          )}
        </div>
      )}

      {cancelError && <p role="alert" className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-100">{cancelError}</p>}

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

      {mode === 'user' && !isPastDate(session.scheduledAt) && (
        <>
          {isBattleReview && session.commerceStatus === 'APPROVED_PENDING_PAYMENT'
            && session.isMyPendingPayment && session.checkoutUrl && (
              <button
                onClick={() => openExternalPaymentUrl(session.checkoutUrl!)}
                className={`mb-2 text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
              >
                ОПЛАТИТИ
              </button>
            )}
        </>
      )}

      {/* Booking UI — user mode only */}
      {mode === 'user' && (!isPastDate(session.scheduledAt) || isExpiredIndividualRequest) && !isBattleReview && !isTerminalGroupPractice
        && !((isIndividual || isPrivate) && (session.status === 'COMPLETED' || session.status === 'CANCELLED')) && (
        <div className="mb-3">
          {isPrivate && (
            <div className="flex flex-col gap-2">
              {session.isMyBooking ? (
                <BookingStatus
                  session={session}
                  onAddToCalendar={onAddToCalendar}
                  onUnbook={canUnbook ? () => void handleUnbook() : undefined}
                  unbookDisabled={!canUnbook || unbooking || cancelingPrivate}
                  unbookLoading={unbooking || cancelingPrivate}
                />
              ) : session.isMyPendingPayment || hasCommerceState ? (
                <span className="self-start rounded-full bg-amber-500/10 px-2 py-1 text-[12px] text-amber-200">
                  <CommerceStatusLabel label={paymentBadgeLabel} />
                </span>
              ) : isOccupiedForUser ? (
                <span className="self-start rounded-full bg-white/[0.05] px-2 py-1 text-[12px] text-white/35">
                  Зайнято
                </span>
              ) : (
                <button
                  onClick={() => onRequestBooking?.(session)}
                  disabled={bookingPrivate}
                  className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                >
                   Записатись
                </button>
              )}
            </div>
          )}
          {isGroupPractice && (
            session.isMyBooking ? (
              <div className="flex flex-col gap-2">
                <BookingStatus
                  session={session}
                  onAddToCalendar={onAddToCalendar}
                  onUnbook={canUnbook ? () => void handleUnbook() : undefined}
                  unbookDisabled={!canUnbook || unbooking}
                  unbookLoading={unbooking}
                />
                {session.myQuestion ? (
                  <div className="rounded-lg border border-emerald-400/15 bg-emerald-500/[0.06] px-3 py-2 text-[12px] text-emerald-100">
                    <p className="font-semibold">Твоє питання: {session.myQuestion.text}</p>
                    <p className="mt-1 text-emerald-100/70">№{session.myQuestion.position} у черзі</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestBooking?.(session)}
                    className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                  >
                    Додати питання
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  if (hasFocusAccess === false) {
                    onRestrictedGroupAction?.()
                    return
                  }
                  onRequestBooking?.(session)
                }}
                disabled={booking}
                className={`text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
              >
                {hasFocusAccess === false
                  ? 'АКТИВУВАТИ ДОСТУП'
                  : booking ? 'Додаємо...' : 'ЗАПИСАТИСЯ НА ПРАКТИКУ'}
              </button>
              {hasFocusAccess === false && focusSimulation?.available && (
                <button type="button" disabled={activatingSimulation} onClick={() => void activateFocusSimulation({ sessionId: session.id })} className="rounded-xl border border-sky-300/40 px-3 py-2 text-[12px] text-sky-100 disabled:opacity-50">
                  {activatingSimulation ? 'АКТИВАЦІЯ…' : 'ТЕСТОВА ОПЛАТА · 1 ГРН'}
                </button>
              )}
              {simulationFailed && <p role="alert" className="text-xs text-rose-300">Не вдалося виконати тестову активацію. Спробуйте ще раз.</p>}
              </div>
            )
          )}

          {isIndividual && (
            <div className="flex flex-col gap-2">
              {session.commerceStatus === 'APPROVED_PENDING_PAYMENT' && session.priceCents !== undefined && (
                <div className="flex items-center justify-between text-[12px] text-white/50">
                  <span>Оплата</span>
                  <span className="font-semibold text-amber-200">
                    {pendingPaymentAmount}
                  </span>
                </div>
              )}
              {session.isMyBooking ? (
                <BookingStatus
                  session={session}
                  onAddToCalendar={onAddToCalendar}
                  onUnbook={canUnbook ? () => void handleUnbook() : undefined}
                  unbookDisabled={!canUnbook || unbooking || cancelingPrivate}
                  unbookLoading={unbooking || cancelingPrivate}
                />
              ) : canRepeatExpiredIndividualBooking ? (
                <button
                  type="button"
                  onClick={() => onRequestBooking?.(session)}
                  className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                >
                  ЗАБРОНЮВАТИ ЗНОВУ
                </button>
              ) : isExpiredIndividualRequest ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFindAvailableSlots?.();
                  }}
                  className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                >
                  ОБРАТИ ІНШИЙ ЧАС
                </button>
              ) : !(session.isMyPendingPayment || hasCommerceState) && (
                isOccupiedForUser ? (
                  <span className="text-[12px] px-2 py-1 rounded-full bg-white/[0.05] text-white/30 self-start">
                    Зайнято
                  </span>
                ) : (
                  <button
                    onClick={() => onRequestBooking?.(session)}
                    disabled={booking || (session.remainingSlots ?? 1) <= 0}
                    className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                  >
                    {booking ? 'Бронюємо...' : 'Забронювати слот'}
                  </button>
                )
              )}
            </div>
          )}

          {isIntensive && !session.isMyBooking && (
            <button
              onClick={() => onRequestBooking?.(session)}
              disabled={booking}
              className={`text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
            >
              {booking ? 'Реєстрація...' : '+ Зареєструватись'}
            </button>
          )}
          {isIntensive && session.isMyBooking && (
            <BookingStatus
              session={session}
              onAddToCalendar={onAddToCalendar}
              onUnbook={canUnbook ? () => void handleUnbook() : undefined}
              unbookDisabled={!canUnbook || unbooking || cancelingPrivate}
              unbookLoading={unbooking || cancelingPrivate}
            />
          )}
        </div>
      )}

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
    </div>
  );
}

// ── CreateSessionForm ─────────────────────────────────────────────────────────
