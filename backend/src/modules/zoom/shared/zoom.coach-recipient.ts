import { prisma } from '../../../db/client.js'

/**
 * The one place that decides which Telegram chat receives coach messages about sessions.
 * The configured coach chat wins; otherwise it is the staff member of this expert, never a client.
 */
export async function resolveCoachChatId(expertId: string): Promise<string | null> {
  const configured = String(process.env.TEST_COACH_MENTOR_TELEGRAM_ID ?? '').trim()
  if (configured) return configured

  const coach = await prisma.user.findFirst({
    where: { expertId, deletedAt: null, role: { in: ['EXPERT', 'SUPERADMIN'] } },
    orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
    select: { telegramChatId: true, telegramLinks: { select: { chatId: true }, take: 1 } },
  })
  const chatId = coach?.telegramChatId ?? coach?.telegramLinks[0]?.chatId
  return chatId ? String(chatId) : null
}
