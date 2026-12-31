import type { AbTestResultKey } from '../content/abTest.results.js'
// backend/src/products/ab-system/telegram/handler.ts
// CORE ANSWER & RESULT HANDLERS (500 рядків = answer, restart, results)

import type { Context } from 'telegraf'
import type { Prisma } from '@starway/db/prisma-client'
import {
  buildAbTestProgressPatch,
  resolveAbTestQuestionOrder,
  resolveAbTestResultKey,
  type AbTestAnswer,
  type AbTestProgress,
} from '../../../core/state-machine/abTestFoundation.js'
import { prisma } from '../../../db/client.js'
import { getAbTestQuestion } from '../content/abTest.questions.js'
import {
  loadAbTestProgress,
  saveAbTestProgress,
  getAbTestProfileEmail,
  ensureAbTestEmailCapturedFromProfile,
} from './progress.js'
import {
  renderCurrentView,
  renderAbTestPostEmailSubmitSequence,
  renderAbTestEmailGate,
  resolveFirstName,
} from './views.js'
import {
  trackAbTestEvent,
} from './analytics.js'
import {
  scheduleFollowups,
} from './scheduler.js'
import {
  deactivateCallbackMarkup,
  logAbTestStartDebug,
  formatMobileAnswerButtonText,
  resolveQuestionLatency,
} from './callback.js'
import {
  clearPendingTelegramIdentity,
} from '../../../modules/telegram-mentor/services/identity/pending.js'
import {
  planAck,
} from '../../../modules/telegram-mentor/conversation/delivery/planDelivery.js'
import {
  AB_TEST_NO_RESULT_YET_TEXT,
  AB_TEST_START_BUTTON_TEXT,
  abTestContent,
} from '../content/abTest.shared.js'
import { AB_TEST_ACTIONS } from '@/packages/abTestActions.js'
import { testOrchestrator } from '../../../core/orchestrator/testOrchestrator.js'
import { normalizeAbTestProgress } from '../../../core/state-machine/abTestFoundation.js'
import { sendTelegramMessage } from '../../../lib/telegram/messageFormatter.js'
import { buildHomeScreen } from '../../../modules/telegram-mentor/handlers/homeScreen.builder.js'
import { sendStateMenu } from '../../../modules/telegram-mentor/handlers/start.menu.js'
import { getUserAccessState } from '../../../modules/subscriptions/payments/focus-access.js'
import { BOT_FALLBACK } from '@/products/absystem/config/botFallbacks.js'

// ============================================================================
// ANSWER HANDLER (MAIN LOGIC)
// ============================================================================

type PersistCanonicalCompletedAbTestProgressInput = {
  userId: string
  progress: AbTestProgress
  answers: AbTestAnswer[]
  occurredAt: Date
  revision?: number
  questionsShown?: AbTestProgress['questions_shown']
  lastCallbackKey?: string | null
  lastMessageKey?: AbTestProgress['last_message_key']
  traceId?: string
}

export async function persistCanonicalCompletedAbTestProgress(
  input: PersistCanonicalCompletedAbTestProgressInput
): Promise<{ progress: AbTestProgress; resultKey: AbTestResultKey | null }> {
  const resultKey = resolveAbTestResultKey(input.answers)
  const next = buildAbTestProgressPatch(input.progress, {
    status: 'completed',
    stage: 'S3_TEST_RESULT',
    current_question_id: null,
    revision: input.revision ?? input.progress.revision,
    questions_shown: input.questionsShown ?? input.progress.questions_shown,
    answers: input.answers,
    result_key: resultKey,
    last_callback_key: input.lastCallbackKey ?? input.progress.last_callback_key,
    last_message_key: input.lastMessageKey ?? input.progress.last_message_key,
    last_event_at: input.occurredAt.toISOString(),
  })
  const savedProgress = await saveAbTestProgress(input.userId, next, input.traceId
    ? { traceId: input.traceId }
    : undefined)

  return {
    progress: savedProgress,
    resultKey,
  }
}

