import {
  DayStatus,
  DailyChoice,
  DailyState,
  Prisma,
} from '@starway/db/prisma-client'

import { prisma } from '../../db/client.js'
import { ensureUserExpertId } from '../ai-mentor/helpers.js'
import { updateCrossChannelUserState } from '../user-state/crossChannelState.service.js'
import { generateDailyAiAnalysis } from './ai.js'
import {
  invalidateDailyHistoryCache,
  invalidateDayCache,
  setCachedEntryByDate,
} from '../../lib/db/dailyCache.js'
import { assertRecoverableDate } from './recoveryPolicy.js'
import type { SaveDailyAnswerInput } from './types.js'
import {
  getAnswerRecord,
  getContentRecord,
  getJournalDayAnchor,
  getSessionMeta,
  mergeSessionContent,
  mergeSessionMeta,
  toDailySessionChannel,
  toPrismaJson,
} from './helpers.js'
import {
  syncUserStateFromEntry,
  type DailyEntryRow,
} from './entry.js'

export async function saveDailyAnswer(
  userId: string,
  data: SaveDailyAnswerInput,
): Promise<DailyEntryRow> {
  const dateObj = getJournalDayAnchor(data.date)
  assertRecoverableDate(dateObj)
  const expert = await prisma.user.findUnique({
    where: { id: userId },
    select: { expertId: true },
  })
  const expertId = expert?.expertId ?? await ensureUserExpertId(userId)

  const entry = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(['daily-answer', userId, dateObj.toISOString().slice(0, 10)])}, 0))`
    const existingEntry = await tx.dailyEntry.findFirst({
      where: {
        id: data.entryId,
        userId,
        date: dateObj,
      },
  }) ?? await tx.dailyEntry.findUnique({
    where: { userId_date: { userId, date: dateObj } },
  })

  if (existingEntry?.status === DayStatus.COMPLETED || existingEntry?.status === DayStatus.COMPLETED_LATE) return existingEntry

  const existingContent =
    existingEntry?.content && typeof existingEntry.content === 'object' && !Array.isArray(existingEntry.content)
      ? existingEntry.content as Record<string, unknown>
      : null

  const sessionAnswers =
    existingContent?.[data.session]
    && typeof existingContent[data.session] === 'object'
    && !Array.isArray(existingContent[data.session])
      ? existingContent[data.session] as Record<string, string>
      : {}

  const contentWithAnswer = mergeSessionContent(existingContent, data.session, {
    ...sessionAnswers,
    [data.questionId]: data.answer,
  })
  const dailySessionAnswers = Object.entries({
    ...sessionAnswers,
    [data.questionId]: data.answer,
  }).map(([questionId, answer]) => ({
    session: data.session,
    questionId,
    answer,
  }))
  const content = mergeSessionMeta(contentWithAnswer, data.session, {
    lastQuestionIndex: data.lastQuestionIndex,
    updatedAt: new Date().toISOString(),
    ...(data.channel ? { activeChannel: data.channel, lastAnsweredAt: new Date().toISOString() } : {}),
  })

  const entry = await tx.dailyEntry.upsert({
    where: {
      userId_date: { userId, date: dateObj },
    },
    create: {
      // The id comes from the database: the client may still hold the id of another row of the same day.
      userId,
      expertId,
      date: dateObj,
      status: DayStatus.IN_PROGRESS,
      content,
      state: DailyState.STABILITY,
      choice: DailyChoice.CONFIRMED_OLD,
      dayFact: existingEntry?.dayFact ?? null,
      aiAnalysis: null,
      microSupport: Prisma.JsonNull,
    },
    update: {
      status: DayStatus.IN_PROGRESS,
      content,
    },
  })

  await tx.dailyAnswer.upsert({
    where: {
      userId_date_questionId: {
        userId,
        date: dateObj.toISOString().slice(0, 10),
        questionId: data.questionId,
      },
    },
    create: {
      userId,
      date: dateObj.toISOString().slice(0, 10),
      questionId: data.questionId,
      questionType: data.questionId.startsWith('dynamic_q') ? 'DYNAMIC' : 'STATIC',
      answer: data.answer,
    },
    update: {
      answer: data.answer,
    },
  })

  const dailySessionDelegate = (tx as unknown as { dailySession?: { upsert: (args: unknown) => Promise<unknown> } }).dailySession
  if (dailySessionDelegate) {
    await dailySessionDelegate.upsert({
      where: {
        userId_date_channel: {
          userId,
          date: dateObj.toISOString().slice(0, 10),
          channel: toDailySessionChannel(data.channel),
        },
      },
      update: {
        entryId: entry.id,
        lastQuestionIndex: data.lastQuestionIndex,
        answers: toPrismaJson(dailySessionAnswers),
      },
      create: {
        userId,
        entryId: entry.id,
        date: dateObj.toISOString().slice(0, 10),
        channel: toDailySessionChannel(data.channel),
        lastQuestionIndex: data.lastQuestionIndex,
        answers: toPrismaJson(dailySessionAnswers),
      },
    })
  }

  return entry
  }, { maxWait: 10_000, timeout: 20_000 })

  await invalidateDailyHistoryCache(userId)
  await invalidateDayCache(userId, dateObj)
  if (data.channel) {
    await updateCrossChannelUserState(userId, {
      todayCycleDate: dateObj.toISOString().slice(0, 10),
    }, data.channel === 'tg' ? 'telegram' : data.channel)
  }
  return entry
}

async function generateForDailyEntry(userId: string, dateObj: Date, existingEntry: { id: string } | null, contentBase: unknown) {
  const contentBaseRecord = getContentRecord(contentBase)
  const morningAnswers = getAnswerRecord(contentBaseRecord, 'morning')
  const eveningAnswers = getAnswerRecord(contentBaseRecord, 'evening')
  const dayStart = new Date(dateObj)
  dayStart.setUTCHours(0, 0, 0, 0)
  const dayEnd = new Date(dayStart)
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1)
  const dateKey = dateObj.toISOString().slice(0, 10)
  const broadStart = new Date(dayStart.getTime() - 24 * 60 * 60 * 1000)
  const broadEnd = new Date(dayEnd.getTime() + 24 * 60 * 60 * 1000)
  const candidateTasks = existingEntry?.id
    ? await prisma.microTask.findMany({
        where: {
          userId,
          OR: [
            { generatedFromEntryId: existingEntry.id },
            {
              createdAt: {
                gte: broadStart,
                lt: broadEnd,
              },
            },
          ],
        },
        select: {
          id: true,
          createdAt: true,
          generatedFromEntryId: true,
          title: true,
          status: true,
          isCompleted: true,
        },
        orderBy: { createdAt: 'asc' },
      })
    : []
  const dayTasks = candidateTasks.filter(task => task.generatedFromEntryId === existingEntry?.id || getJournalDayAnchor(task.createdAt).toISOString().slice(0, 10) === dateKey)
  const isEveningFinalization = true
  const completedResponses = isEveningFinalization
    ? await prisma.microTaskResponse.findMany({
        where: { userId, completed: true, allowAnalysis: true, completedAt: { gte: broadStart, lt: broadEnd }, microTask: { userId } },
        select: { userId: true, microTaskId: true, reflection: true, completed: true, allowAnalysis: true, completedAt: true, microTask: { select: { id: true, userId: true, title: true, status: true, isCompleted: true } } },
      }).catch(error => {
        if (error?.code === 'P2021' && String(error?.meta?.table ?? '').includes('MicroTaskResponse')) return []
        throw error
      })
    : []
  const goals = isEveningFinalization
    ? await prisma.strategyGoal.findMany({
        where: { map: { userId }, updatedAt: { lt: broadEnd } },
        select: { title: true, progress: true, status: true, updatedAt: true },
        orderBy: { order: 'asc' },
      })
    : []
  const tasksForAnalysis = new Map(dayTasks.map(task => [task.id, { text: task.title, completed: task.isCompleted || task.status === 'done', status: task.status, result: undefined as string | undefined }]))
  for (const response of completedResponses) {
    if (response.userId !== userId || response.microTask.userId !== userId || !response.completed || !response.allowAnalysis || !response.completedAt || getJournalDayAnchor(response.completedAt).toISOString().slice(0, 10) !== dateKey) continue
    const task = response.microTask
    const existing = tasksForAnalysis.get(task.id)
    tasksForAnalysis.set(task.id, { text: task.title, completed: task.isCompleted || task.status === 'done', status: task.status, ...(existing ?? {}), result: response.reflection })
  }
  return await generateDailyAiAnalysis({
        date: dateObj.toISOString().slice(0, 10),
        morning: {
          ...morningAnswers,
          identity: morningAnswers.identity,
          qualities: morningAnswers.qualities,
          focus: morningAnswers.focus,
          state: morningAnswers.state,
          worthy: morningAnswers.worthy ?? morningAnswers.worthiness,
          goals: typeof morningAnswers.goals === 'string'
            ? morningAnswers.goals.split(/[\n,/]/).map(item => item.trim()).filter(Boolean).slice(0, 3)
            : [],
        },
        evening: {
          ...eveningAnswers,
          win: eveningAnswers.win,
          energy_in: eveningAnswers.energy_in ?? eveningAnswers.energyGain,
          energy_out: eveningAnswers.energy_out ?? eveningAnswers.energyDrain,
          program: eveningAnswers.program ?? eveningAnswers.pattern,
          power_source: eveningAnswers.power_source ?? eveningAnswers.source,
        },
        tasks: [...tasksForAnalysis.values()],
        goalsProgress: goals.filter(goal => getJournalDayAnchor(goal.updatedAt).toISOString().slice(0, 10) <= dateKey).map(({ title, progress, status }) => ({ title, progress, status })),
      }, userId)
}

export async function retryCompletedDayAnalysis(userId: string, entryId: string) {
  const entry = await prisma.dailyEntry.findFirst({ where: { id: entryId, userId } })
  if (!entry) throw new Error('daily_entry_not_found')
  if (entry.status !== DayStatus.COMPLETED && entry.status !== DayStatus.COMPLETED_LATE) throw new Error('day_not_completed')
  const content = getContentRecord(entry.content)
  if (entry.aiAnalysis || content.analysis) return entry
  const analysis = await generateForDailyEntry(userId, entry.date, entry, entry.content)
  if (!analysis || !analysis.main_insight?.trim() || !analysis.tomorrow?.some(item => item.trim())) throw new Error('daily_analysis_unavailable')
  const result = await prisma.dailyEntry.updateMany({
    where: { id: entryId, userId, status: entry.status, updatedAt: entry.updatedAt, aiAnalysis: null },
    data: { aiAnalysis: JSON.stringify(analysis), content: toPrismaJson({ ...content, analysis, analysisGeneratedAt: new Date().toISOString() }) },
  })
  if (result.count !== 1) throw new Error('daily_analysis_conflict')
  await invalidateDailyHistoryCache(userId)
  await invalidateDayCache(userId, entry.date)
  return prisma.dailyEntry.findFirstOrThrow({ where: { id: entryId, userId } })
}

export async function saveDailySession(
  userId: string,
  data: {
    session: 'morning' | 'evening'
    answers: Record<string, string>
    date: string
    finalize?: boolean
    channel?: 'tg' | 'miniapp' | 'web'
  },
): Promise<DailyEntryRow> {
  const dateObj = getJournalDayAnchor(data.date)
  const recoveryPolicy = assertRecoverableDate(dateObj)

  console.info('[DailyCycle] saveDailySession', {
    userId,
    session: data.session,
    date: dateObj.toISOString().slice(0, 10),
    finalize: Boolean(data.finalize),
    answersCount: Object.keys(data.answers ?? {}).length,
    isToday: recoveryPolicy.isToday,
    isYesterday: recoveryPolicy.isYesterday,
  })

  const expert = await prisma.user.findUnique({
    where: { id: userId },
    select: { expertId: true },
  })
  const expertId = expert?.expertId ?? await ensureUserExpertId(userId)

  const existingEntry = await prisma.dailyEntry.findUnique({
    where: { userId_date: { userId, date: dateObj } },
  })

  if (existingEntry?.status === DayStatus.COMPLETED || existingEntry?.status === DayStatus.COMPLETED_LATE) {
    return existingEntry
  }

  const initialAnswers = {
    ...getAnswerRecord(getContentRecord(existingEntry?.content), data.session),
    ...data.answers,
  }
  if (data.finalize && data.session === 'evening') {
    const confirmed = await prisma.dailyAnswer.findMany({
      where: { userId, date: dateObj.toISOString().slice(0, 10), questionId: { in: Object.keys(initialAnswers) } },
      select: { questionId: true, answer: true },
    })
    Object.assign(initialAnswers, Object.fromEntries(confirmed.map(({ questionId, answer }) => [questionId, answer])))
  }
  const contentBase = mergeSessionContent(existingEntry?.content, data.session, initialAnswers)
  const analysisPayload = data.finalize && data.session === 'evening'
    ? await generateForDailyEntry(userId, dateObj, existingEntry, contentBase)
    : null
  const serializedAnalysis = analysisPayload ? JSON.stringify(analysisPayload) : null
  const { entry, alreadyCompleted } = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(['daily-answer', userId, dateObj.toISOString().slice(0, 10)])}, 0))`
    const currentEntry = await tx.dailyEntry.findUnique({ where: { userId_date: { userId, date: dateObj } } })
    if (currentEntry?.status === DayStatus.COMPLETED || currentEntry?.status === DayStatus.COMPLETED_LATE) {
      return { entry: currentEntry, alreadyCompleted: true }
    }
    if (data.finalize && data.session === 'evening' && JSON.stringify(currentEntry?.content ?? null) !== JSON.stringify(existingEntry?.content ?? null)) {
      throw new Error('daily_session_changed_during_analysis')
    }
    const currentAnswers = getAnswerRecord(getContentRecord(currentEntry?.content), data.session)
    const keys = [...new Set([...Object.keys(currentAnswers), ...Object.keys(data.answers)])]
    const confirmed = await tx.dailyAnswer.findMany({
      where: { userId, date: dateObj.toISOString().slice(0, 10), questionId: { in: keys } },
      select: { questionId: true, answer: true },
    })
    const mergedAnswers = { ...currentAnswers, ...data.answers, ...Object.fromEntries(confirmed.map(({ questionId, answer }) => [questionId, answer])) }
    if (data.finalize && data.session === 'evening' && (
      Object.keys(initialAnswers).length !== Object.keys(mergedAnswers).length
      || Object.keys(mergedAnswers).some(key => initialAnswers[key] !== mergedAnswers[key])
    )) throw new Error('daily_session_changed_during_analysis')
    const lockedContentBase = mergeSessionContent(currentEntry?.content, data.session, mergedAnswers)
    const savedIndex = getSessionMeta(currentEntry?.content, data.session).lastQuestionIndex
    const contentWithMeta = mergeSessionMeta(lockedContentBase, data.session, {
      lastQuestionIndex: Math.max(typeof savedIndex === 'number' ? savedIndex : 0, Object.keys(data.answers ?? {}).length - 1),
      ...(data.channel ? { activeChannel: data.channel, lastAnsweredAt: new Date().toISOString() } : {}),
      ...(data.finalize ? { completedAt: new Date().toISOString() } : {}),
    })
    const content = data.finalize
      ? toPrismaJson({
          ...(contentWithMeta as Record<string, unknown>),
          finalizedAt: new Date().toISOString(),
          finalizedSession: data.session,
          completedLate: recoveryPolicy.isYesterday,
          analysis: analysisPayload ?? null,
          analysisGeneratedAt: analysisPayload ? new Date().toISOString() : null,
        })
      : contentWithMeta

    if (data.finalize) {
      console.info('[DailyCycle] finalize requested', {
        userId,
        session: data.session,
        date: dateObj.toISOString().slice(0, 10),
        hasExistingEntry: Boolean(existingEntry),
        contentKeys: Object.keys((contentWithMeta as Record<string, unknown>) ?? {}),
      })
    }

    const dayFact =
      data.session === 'morning'
        ? mergedAnswers.focus ?? mergedAnswers.identity ?? null
        : mergedAnswers.win ?? mergedAnswers.energy_in ?? null

    const nextStatus = (() => {
      if (!data.finalize) return data.session === 'morning' ? DayStatus.PARTIAL : DayStatus.IN_PROGRESS
      if (data.session === 'morning') return DayStatus.PARTIAL
      return recoveryPolicy.isYesterday ? DayStatus.COMPLETED_LATE : DayStatus.COMPLETED
    })()

    const entry = await tx.dailyEntry.upsert({
      where: { userId_date: { userId, date: dateObj } },
      create: {
        userId,
        expertId,
        date: dateObj,
        status: nextStatus,
        content,
        state: DailyState.STABILITY,
        choice: DailyChoice.CONFIRMED_OLD,
        dayFact,
        aiAnalysis: serializedAnalysis,
        microSupport: Prisma.JsonNull,
        lateCompletedAt: data.finalize && data.session === 'evening' && recoveryPolicy.isYesterday ? new Date() : null,
        canCatchUpUntil: null,
      },
      update: {
        status: nextStatus,
        content,
        dayFact,
        aiAnalysis: serializedAnalysis,
        lateCompletedAt: data.finalize && data.session === 'evening' && recoveryPolicy.isYesterday ? new Date() : undefined,
        canCatchUpUntil: data.finalize && data.session === 'evening' ? null : undefined,
      },
    })

    return { entry, alreadyCompleted: false }
  })

  if (alreadyCompleted) return entry

  if (data.finalize && data.session === 'morning') {
    const intention = getAnswerRecord(getContentRecord(entry.content), 'morning').worthy ?? null
    void import('../../services/notifications/morning.js')
      .then(({ recordMorningInChat }) => recordMorningInChat(userId, dateObj, intention))
      .catch(() => undefined)
  }

  syncUserStateFromEntry(entry)
  await invalidateDailyHistoryCache(userId)
  await invalidateDayCache(userId, dateObj)
  if (data.channel) {
    await updateCrossChannelUserState(userId, {
      todayCycleDate: dateObj.toISOString().slice(0, 10),
      todayCycleStatus: data.finalize
        ? data.session === 'morning'
          ? 'morning_done'
          : 'completed'
        : data.session === 'evening'
          ? 'tasks_done'
          : 'not_started',
    }, data.channel === 'tg' ? 'telegram' : data.channel)
  }

  if (
    data.finalize
    && data.session === 'evening'
    && (entry.status === DayStatus.COMPLETED || entry.status === DayStatus.COMPLETED_LATE)
  ) {
    await prisma.user.update({
      where: { id: userId },
      data: {
        onboardingStartedAt: existingEntry?.createdAt ?? new Date(),
      },
      select: { id: true },
    }).catch((error: any) => {
      if (error?.code !== 'P2022') throw error
    })
  }

  if (data.finalize) {
    console.info('[DailyCycle] finalize saved', {
      userId,
      session: data.session,
      date: dateObj.toISOString().slice(0, 10),
      finalizedAt: new Date().toISOString(),
      completedLate: recoveryPolicy.isYesterday,
      entryId: entry.id,
      hasAnalysis: Boolean(analysisPayload),
    })
  }

  return entry
}

