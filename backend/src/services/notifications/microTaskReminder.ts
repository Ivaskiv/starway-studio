import { prisma } from '../../db/client.js'
import { buildMiniAppStartUrl } from './NotificationService.foundation.js'
import { buildTelegramCard } from './NotificationService.telegram.js'

export function buildMicroTaskReminder(taskTitle: string) {
  const title = 'Одна дія на сьогодні'
  return {
    title,
    body: taskTitle,
    telegramHtml: buildTelegramCard({ title, facts: [taskTitle] }),
    ctaText: 'Відкрити дію',
    ctaUrl: buildMiniAppStartUrl('tasks'),
    ctaMode: 'web_app' as const,
  }
}

export function buildOpenTaskLine(taskTitle: string): string {
  return `Ще відкрита дія: ${taskTitle}`
}

/** A failed lookup only removes the line, never the evening reminder itself. */
export async function findOpenTaskTitle(userId: string, now = new Date()): Promise<string | null> {
  try {
    const task = await prisma.microTask.findFirst({
      where: { userId, isCompleted: false, status: 'active', dueAt: { gt: now } },
      orderBy: { createdAt: 'asc' },
      select: { title: true },
    })
    return task?.title.trim() || null
  } catch {
    return null
  }
}
