import { prisma } from '../../../db/client.js'

/** A real WayForPay payment of this amount, so the whole path from checkout to access can be tested. */
export const TEST_PAYMENT_AMOUNT_UAH = 1

const testPayerTelegramIds = () =>
  (process.env.TEST_PAYER_TELEGRAM_IDS ?? '').split(',').map(id => id.trim()).filter(id => /^[1-9]\d*$/.test(id))

/** The developer's own test accounts, named in TEST_PAYER_TELEGRAM_IDS. */
export const isTestAccount = (telegramId: string): boolean => testPayerTelegramIds().includes(telegramId)

/** Only accounts named in TEST_PAYER_TELEGRAM_IDS and super admins; without them the option does not exist. */
export async function canMakeTestPayment(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, deletedAt: true, telegramUserId: true },
  })
  if (!user || user.deletedAt) return false
  return user.role === 'SUPERADMIN' || Boolean(user.telegramUserId && isTestAccount(user.telegramUserId))
}