export async function skipDailyEntry(userId: string, date: string): Promise<DailyEntryRow> {
  const dateObj = getJournalDayAnchor(date)
  const recoveryPolicy = assertRecoverableDate(dateObj)

  if (!recoveryPolicy.isYesterday) {
    throw new Error('daily_recovery_forbidden')
  }

  const expert = await prisma.user.findUnique({
    where: { id: userId },
    select: { expertId: true },
  })
  const expertId = expert?.expertId ?? await ensureUserExpertId(userId)

  const existingEntry = await prisma.dailyEntry.findUnique({
    where: { userId_date: { userId, date: dateObj } },
    select: {
      content: true,
      dayFact: true,
    },
  })

  const existingContent =
    existingEntry?.content && typeof existingEntry.content === 'object' && !Array.isArray(existingEntry.content)
      ? existingEntry.content as Record<string, unknown>
      : {}

  const content = toPrismaJson({
    ...existingContent,
    status: 'SKIPPED',
    skippedAt: new Date().toISOString(),
    completedLate: false,
  })

  const entry = await prisma.dailyEntry.upsert({
    where: { userId_date: { userId, date: dateObj } },
    create: {
      userId,
      expertId,
      date: dateObj,
      status: DayStatus.SKIPPED,
      content,
      state: DailyState.STABILITY,
      choice: DailyChoice.CONFIRMED_OLD,
      dayFact: existingEntry?.dayFact ?? null,
      aiAnalysis: null,
      microSupport: Prisma.JsonNull,
      canCatchUpUntil: null,
    },
    update: {
      status: DayStatus.SKIPPED,
      content,
      canCatchUpUntil: null,
    },
  })

  await invalidateDayCache(userId, dateObj)
  await invalidateDailyHistoryCache(userId)
  await setCachedEntryByDate(userId, dateObj, entry as unknown as Record<string, unknown>)
  return entry
}
