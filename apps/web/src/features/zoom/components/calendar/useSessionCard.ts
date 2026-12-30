import { useEffect, useRef, useState } from 'react'

import { useActivateFocusSimulationMutation, useGetFocusSimulationQuery } from '@/features/auth/services/accessApi'

import { useBookPrivateSlotMutation, useBookSlotMutation, useCancelZoomCommerceRequestMutation, useCancelPrivateBookingMutation, useCompleteZoomSessionMutation, useLazyGetZoomCompletionDraftQuery, useCreateSwapRequestMutation, useSaveSelfReportedAttendanceMutation, useUnbookSlotMutation } from '../../zoom.api'
import { getIndividualPresentation, getNormalizedSessionType, getSessionMeta, getUserZoomCommercePresentation, getZoomPaymentBadgeLabel, isBattleReviewSession, isGroupPracticeSession, isIndividualSession, isIntensiveSession, isPastDate, isPrivateSession, isZoomLinkActive, hasUserZoomCommitment, sessionStatusVariant } from '../../zoom.utils'
import { formatKyivTime, KYIV_TIME_LABEL } from '../../utils/zoomDateTime.utils'

import type { ZoomCalendarMode, ZoomCalendarSession } from '../../zoom.types'

import { buildZoomCompletionPayload } from './sessionCompletion'

export interface SessionCardProps {
  session: ZoomCalendarSession
  mode: ZoomCalendarMode
  userId: string
  onClose: () => void
  showCloseControl?: boolean
  onEdit?: (id: string) => void
  onCancel?: (id: string) => void
  onDeleteSlot?: (id: string) => void
  onRequestBooking?: (session: ZoomCalendarSession) => void
  onFindAvailableSlots?: () => void
  hasFocusAccess?: boolean
  onRestrictedGroupAction?: () => void
  onAddToCalendar: (session: ZoomCalendarSession) => void
  initialCompletionOpen?: boolean
  initialCompletionDraft?: boolean
}

/** All state, derived flags and handlers of one calendar session card. Sections receive it as `ctx`. */
export function useSessionCard({
  session, mode, userId, onClose, showCloseControl = true, onEdit, onCancel, onDeleteSlot, onRequestBooking,
  onFindAvailableSlots, hasFocusAccess, onRestrictedGroupAction, onAddToCalendar,
  initialCompletionOpen = false, initialCompletionDraft = false,
}: SessionCardProps) {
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

  return {
    activateFocusSimulation,
    activatingSimulation,
    actualParticipantUserIds,
    attendeeCount,
    booking,
    bookingPrivate,
    canCancelCoachSession,
    canComplete,
    canDeleteFreeIndividualSlot,
    canLoadCompletionDraft,
    canRepeatExpiredIndividualBooking,
    canUnbook,
    cancelError,
    cancelingCommerceRequest,
    cancelingPrivate,
    commercePresentation,
    completing,
    completionDraftFailed,
    completionDraftMessage,
    completionOpen,
    detailStatusBadge,
    detailTitle,
    detailTypeBadge,
    focusSimulation,
    handleCancelCommerceRequest,
    handleComplete,
    handleLoadCompletionDraft,
    handleSelfReportedAttendanceChange,
    handleUnbook,
    hasCommerceState,
    hasCompletionOutcome,
    hasFocusAccess,
    individualParticipantName,
    individualPresentation,
    isBattleReview,
    isCancelledIndividualSlot,
    isCompletedCoachGroupPractice,
    isCompletedGroupPractice,
    isCompletedUserGroupPractice,
    isExpiredIndividualRequest,
    isExpiredIndividualSlot,
    isExpiredIndividualSlotUnavailable,
    isGroupPractice,
    isIndividual,
    isIndividualSlot,
    isIntensive,
    isOccupiedForUser,
    isPendingIndividualPayment,
    isPrivate,
    isTerminalCoachGroupPractice,
    isTerminalGroupPractice,
    linkActive,
    loadingCompletionDraft,
    maxSlots,
    mode,
    onAddToCalendar,
    onCancel,
    onClose,
    onDeleteSlot,
    onEdit,
    onFindAvailableSlots,
    onRequestBooking,
    onRestrictedGroupAction,
    outcomeTopic,
    paymentBadgeLabel,
    pendingPaymentAmount,
    pendingPaymentDeadlineLabel,
    recordingRef,
    savingSelfReportedAttendance,
    selfReportedAttended,
    selfReportedError,
    selfReportedSaved,
    session,
    setActualParticipantUserIds,
    setAttendeeCount,
    setCompletionOpen,
    setOutcomeTopic,
    setRecordingRef,
    setSummary,
    showCloseControl,
    showsGroupCapacity,
    simulationFailed,
    statusVariant,
    summary,
    unbooking,
    userId,
  }
}

export type SessionCardCtx = ReturnType<typeof useSessionCard>