export async function handleAbTestAnswer(
  ctx: Context,
  userId: string,
  parsed: { kind: 'answer'; questionId: string; answerId: string; revision: number | null }
): Promise<boolean> {
  const updateId =
    typeof (ctx.update as { update_id?: unknown } | undefined)?.update_id === 'number'
      ? (ctx.update as { update_id: number }).update_id
      : null
  const callbackQueryId =
    typeof (ctx.callbackQuery as { id?: unknown } | undefined)?.id === 'string'
      ? (ctx.callbackQuery as { id: string }).id
      : null
  const callbackData =
    typeof (ctx.callbackQuery as { data?: unknown } | undefined)?.data === 'string'
      ? (ctx.callbackQuery as { data: string }).data
      : null
  const traceId = `abtest-answer:${updateId ?? 'na'}:${callbackQueryId ?? 'na'}`
  const telegramUserId = String(ctx.from?.id ?? '') || null
  const traceChatId = String(ctx.chat?.id ?? ctx.from?.id ?? '') || null
  const ctxStateUserId =
    typeof (ctx.state as { userId?: unknown } | undefined)?.userId === 'string'
      ? (ctx.state as { userId: string }).userId
      : null
  const instanceId =
    process.env.RENDER_INSTANCE_ID?.trim()
    || process.env.INSTANCE_ID?.trim()
    || process.env.HOSTNAME?.trim()
    || null
  console.info('[ABTEST_ANSWER_ENTER]', {
    traceId,
    updateId,
    callbackQueryId,
    callbackData,
    telegramUserId,
    chatId: traceChatId,
    ctxStateUserId,
    resolvedUserId: userId,
    processPid: process.pid,
    instanceId,
    questionIdFromCallback: parsed.questionId,
    answerIdFromCallback: parsed.answerId,
    revisionFromCallback: parsed.revision,
  })
  const progress = await loadAbTestProgress(userId)
  console.info('[ABTEST_PROGRESS_BEFORE]', {
    traceId,
    userId,
    status: progress.status,
    stage: progress.stage,
    revision: progress.revision,
    currentQuestionId: progress.current_question_id,
    answersLength: progress.answers.length,
    answerQuestionIds: progress.answers.map((item) => item.question_id),
    settingsUpdatedAt: null,
  })
  const questionOrder = resolveAbTestQuestionOrder()
  const expectedQuestionId = questionOrder[progress.answers.length] ?? null

  if (progress.status === 'completed') {
    await renderCurrentView(ctx, userId, progress)
    await planAck(ctx, 'ctx.answerCbQuery', 'ab_test_completed_ack').catch(
      () => undefined
    )
    return true
  }

  if (!expectedQuestionId || parsed.questionId !== expectedQuestionId) {
    await trackAbTestEvent({
      userId,
      type: 'AB_TEST_STALE_CALLBACK_REJECTED',
      state: progress.stage,
      payload: {
        action: `ab_test_answer:${parsed.questionId}`,
        expected_question_id: expectedQuestionId,
        received_question_id: parsed.questionId,
        answers_count: progress.answers.length,
        revision: progress.revision,
      } satisfies Prisma.JsonObject,
    })
    await renderCurrentView(ctx, userId, progress)
    await planAck(
      ctx,
      'ctx.answerCbQuery',
      'ab_test_stale_question_ack',
      abTestContent.errors.stale.join(' ')
    ).catch(() => undefined)
    return true
  }

  if (parsed.revision !== null && parsed.revision !== progress.revision) {
    await trackAbTestEvent({
      userId,
      type: 'AB_TEST_REPLAY_REJECTED',
      state: progress.stage,
      payload: {
        action: `ab_test_answer:${parsed.questionId}`,
        expected_question_id: expectedQuestionId,
        received_question_id: parsed.questionId,
        answers_count: progress.answers.length,
        revision: progress.revision,
      } satisfies Prisma.JsonObject,
    })
    await renderCurrentView(ctx, userId, progress)
    await planAck(
      ctx,
      'ctx.answerCbQuery',
      'ab_test_replay_rejected_ack',
      abTestContent.errors.stale.join(' ')
    ).catch(() => undefined)
    return true
  }

  const question = getAbTestQuestion(parsed.questionId)
  const selected = question.answers.find(
    (answer) => answer.id === parsed.answerId
  )
  if (!selected) {
    await renderCurrentView(ctx, userId, progress)
    await planAck(
      ctx,
      'ctx.answerCbQuery',
      'ab_test_invalid_answer_ack',
      abTestContent.errors.invalid.join(' ')
    ).catch(() => undefined)
    return true
  }

  const answeredAt = new Date()
  const answerLatencyMs = resolveQuestionLatency(progress, answeredAt)
  const answer: AbTestAnswer = {
    question_id: parsed.questionId,
    answer_id: selected.id,
    score: selected.score,
    category: selected.category,
    behavioral_type: question.behavioral_type,
    analytics_hooks: question.analytics_hooks,
    answered_at: answeredAt.toISOString(),
    latency_ms: answerLatencyMs,
  }

  const nextAnswers = [
    ...progress.answers.filter(
      (item) => item.question_id !== parsed.questionId
    ),
    answer,
  ]
  const nextQuestionIndex =
    resolveAbTestQuestionOrder().indexOf(parsed.questionId) + 1
  const nextQuestionId = resolveAbTestQuestionOrder()[nextQuestionIndex] ?? null
  const complete = !nextQuestionId
  const resultKey = complete
    ? resolveAbTestResultKey(nextAnswers)
    : progress.result_key

  let next = buildAbTestProgressPatch(progress, {
    status: complete ? 'completed' : 'active',
    stage: complete ? 'S3_TEST_RESULT' : 'S2_TEST_QUESTIONS',
    current_question_id: nextQuestionId,
    revision: progress.revision + 1,
    questions_shown: progress.questions_shown.includes(parsed.questionId)
      ? progress.questions_shown
      : [...progress.questions_shown, parsed.questionId],
    answers: nextAnswers,
    result_key: resultKey,
    last_callback_key: `ab_test_answer:${parsed.questionId}`,
    last_message_key: question.message_key,
    last_event_at: answeredAt.toISOString(),
  })

  console.info('[ABTEST_PROGRESS_WRITE_1]', {
    traceId,
    userId,
    expectedQuestionId,
    nextQuestionId,
    oldRevision: progress.revision,
    newRevision: next.revision,
    oldAnswersLength: progress.answers.length,
    newAnswersLength: next.answers.length,
  })
  if (complete) {
    next = (
      await persistCanonicalCompletedAbTestProgress({
        userId,
        progress,
        answers: nextAnswers,
        occurredAt: answeredAt,
        revision: progress.revision + 1,
        questionsShown: next.questions_shown,
        lastCallbackKey: `ab_test_answer:${parsed.questionId}`,
        lastMessageKey: question.message_key,
        traceId,
      })
    ).progress
  } else {
    await saveAbTestProgress(userId, next, { traceId })
  }
  const progressAfterWrite1 = await loadAbTestProgress(userId)
  console.info('[ABTEST_PROGRESS_AFTER_WRITE_1]', {
    traceId,
    userId,
    status: progressAfterWrite1.status,
    stage: progressAfterWrite1.stage,
    revision: progressAfterWrite1.revision,
    currentQuestionId: progressAfterWrite1.current_question_id,
    answersLength: progressAfterWrite1.answers.length,
  })
  
  // Update button UI
  const callbackMessage = ctx.callbackQuery?.message
  if (
    callbackMessage &&
    'message_id' in callbackMessage &&
    callbackMessage.message_id
  ) {
    const updatedKeyboard = [
      question.answers.map((answer) => ({
        text:
          answer.id === selected.id
            ? `✅ ${formatMobileAnswerButtonText(answer.text)}`
            : `${formatMobileAnswerButtonText(answer.text)}`,
        callback_data: 'answered',
      })),
    ]
    await ctx.telegram
      .editMessageReplyMarkup(
        callbackMessage.chat.id,
        callbackMessage.message_id,
        undefined,
        { inline_keyboard: updatedKeyboard }
      )
      .catch(() => null)
  }

  await trackAbTestEvent({
    userId,
    type: complete ? 'AB_TEST_COMPLETED' : 'AB_TEST_QUESTION_ANSWERED',
    state: next.stage,
    payload: {
      question_id: parsed.questionId,
      message_key: question.message_key,
      answer_id: selected.id,
      answer_score: selected.score,
      answer_latency_ms: answerLatencyMs,
      behavioral_type: question.behavioral_type,
      next_question_id: nextQuestionId,
      result_key: resultKey,
      question_progression: `${nextAnswers.length}/${resolveAbTestQuestionOrder().length}`,
    } satisfies Prisma.JsonObject,
  })

  if (complete) {
    console.info('[SEGMENT_DETECTED]', {
      userId,
      segment: resultKey as AbTestResultKey,
      messageId: null,
      callback: `ab_test_answer:${parsed.questionId}`,
    })
    const chatId = ctx.chat?.id ?? ctx.from?.id
    if (!chatId) {
      return true
    }
    await testOrchestrator
      .onTestCompleted(userId, resultKey ?? null, null, {
        startedAt: next.started_at ? new Date(next.started_at) : undefined,
      })
      .catch(() => undefined)

    const pendingEmailProgress = buildAbTestProgressPatch(next, {
      email_stage: 'pending',
      last_event_at: new Date().toISOString(),
    })
    await saveAbTestProgress(userId, pendingEmailProgress, { traceId })
    await renderAbTestEmailGate(ctx, userId, pendingEmailProgress)
    console.info('[ABTEST_ANSWER_EXIT]', {
      traceId,
      handled: true,
      outboundCount: 1,
    })
    return true
  }

  const nextQuestion = nextQuestionId ? getAbTestQuestion(nextQuestionId) : null
  if (!nextQuestion) {
    await renderCurrentView(ctx, userId, next)
    await planAck(
      ctx,
      'ctx.answerCbQuery',
      'ab_test_next_question_missing_ack',
      abTestContent.progress.resumeHint
    ).catch(() => undefined)
    return true
  }

  console.info('[ABTEST_FOLLOWUP_INPUT]', {
    traceId,
    userId,
    currentQuestionId: next.current_question_id,
    revision: next.revision,
    answersLength: next.answers.length,
  })
  const scheduled = await scheduleFollowups(userId, next, next.stage)
  console.info('[ABTEST_PROGRESS_WRITE_2]', {
    traceId,
    userId,
    incomingCurrentQuestionId: scheduled.current_question_id,
    incomingRevision: scheduled.revision,
    incomingAnswersLength: scheduled.answers.length,
  })
  const finalProgress = await saveAbTestProgress(userId, scheduled, { traceId })
  const progressAfterWrite2 = await loadAbTestProgress(userId)
  console.info('[ABTEST_PROGRESS_AFTER_WRITE_2]', {
    traceId,
    userId,
    status: progressAfterWrite2.status,
    stage: progressAfterWrite2.stage,
    revision: progressAfterWrite2.revision,
    currentQuestionId: progressAfterWrite2.current_question_id,
    answersLength: progressAfterWrite2.answers.length,
  })
  const chatId = ctx.chat?.id ?? ctx.from?.id
  if (!chatId) {
    console.info('[ABTEST_ANSWER_EXIT]', {
      traceId,
      handled: true,
      outboundCount: 0,
    })
    return true
  }
  const { sendQuestionDirect } = await import('./views.js')
  console.info('[ABTEST_RENDER_NEXT]', {
    traceId,
    userId,
    selectedQuestionId: nextQuestion.question_id,
    selectedQuestionNumber: nextQuestionIndex + 1,
    finalCurrentQuestionId: finalProgress.current_question_id,
    finalRevision: finalProgress.revision,
    finalAnswersLength: finalProgress.answers.length,
  })
  await sendQuestionDirect(
    ctx,
    nextQuestion.question_id,
    finalProgress.revision
  )
  console.info('[ABTEST_ANSWER_EXIT]', {
    traceId,
    handled: true,
    outboundCount: 1,
  })
  return true
}

