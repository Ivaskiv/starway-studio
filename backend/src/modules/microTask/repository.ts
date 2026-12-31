import { Prisma } from '@starway/db/prisma-client'

import { prisma } from '../../db/client.js'
import { cacheDel } from '../../lib/cache/index.js'
import { notificationService } from '../../services/notifications/NotificationService.js'
import {
  generateTasksWithAi,
  clearUnusableTaskGeneration,
} from './ai.js'
import { buildFallbackTasks } from './fallbackTasks.js'
import {
  STATIC_MORNING_QUESTION_KEYS,
  buildDueDate,
  extractProgressPercent,
  getMicroTaskSchedule,
  isManualMicroTaskStatus,
  normalizeTaskStatus,
  safeJsonParse,
  startOfLocalDay,
  toJson,
  type CreateMicroTaskInput,
  type GenerateMicroTaskOptions,
  type TaskPriority,
} from './helpers.js'

export function mapMicroTask(task: {
  id: string
  userId: string
  title: string
  description: string | null
  why: string | null
  steps: Prisma.JsonValue | null
  stepsCompleted: Prisma.JsonValue | null
  sphere: string | null
  priority: string
  xpReward: number
  daysToComplete: number
  status: string
  isCompleted: boolean
  createdAt: Date
  updatedAt: Date
  dueAt: Date | null
  completedAt: Date | null
  generatedFromEntryId?: string | null
  aiContext?: string | null
}) {
  const schedule = getMicroTaskSchedule(task)
  const progressPercent = extractProgressPercent(task.aiContext)

  return {
    id: task.id,
    userId: task.userId,
    title: task.title,
    description: task.description ?? undefined,
    why: task.why ?? undefined,
    steps: Array.isArray(task.steps) ? task.steps.filter((step): step is string => typeof step === 'string') : [],
    stepsCompleted: Array.isArray(task.stepsCompleted) ? task.stepsCompleted.map(Boolean) : [],
    sphere: task.sphere ?? undefined,
    priority: (task.priority || 'medium') as TaskPriority,
    xpReward: task.xpReward,
    daysToComplete: task.daysToComplete,
    status: normalizeTaskStatus(task),
    taskKind: task.sphere === 'manual' || task.status === 'manual' ? 'manual' as const : 'auto' as const,
    source: task.sphere === 'manual' || task.status === 'manual' ? 'manual' as const : 'aiMentor' as const,
    reason: task.sphere ?? 'growth',
    dueAt: task.dueAt?.toISOString() ?? undefined,
    expiresAt: task.dueAt?.toISOString() ?? undefined,
    createdAt: task.createdAt.toISOString(),
    generatedFromEntryId: task.generatedFromEntryId ?? undefined,
    completedAt: task.completedAt?.toISOString() ?? undefined,
    schedule,
    progressPercent,
    aiContext: task.aiContext ?? undefined,
  }
}

export async function createMicroTask(input: CreateMicroTaskInput, db: Pick<Prisma.TransactionClient, 'microTask'> = prisma) {
  return db.microTask.create({
    data: {
      userId: input.userId,
      expertId: input.expertId ?? null,
      title: input.title,
      description: input.description,
      why: input.why ?? null,
      steps: input.steps ? toJson(input.steps) : Prisma.JsonNull,
      stepsCompleted: input.steps ? toJson(input.steps.map(() => false)) : Prisma.JsonNull,
      sphere: input.sphere ?? input.source ?? null,
      priority: input.priority ?? 'medium',
      status: input.status ?? 'active',
      xpReward: input.xpReward ?? 20,
      daysToComplete: input.daysToComplete ?? 1,
      isCompleted: input.status === 'done',
      completedAt: input.status === 'done' ? new Date() : null,
      dueAt: input.dueDate,
      originalDueAt: input.dueDate,
      generatedFromEntryId: input.generatedFromEntryId ?? null,
      aiContext: input.aiContext ?? null,
    },
  })
}

