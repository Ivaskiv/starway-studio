import { prisma } from '../../../db/client.js'
import { resolveLinkedCoachUserByTelegramId } from './access.js'

export type CoachQuestionRecipient = { id: string; chatId: string }

// Same setting as the session messages, see zoom.coach-recipient.ts.
const configuredCoachChatId = () => String(process.env.TEST_COACH_MENTOR_TELEGRAM_ID ?? '').trim()

export function isConfiguredCoachChat(chatId: string): boolean {
  const configured = configuredCoachChatId()
  return Boolean(configured) && configured === chatId
}

export function isCoachStaffRole(role: string): boolean {
  return role === 'EXPERT' || role === 'ADMIN' || role === 'SUPERADMIN'
}

/**
 * Who receives a client's question. The expert's own coach comes first; while the test coach chat
 * is configured, its owner gets a copy of every question and can answer too.
 */
export async function resolveCoachQuestionRecipients(expertId: string): Promise<CoachQuestionRecipient[]> {
  const experts = await prisma.user.findMany({
    where: { expertId, role: 'EXPERT', deletedAt: null, telegramEnabled: true },
    select: { id: true, telegramLinks: { where: { isActive: true, chatId: { not: null } }, orderBy: { updatedAt: 'desc' }, take: 1, select: { chatId: true } } },
    take: 2,
  })
  const recipients: CoachQuestionRecipient[] = []
  const expertChatId = experts.length === 1 ? experts[0].telegramLinks?.[0]?.chatId?.trim() : undefined
  if (expertChatId) recipients.push({ id: experts[0].id, chatId: expertChatId })

  const configured = configuredCoachChatId()
  if (configured && configured !== expertChatId) {
    const staff = await resolveLinkedCoachUserByTelegramId(configured)
    if (staff && isCoachStaffRole(staff.role)) recipients.push({ id: staff.id, chatId: configured })
  }
  return recipients
}