// ============================================================================
// RESTART HANDLER
// ============================================================================

export async function handleAbTestRestart(
  ctx: Context,
  userId: string
): Promise<boolean> {
  await ctx.answerCbQuery().catch(() => null)
  const chatId = ctx.chat?.id ?? ctx.from?.id
  const currentProgress = await loadAbTestProgress(userId)
  
  await prisma.user
    .update({
      where: { id: userId },
      data: {
        lifecycleState: 'TEST_IN_PROGRESS',
        testStartedAt: new Date(),
      },
    })
    .catch(() => undefined)

  if (chatId) {
    await prisma.notificationJob
      .updateMany({
        where: {
          status: 'PENDING',
          type: 'AI_REMINDER',
          payload: { path: ['userId'], equals: userId },
        },
        data: { status: 'FAILED', lastError: 'cancelled_by_ab_test_restart' },
      })
      .catch(() => undefined)
    await clearPendingTelegramIdentity(String(chatId)).catch(() => undefined)
  }

  const freshProgress = buildAbTestProgressPatch(
    normalizeAbTestProgress(undefined),
    {
      answers: [],
      questions_shown: [],
      current_question_id: null,
      result_key: null,
      result_opened_at: null,
      email_stage: null,
      email_captured_at: null,
      focus_opened_at: null,
      payment_started_at: null,
      payment_success_at: null,
      zoom_registered_at: null,
      zoom_attended_at: null,
      platform_invited_at: null,
      platform_ready_at: null,
      last_callback_key: 'ab_test:restart',
      last_message_key: null,
      last_event_at: new Date().toISOString(),
    }
  )
  await saveAbTestProgress(userId, freshProgress)

  const { startAbTestFlow } = await import('./service.js')
  await startAbTestFlow(ctx, userId, 'ab_test:restart')

  return true
}

