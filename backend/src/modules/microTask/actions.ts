import { prisma } from '../../db/client.js'
import { applyRewardInTransaction } from '../gamification/service.js'
import { MICRO_TASK_AWARD } from '../gamification/reward.engine.js'
import { onXpGained } from '../gamification/triggers.js'
import { notificationService } from '../../services/notifications/NotificationService.js'
import { getJournalDayAnchor } from '../daily-cycle/helpers.js'
import {
  normalizeProgressPercent,
  safeJsonParse,
  toJson,
  withProgressPercent,
} from './helpers.js'

export async function completeMicroTask(taskId: string, userId?: string) {
  const result = await prisma.$transaction(async tx => {
    const task = await tx.microTask.findUnique({ where: { id: taskId } })
    if (!task || (userId && task.userId !== userId)) return null
    const completedAt = new Date()
    const transition = await tx.microTask.updateMany({
      where: { id: taskId, userId: task.userId, status: { in: ['active', 'manual', 'expired'] }, isCompleted: false },
      data: { status: 'done', isCompleted: true, completedAt, aiContext: withProgressPercent(task.aiContext, 100) },
    })
    if (!transition.count) return { task: await tx.microTask.findUnique({ where: { id: taskId } }), event: null, xp: 0, notify: false }
    const onTime = Boolean(task.originalDueAt && completedAt <= task.originalDueAt)
    const day = getJournalDayAnchor(completedAt).toISOString().slice(0, 10)
    const reward = onTime
      ? await applyRewardInTransaction(tx, task.userId, { xp: MICRO_TASK_AWARD.points }, {
          awardKey: MICRO_TASK_AWARD.key(day, task.id),
          limit: MICRO_TASK_AWARD.limit(day),
        })
      : null
    const xp = reward ? MICRO_TASK_AWARD.points : 0
    return { task: await tx.microTask.findUnique({ where: { id: taskId } }), event: reward?.event ?? null, xp, notify: true }
  })
  if (!result) return null
  if (result.event) await onXpGained(result.event)
  if (result.notify && result.task) await notificationService.sendTaskCompleted(result.task.userId, result.task.title, result.xp)
  return result.task
}

export async function skipMicroTask(taskId: string, userId?: string) {
  const task = await prisma.microTask.findUnique({
    where: { id: taskId },
    select: { id: true, userId: true },
  })
  if (!task || (userId && task.userId !== userId)) return null

  await prisma.microTask.updateMany({
    where: { id: taskId, userId: task.userId, status: { in: ['active', 'manual', 'expired'] }, isCompleted: false },
    data: { status: 'skipped', isCompleted: false, completedAt: null },
  })
  return prisma.microTask.findUnique({ where: { id: taskId } })
}

export async function deleteMicroTask(taskId: string, userId?: string) {
  const task = await prisma.microTask.findUnique({
    where: { id: taskId },
    select: { id: true, userId: true, status: true },
  })
  if (!task || (userId && task.userId !== userId)) return null

  return prisma.microTask.delete({
    where: { id: taskId },
  })
}

export async function updateMicroTaskDetails(taskId: string, userId: string, title: string, description: string | null, dueAt?: Date) {
  const where = { id: taskId, userId, status: { in: ['active', 'manual'] }, isCompleted: false }
  let deadlineData: { dueAt: Date; daysToComplete: number; aiContext: string } | undefined
  let previousContext: string | null | undefined
  if (dueAt) {
    const task = await prisma.microTask.findFirst({ where, select: { createdAt: true, aiContext: true } })
    if (!task) return false
    const start = getJournalDayAnchor(task.createdAt).getTime()
    const end = getJournalDayAnchor(dueAt).getTime()
    const parsed = task.aiContext ? safeJsonParse<unknown>(task.aiContext) : null
    const context = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed : task.aiContext ? { rawContext: task.aiContext } : {}
    previousContext = task.aiContext
    deadlineData = { dueAt, daysToComplete: Math.max(1, Math.round((end - start) / 86_400_000) + 1), aiContext: JSON.stringify({ ...context, userSetDueAt: true }) }
  }
  const result = await prisma.microTask.updateMany({
    where: dueAt ? { ...where, aiContext: previousContext } : where,
    data: { title, description, ...deadlineData },
  })
  return result.count > 0
}

export async function updateMicroTaskProgress(taskId: string, userId: string, progressPercent: number) {
  const normalized = normalizeProgressPercent(progressPercent)
  if (normalized === null) return null

  if (normalized >= 100) {
    return completeMicroTask(taskId, userId)
  }

  const task = await prisma.microTask.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      userId: true,
      status: true,
      isCompleted: true,
      aiContext: true,
    },
  })

  if (!task || task.userId !== userId) return null
  if (task.status === 'done' || task.status === 'skipped' || task.isCompleted) return task

  await prisma.microTask.updateMany({
    where: { id: taskId, userId, status: task.status, isCompleted: false },
    data: {
      status: task.status === 'manual' ? 'manual' : 'active',
      isCompleted: false,
      completedAt: null,
      aiContext: withProgressPercent(task.aiContext, normalized),
    },
  })
  return prisma.microTask.findUnique({ where: { id: taskId } })
}

export async function updateMicroTaskStep(taskId: string, userId: string, stepIndex: number, done: boolean) {
  const task = await prisma.microTask.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      userId: true,
      title: true,
      stepsCompleted: true,
      steps: true,
    },
  })

  if (!task || task.userId !== userId) return null
  if (!Array.isArray(task.steps) || !Array.isArray(task.stepsCompleted)) return null
  if (stepIndex < 0 || stepIndex >= task.steps.length) return null

  const nextStepsCompleted = task.stepsCompleted.map(Boolean)
  nextStepsCompleted[stepIndex] = done

  return prisma.microTask.update({
    where: { id: taskId },
    data: {
      stepsCompleted: toJson(nextStepsCompleted),
    },
  })
}

export async function getMicroTaskStats(userId: string) {
  const [total, completed] = await Promise.all([
    prisma.microTask.count({ where: { userId } }),
    prisma.microTask.count({ where: { userId, status: 'done' } }),
  ])
  return { total, completed, pending: total - completed }
}