export async function listMicroTasksForUser(userId: string, status: 'active' | 'done' | 'expired' | 'skipped' | 'all' = 'all', options: { readOnly?: boolean; includeActivityDate?: boolean } = {}) {
  const now = new Date()
  const where: Prisma.MicroTaskWhereInput = { userId }

  if (status === 'active') {
    where.status = { in: ['active', 'manual'] }
  } else if (status !== 'all') {
    where.status = status
  }

  const tasks = await prisma.microTask.findMany({
    where,
    orderBy: [
      { priority: 'asc' },
      { dueAt: 'asc' },
      { createdAt: 'desc' },
    ],
  })

  const expiredIds = tasks
    .filter(task => (task.status === 'active' || task.status === 'manual') && task.dueAt && task.dueAt.getTime() < now.getTime())
    .map(task => task.id)

  if (expiredIds.length > 0 && !options.readOnly) {
    await prisma.microTask.updateMany({
      where: { id: { in: expiredIds }, userId, status: { in: ['active', 'manual'] }, isCompleted: false, dueAt: { lt: now } },
      data: { status: 'expired' },
    })
  }

  const freshTasks = expiredIds.length > 0 && !options.readOnly
    ? await prisma.microTask.findMany({
      where,
      orderBy: [
        { priority: 'asc' },
        { dueAt: 'asc' },
        { createdAt: 'desc' },
      ],
    })
    : tasks

  // DailyEntry is referenced by ID rather than a Prisma relation. Scope the
  // lookup to the same user so a malformed reference cannot expose another user.
  const entryIds = options.includeActivityDate
    ? [...new Set(freshTasks.map(task => task.generatedFromEntryId).filter((id): id is string => Boolean(id)))]
    : []
  const entries = entryIds.length
    ? await prisma.dailyEntry.findMany({ where: { userId, id: { in: entryIds } }, select: { id: true, date: true } })
    : []
  const entryDates = new Map(entries.map(entry => [entry.id, entry.date.toISOString().slice(0, 10)]))
  const mappedTasks = freshTasks.map(task => ({
    ...mapMicroTask(options.readOnly && expiredIds.includes(task.id) ? { ...task, status: 'expired' } : task),
    activityDate: task.generatedFromEntryId ? entryDates.get(task.generatedFromEntryId) : undefined,
  }))
  return mappedTasks.sort((left, right) => {
    const leftManual = left.taskKind === 'manual' ? 0 : 1
    const rightManual = right.taskKind === 'manual' ? 0 : 1
    if (leftManual !== rightManual) return leftManual - rightManual

    const leftPriority = left.priority === 'high' ? 0 : left.priority === 'medium' ? 1 : 2
    const rightPriority = right.priority === 'high' ? 0 : right.priority === 'medium' ? 1 : 2
    if (leftPriority !== rightPriority) return leftPriority - rightPriority

    const leftDue = left.dueAt ? new Date(left.dueAt).getTime() : Number.MAX_SAFE_INTEGER
    const rightDue = right.dueAt ? new Date(right.dueAt).getTime() : Number.MAX_SAFE_INTEGER
    if (leftDue !== rightDue) return leftDue - rightDue

    return new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime()
  })
}

export async function getUserMicroTasks(userId: string) {
  return listMicroTasksForUser(userId, 'active')
}