// ============================================================================
// SHOW RESULT HANDLER
// ============================================================================

export async function handleShowResult(
  ctx: Context,
  userId: string
): Promise<boolean> {
  if (ctx.callbackQuery) {
    await ctx.answerCbQuery().catch(() => null)
  }
  const chatId = ctx.chat?.id ?? ctx.from?.id
  if (!chatId) return true

  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, activeRole: true, lifecycleState: true, testStartedAt: true, testCompletedAt: true, offerShownAt: true, testResultType: true, updatedAt: true, telegramUserName: true, firstName: true },
  })
  const resultKey = (userRecord?.testResultType ?? null) as string | null
  if (!resultKey) {
    if (ctx.callbackQuery) await deactivateCallbackMarkup(ctx)
    await sendTelegramMessage(
      ctx,
      chatId,
      AB_TEST_NO_RESULT_YET_TEXT,
      {
        replyMarkup: {
          inline_keyboard: [
            [
              {
                text: AB_TEST_START_BUTTON_TEXT,
                callback_data: AB_TEST_ACTIONS.START,
              },
            ],
          ],
        },
      },
    )
    return true
  }

  const alreadyConverted = userRecord?.lifecycleState
    ? ['FOCUS_PAID', 'ZOOM_MEMBER', 'POST_ZOOM_1', 'UPSELL'].includes(userRecord.lifecycleState)
    : false

  if (!ctx.callbackQuery) {
    const { dispatchAbTestResultSequence } = await import('./view-result.js')
    await dispatchAbTestResultSequence(ctx, {
      chatId,
      userId,
      resultKey: resultKey as AbTestResultKey,
      firstName: resolveFirstName(userRecord, ctx, userId),
      deliverySource: 'show_result',
    })
    return true
  }

  if (alreadyConverted) {
    const { buildResultSnapshotPayload } = await import('./views.js')
    const accessState = await getUserAccessState(userId).catch(() => null)
    const [snapshot, home] = await Promise.all([
      buildResultSnapshotPayload({
        chatId,
        userId,
        resultKey: resultKey as AbTestResultKey,
        firstName: resolveFirstName(userRecord, ctx, userId),
      }),
      buildHomeScreen(userRecord!, ctx, { accessState }),
    ])
    const programButtons = snapshot.replyMarkup.inline_keyboard.flat().flatMap((button) => (
      'callback_data' in button && button.callback_data === `show_inside_${resultKey.toUpperCase()}`
        ? [{ text: button.text, callback_data: button.callback_data }]
        : []
    ))
    await sendStateMenu(ctx, userId, {
      text: snapshot.text,
      parseMode: 'HTML',
      lifecycleState: userRecord!.lifecycleState,
      replyMarkup: { inline_keyboard: [
        ...home.reply_markup.inline_keyboard.map((row) => row.filter(
          (button) => !('callback_data' in button && button.callback_data === 'trial_zoom'),
        )).filter((row) => row.length > 0),
        ...programButtons.map((button) => [button]),
      ] },
    })
  } else {
    await deactivateCallbackMarkup(ctx)
    const progress = await loadAbTestProgress(userId)
    if (progress.status === 'completed' && progress.result_key) {
      await renderCurrentView(ctx, userId, progress)
    } else {
      const recoveredProgress = buildAbTestProgressPatch(progress, {
        status: 'completed',
        stage: 'S3_TEST_RESULT',
        current_question_id: null,
        result_key: resultKey as AbTestResultKey,
        last_event_at: new Date().toISOString(),
      })
      await saveAbTestProgress(userId, recoveredProgress)
      const persistedRecoveredProgress = await loadAbTestProgress(userId)
      await renderCurrentView(ctx, userId, persistedRecoveredProgress)
    }
  }

  return true
}

