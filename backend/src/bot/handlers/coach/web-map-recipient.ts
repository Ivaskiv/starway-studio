import { prisma } from '../../../db/client.js'
import { resolveLinkedCoachUserByTelegramId } from './access.js'

export type CoachQuestionRecipient = { id: string; chatId: string }

// Same setting as the session messages (see zoom.coach-recipient.ts): all coach messages arrive in one chat.
const configuredCoachChatId = () => String(process.env.TEST_COACH_MENTOR_TELEGRAM_ID ?? '').trim()

export function isConfiguredCoachChat(chatId: string): boolean {
  const configured = configuredCoachChatId()
  return Boolean(configured) && configured === chatId
}

export function isCoachStaffRole(role: string): boolean {
  return role === 'EXPERT' || role === 'ADMIN' || role === 'SUPERADMIN'
}

/** Who receives a client's question: the configured coach chat, otherwise the only coach of this expert. */
export async function resolveCoachQuestionRecipient(expertId: string): Promise<CoachQuestionRecipient | null> {
  const configured = configuredCoachChatId()
  if (configured) {
    const coach = await resolveLinkedCoachUserByTelegramId(configured)
    return coach && isCoachStaffRole(coach.role) ? { id: coach.id, chatId: configured } : null
  }

  const recipients = await prisma.user.findMany({
    where: { expertId, role: 'EXPERT', deletedAt: null, telegramEnabled: true },
    select: { id: true, telegramLinks: { where: { isActive: true, chatId: { not: null } }, orderBy: { updatedAt: 'desc' }, take: 1, select: { chatId: true } } },
    take: 2,
  })
  if (recipients.length !== 1) return null
  const chatId = recipients[0].telegramLinks[0]?.chatId?.trim()
  return chatId ? { id: recipients[0].id, chatId } : null
}