export async function generateMicroTasksFromEntry(
  userId: string,
  entryId: string,
  options: GenerateMicroTaskOptions & { onExisting?: () => void } = {},
) {
  console.log('[microTask] generate:start', { userId, entryId })
  const [entry, user, activeTasks, profile, latestWheel, streak] = await Promise.all([
    prisma.dailyEntry.findUnique({
      where: { id: entryId },
      select: { id: true, userId: true, date: true, content: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, firstName: true, expertId: true },
    }),
    prisma.microTask.findMany({
      where: { userId, status: { in: ['active', 'manual'] }, isCompleted: false, completedAt: null, OR: [{ dueAt: null }, { dueAt: { gte: new Date() } }] },
      orderBy: { dueAt: 'asc' },
      select: { title: true, dueAt: true, status: true, sphere: true, daysToComplete: true, createdAt: true, completedAt: true, aiContext: true },
    }),
    prisma.gamificationProfile.findUnique({
      where: { userId },
      select: { level: true, mindXP: true },
    }),
    prisma.userBalanceEntry.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { scores: true },
    }),
    prisma.streak.findUnique({
      where: { userId_ruleKey: { userId, ruleKey: 'daily_checkin' } },
      select: { current: true },
    }),
  ])

  if (!entry || entry.userId !== userId || !user) {
    console.log('[microTask] generate:missing-context', {
      userId,
      entryId,
      hasEntry: Boolean(entry),
      hasUser: Boolean(user),
    })
    return []
  }

  const content = entry.content && typeof entry.content === 'object' && !Array.isArray(entry.content)
    ? entry.content as Record<string, unknown>
    : {}
  const morning = content.morning && typeof content.morning === 'object' && !Array.isArray(content.morning)
    ? content.morning as Record<string, string>
    : null

  if (!morning) {
    console.log('[microTask] generate:no-morning-content', { userId, entryId })
    return []
  }

  const replaceExisting = Boolean(options.replaceExisting)
  const entryStartOfDay = startOfLocalDay(entry.date)
  const staticMorningAnswers = STATIC_MORNING_QUESTION_KEYS.reduce<Record<string, string>>((acc, key) => {
    const value = morning[key]
    if (typeof value === 'string' && value.trim().length > 0) {
      acc[key] = value.trim()
    }
    return acc
  }, {})
  const existingTasksForEntry = await prisma.microTask.findMany({
        where: {
          userId,
          status: { not: 'manual' },
          generatedFromEntryId: entryId,
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          status: true,
          isCompleted: true,
          generatedFromEntryId: true,
          createdAt: true,
          completedAt: true,
          stepsCompleted: true,
          aiContext: true,
          dueAt: true,
          originalDueAt: true,
          response: { select: { id: true } },
        },
      })
  const canReplace = (task: (typeof existingTasksForEntry)[number]) =>
    task.status === 'active' && !task.isCompleted && !task.completedAt && !task.response
    && (!Array.isArray(task.stepsCompleted) || !task.stepsCompleted.some(Boolean))
    && !(extractProgressPercent(task.aiContext) && extractProgressPercent(task.aiContext)! > 0)
    && safeJsonParse<{ userSetDueAt?: boolean }>(task.aiContext ?? '')?.userSetDueAt !== true
    && Boolean(task.originalDueAt && task.dueAt && task.originalDueAt.getTime() === task.dueAt.getTime())
  const autoTasksForEntry = existingTasksForEntry.filter(canReplace)
  const manualTasksForEntry = existingTasksForEntry.filter(task => isManualMicroTaskStatus(task.status))
  if (existingTasksForEntry.length > 0) {
    if (!replaceExisting) {
      options.onExisting?.()
      console.log('[microTask] generate:already-exists', {
        userId,
        entryId,
        existingForEntry: existingTasksForEntry.length,
      })
      return listMicroTasksForUser(userId, 'all')
    }

    console.log('[microTask] generate:replace-existing', {
      userId,
      entryId,
      existingForEntry: existingTasksForEntry.length,
    })
  }

  if (replaceExisting && autoTasksForEntry.length === 0) {
    return []
  }

  const activeAutoTasks = activeTasks.filter(task => task.status !== 'manual' && task.sphere !== 'manual')
  const activeManualTasks = activeTasks.filter(task => task.status === 'manual' || task.sphere === 'manual')

  if (activeAutoTasks.length >= 2 && !replaceExisting) {
    console.log('[microTask] generate:no-slots', {
      userId,
      entryId,
      activeTasks: activeAutoTasks.length,
      manualTasks: activeManualTasks.length,
    })
    options.onExisting?.()
    return listMicroTasksForUser(userId, 'all', { readOnly: true })
  }

  const slotsAvailable = replaceExisting && existingTasksForEntry.length > 0
    ? autoTasksForEntry.length
    : Math.max(0, 2 - activeAutoTasks.length)
  const promptSlotsAvailable = slotsAvailable

  const weakSpheres = latestWheel?.scores && typeof latestWheel.scores === 'object' && !Array.isArray(latestWheel.scores)
    ? Object.entries(latestWheel.scores as Record<string, unknown>)
        .filter(([, value]) => typeof value === 'number')
        .sort((a, b) => Number(a[1]) - Number(b[1]))
        .slice(0, 2)
        .map(([key, value]) => `${key} (${value})`)
    : []

  const existingTasks = await prisma.microTask.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }],
    take: 20,
      select: {
        title: true,
        status: true,
        daysToComplete: true,
        createdAt: true,
        dueAt: true,
        completedAt: true,
        aiContext: true,
      },
    })

  const userGoal = [
    staticMorningAnswers.goals,
    staticMorningAnswers.focus,
  ].find(value => typeof value === 'string' && value.trim().length > 0)?.trim() ?? ''

  const userState = [
    staticMorningAnswers.state,
    staticMorningAnswers.identity,
    staticMorningAnswers.worthy,
  ].find(value => typeof value === 'string' && value.trim().length > 0)?.trim() ?? ''


  const year = entry.date.getUTCFullYear()
  const month = entry.date.getUTCMonth() + 1
  const webMap = await prisma.annualStrategyMap.findUnique({
    where: { userId },
    select: {
      status: true,
      goals: {
        where: { archivedAt: null, status: 'active' },
        select: { title: true },
        orderBy: { order: 'asc' },
      },
      monthlyReviews: {
        where: { year, month, status: 'active' },
        select: { focus: true, actions: true },
        take: 1,
      },
    },
  })
  const confirmedMap = webMap?.status === 'active' ? webMap : null
  const monthPlan = confirmedMap?.monthlyReviews[0] ?? null

  const promptInput = {
    userName: user.firstName ?? 'Користувач',
    level: profile?.level ?? null,
    xp: profile?.mindXP ?? null,
    streak: streak?.current ?? 0,
    userGoal,
    userState,
    userPain: '',
    webMapGoals: confirmedMap?.goals.map(goal => goal.title) ?? [],
    monthFocus: monthPlan?.focus ?? null,
    monthActions: monthPlan?.actions ?? [],
    weakSpheres,
    existingTasks: existingTasks.map(task => ({
      title: task.title,
      status: task.status,
      durationDays: task.daysToComplete,
      createdAt: task.createdAt.toISOString(),
      dueAt: task.dueAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      progressPercent: extractProgressPercent(task.aiContext),
    })),
    slotsAvailable: promptSlotsAvailable,
    answers: morning,
    carryOverTasks: activeTasks
      .map(task => ({
        title: task.title,
        progressPercent: extractProgressPercent(task.aiContext),
        daysToComplete: task.daysToComplete ?? 1,
        createdAt: task.createdAt,
        status: task.status,
      }))
      .filter(task => (
        task.progressPercent !== null
        && task.progressPercent < 80
        && task.daysToComplete > 1
        && task.createdAt.getTime() < entryStartOfDay.getTime()
        && task.status !== 'manual'
      )),
  }

  let generated: Awaited<ReturnType<typeof generateTasksWithAi>>['tasks'] = []
  const normalizeTitle = (title: string) => title.trim().toLocaleLowerCase('uk').replace(/^продовжити\s*:\s*/u, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const activeTitles = new Set(activeTasks.map(task => normalizeTitle(task.title)))
  let aiRawContext = JSON.stringify(promptInput)

  try {
    const aiResult = await generateTasksWithAi(promptInput)
    aiRawContext = aiResult.raw || aiRawContext
    if (aiResult.tasks?.length) {
      generated = aiResult.tasks.filter(task => {
        const duration = task.durationDays ?? task.daysToComplete
        if (typeof task.title !== 'string' || !task.title.trim() || !(task.insight || task.why) || !Array.isArray(task.steps)
          || !Number.isInteger(duration) || duration < 1 || duration > 7) return false
        const title = normalizeTitle(task.title)
        if (!title || activeTitles.has(title)) return false
        activeTitles.add(title)
        return true
      }).slice(0, promptSlotsAvailable).map(task => ({
        ...task,
        steps: Array.isArray(task.steps) ? task.steps.slice(0, 2) : [],
        daysToComplete: task.durationDays ?? task.daysToComplete,
      }))
    }
  } catch (error) {
    console.error('[microTask] generation failed', error)
  }

  if (!generated.length) {
    await clearUnusableTaskGeneration(promptInput)
    // Backup path: the user still gets a normal set of actions when the personal suggestion is unavailable.
    generated = buildFallbackTasks({ userGoal }).filter(task => {
      const title = normalizeTitle(task.title)
      if (!title || activeTitles.has(title)) return false
      activeTitles.add(title)
      return true
    }).slice(0, promptSlotsAvailable)
    console.log('[microTask] generate:fallback-tasks', { userId, entryId, count: generated.length })
  }

  if (!generated.length) {
    console.log('[microTask] generate:no-tasks-produced', { userId, entryId })
    return []
  }

  if (replaceExisting && existingTasksForEntry.length > 0) {
    if (!generated.length) {
      return listMicroTasksForUser(userId, 'all')
    }

    const createdRows = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${entryId}, 0))`
      // The response writer locks the same task row before its upsert. Lock in
      // stable order, then re-read all eligibility conditions under that lock.
      const candidateIds = autoTasksForEntry.map(task => task.id)
      await tx.$queryRaw`SELECT "id" FROM "MicroTask" WHERE "id" IN (${Prisma.join(candidateIds)}) AND "userId" = ${userId} AND "generatedFromEntryId" = ${entryId} ORDER BY "id" FOR UPDATE`
      const current = await tx.microTask.findMany({
        where: { id: { in: candidateIds }, userId, generatedFromEntryId: entryId },
        select: { id: true, status: true, isCompleted: true, completedAt: true, generatedFromEntryId: true, createdAt: true, stepsCompleted: true, aiContext: true, dueAt: true, originalDueAt: true, response: { select: { id: true } } },
      })
      const replaceIds = current.filter(canReplace).slice(0, generated.length).map(task => task.id)
      if (!replaceIds.length) return []
      await tx.microTask.deleteMany({
        where: {
          userId,
          generatedFromEntryId: entryId,
          id: { in: replaceIds },
          status: 'active',
          isCompleted: false,
          response: { is: null },
        },
      })

      return Promise.all(generated.slice(0, replaceIds.length).map(task => {
        const dueAt = buildDueDate(task.daysToComplete)
        return tx.microTask.create({
          data: {
            userId,
            expertId: user.expertId ?? null,
            title: task.title,
            description: task.steps[0] ?? task.insight ?? task.why,
            why: task.insight ?? task.why ?? null,
            steps: toJson(task.steps),
            stepsCompleted: toJson(task.steps.map(() => false)),
            sphere: task.sphere ?? null,
            priority: task.priority ?? 'medium',
            status: 'active',
            xpReward: task.xpReward ?? 20,
            daysToComplete: task.daysToComplete,
            isCompleted: false,
            completedAt: null,
            dueAt,
            originalDueAt: dueAt,
            generatedFromEntryId: entryId,
            aiContext: aiRawContext,
          },
        })
      }))
    })

    console.log('[microTask] generate:updated', {
      userId,
      entryId,
        createdCount: createdRows.length,
        replacedCount: createdRows.length,
        preservedManualCount: manualTasksForEntry.length,
      })
    await cacheDel(`microtasks:entry:${entryId}`)

    if (!createdRows.length) return []

    return createdRows.map(task => mapMicroTask({
      ...task,
      why: task.why ?? null,
      steps: task.steps,
      stepsCompleted: task.stepsCompleted,
    }))
  }

  const created = await prisma.$transaction(async tx => {
    // Serialize the final check and insert across processes for this entry.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${entryId}, 0))`
    const existing = await tx.microTask.findFirst({ where: { userId, generatedFromEntryId: entryId, status: { not: 'manual' } }, select: { id: true } })
    if (existing) {
      options.onExisting?.()
      return []
    }
    return Promise.all(generated.map(task =>
      createMicroTask({
        userId,
        expertId: user.expertId ?? null,
        title: task.title,
        description: task.steps[0] ?? task.insight ?? task.why,
        why: task.insight ?? task.why,
        steps: task.steps,
        sphere: task.sphere,
        priority: task.priority,
        xpReward: task.xpReward,
        daysToComplete: task.daysToComplete,
        dueDate: buildDueDate(task.daysToComplete),
        generatedFromEntryId: entryId,
        aiContext: aiRawContext,
        source: 'daily',
      }, tx),
    ))
  })

  console.log('[microTask] generate:created', {
    userId,
    entryId,
    createdCount: created.length,
    titles: created.map(task => task.title),
  })
  await cacheDel(`microtasks:entry:${entryId}`)

  if (!replaceExisting && created.length > 0) {
    await notificationService.sendNewMicroTasks(userId, user.firstName ?? 'Привіт', created.map(task => task.title))
  }

  return created.map(task => mapMicroTask({
    ...task,
    why: task.why ?? null,
    steps: task.steps,
    stepsCompleted: task.stepsCompleted,
    aiContext: task.aiContext ?? null,
  }))
}