// ============================================================================
// SKIP EMAIL HANDLER
// ============================================================================

export async function handleSkipEmail(
  ctx: Context,
  userId: string
): Promise<boolean> {
  await ctx.answerCbQuery().catch(() => null)

  const progress = await loadAbTestProgress(userId)
  const AB_TEST_EMAIL_SKIP_LOG_PREFIX = '[ab-test-email-skip]'

  if (progress.status === 'completed' && progress.result_key) {
    const progressForResult =
      progress.email_stage === 'pending'
        ? buildAbTestProgressPatch(progress, {
            email_stage: 'skipped',
            last_event_at: new Date().toISOString(),
          })
        : progress

    const savedProgress =
      progress.email_stage === 'pending'
        ? await saveAbTestProgress(userId, progressForResult)
        : progressForResult

    const chatId = ctx.chat?.id ?? ctx.from?.id
    if (chatId) {
      await clearPendingTelegramIdentity(String(chatId))
    }

    await renderAbTestPostEmailSubmitSequence(
      ctx,
      userId,
      savedProgress,
      {}
    )
    return true
  }

  return true
}

// ============================================================================
// CONFIRM EMAIL HANDLER
// ============================================================================

export async function handleConfirmEmail(
  ctx: Context,
  userId: string
): Promise<boolean> {
  await ctx.answerCbQuery().catch(() => null)
  const progress = await loadAbTestProgress(userId)
  const profileEmail = await getAbTestProfileEmail(userId)
  if (!profileEmail || progress.status !== 'completed' || !progress.result_key) {
    await renderCurrentView(ctx, userId, progress)
    return true
  }

  const savedProgress = await ensureAbTestEmailCapturedFromProfile(
    userId,
    progress
  )
  const chatId = ctx.chat?.id ?? ctx.from?.id
  if (chatId) {
    await clearPendingTelegramIdentity(String(chatId))
  }
  await renderAbTestPostEmailSubmitSequence(ctx, userId, savedProgress, {
    notifyOps: false,
  })
  return true
}

// ============================================================================
// CHANGE EMAIL HANDLER
// ============================================================================

export async function handleChangeEmail(
  ctx: Context,
  userId: string
): Promise<boolean> {
  await ctx.answerCbQuery().catch(() => null)

  const progress = await loadAbTestProgress(userId)
  const next = buildAbTestProgressPatch(progress, {
    email_stage: 'pending',
    last_event_at: new Date().toISOString(),
  })

  await saveAbTestProgress(userId, next)

  const chatId = ctx.chat?.id ?? ctx.from?.id
  if (chatId) {
    await sendTelegramMessage(
      ctx,
      chatId,
      'Надішли новий email одним повідомленням. Поточний email залишиться без змін, доки ти не надішлеш новий.',
    )
  }

  return true
}

// ============================================================================
// SHOW INSIDE (PRACTICE) HANDLER
// ============================================================================

export async function handleShowInside(
  ctx: Context,
  userId: string,
  resultKey: string
): Promise<boolean> {
  await deactivateCallbackMarkup(ctx)
  await ctx.answerCbQuery().catch(() => null)
  const chatId = ctx.chat?.id ?? ctx.from?.id
  if (!chatId) {
    return true
  }
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, telegramUserName: true },
  })
  const { dispatchAbTestPracticeSequence } = await import('./views.js')
  await dispatchAbTestPracticeSequence(ctx, {
    chatId,
    userId,
    resultKey: resultKey as AbTestResultKey,
    firstName: resolveFirstName(userRecord, ctx, userId),
  })
  return true
}

// ============================================================================
// TEST DRIVE HANDLER
// ============================================================================

export async function handleTestDrive(
  ctx: Context,
  userId: string
): Promise<boolean> {
  await deactivateCallbackMarkup(ctx)
  await ctx.answerCbQuery().catch(() => null)
  const progress = await loadAbTestProgress(userId)
  const chatId = ctx.chat?.id ?? ctx.from?.id
  if (!chatId || !progress.result_key) {
    await planAck(
      ctx,
      'ctx.answerCbQuery',
      'ab_test_test_drive_missing_result',
      BOT_FALLBACK.toast
    ).catch(() => undefined)
    return true
  }
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, telegramUserName: true },
  })
  const { dispatchAbTestPracticeSequence } = await import('./views.js')
  await dispatchAbTestPracticeSequence(ctx, {
    chatId,
    userId,
    resultKey: progress.result_key,
    firstName: resolveFirstName(userRecord, ctx, userId),
  })
  return true
}
