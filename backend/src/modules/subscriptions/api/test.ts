import type { Response } from "express"
import type { AuthenticatedRequest } from "../../../types/globalTypes.js"
import { prisma } from "../../../db/client.js"
import { invalidateFunnelStage } from "../../../lib/funnel/getUserFunnelStage.js"
import { trackEvent } from "../../events/service.js"
import { syncLifecycleForUser } from "../../flow-control/service.js"
import { resolveUserState } from "../../telegram-mentor/handlers/start.js"
import { canSimulateFocus, focusSimulationId, hasActiveFocusSubscription } from '../payments/focus-access.js'
import { canMakeTestPayment } from '../payments/test-payer.js'
import { isGroupPracticeRequest } from '../../zoom/shared/zoom.session-selection.js'

async function maySimulateFocus(userId: string) {
  if (process.env.NODE_ENV !== 'development' || !['true', '1'].includes(process.env.TEST_PAYMENT_ENABLED?.trim() ?? '')) return false
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, deletedAt: true } })
  return canSimulateFocus(user)
}

export async function getFocusSimulationHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  return res.json({ available: await maySimulateFocus(req.user.id) })
}

/** Tells the app whether to show this account the 1 UAH test payment. */
export async function getTestPaymentHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  const available = await canMakeTestPayment(req.user.id) && !(await hasActiveFocusSubscription(req.user.id))
  return res.json({ available })
}

export async function activateFocusSimulationHandler(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  if (!await maySimulateFocus(userId)) return res.status(403).json({ error: 'forbidden' })
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : ''
  if (!sessionId) return res.status(400).json({ error: 'session_required' })
  const session = await prisma.zoomSession.findUnique({ where: { id: sessionId }, select: { type: true, status: true, requests: true } })
  if (!session || session.type !== 'GROUP' || session.status !== 'SCHEDULED' || !isGroupPracticeRequest(session.requests)) {
    return res.status(404).json({ error: 'session_not_found' })
  }
  const event = await prisma.event.upsert({
    where: { id: focusSimulationId(userId) },
    create: { id: focusSimulationId(userId), userId, type: 'FOCUS_TEST_ACTIVATION', source: 'internal_test', payload: { sessionId, amountMinor: 100, currency: 'UAH', simulated: true } },
    update: {},
  })
  if (event.userId !== userId || event.type !== 'FOCUS_TEST_ACTIVATION' || event.source !== 'internal_test') {
    return res.status(409).json({ error: 'simulation_conflict' })
  }
  return res.json({ ok: true })
}

// Legacy test endpoints write canonical Subscription rows. Restrict them to the
// existing isolated PostgreSQL harness until simulation has isolated ownership.
function isIsolatedSubscriptionTestDatabase() {
  if (process.env.NODE_ENV !== 'test' || process.env.STARWAY_ISOLATED_DB_TEST !== '1') return false
  const url = process.env.DATABASE_URL
  if (!url || process.env.DIRECT_URL !== url) return false
  try {
    const target = new URL(url)
    return target.hostname === '127.0.0.1' && target.port === '55432' && target.pathname === '/starway_payment_test'
  } catch {
    return false
  }
}

export async function startSuperadminTrialTestHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    const role = String(req.user?.role ?? '').toUpperCase();
    if (!userId) return res.status(401).json({ error: 'unauthorized' });
    if (role !== 'SUPERADMIN') return res.status(403).json({ error: 'forbidden' });
    if (!isIsolatedSubscriptionTestDatabase()) return res.status(403).json({ error: 'isolated_test_database_required' });

    const now = new Date();
    const endsAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          trialStartsAt: now,
          trialEndsAt: endsAt,
        },
      }),
      prisma.subscription.create({
        data: {
          userId,
          status: 'TRIAL',
          planCode: 'trial',
          startsAt: now,
          trialEndsAt: endsAt,
          autoRenew: false,
        },
      }),
    ]);
    await syncLifecycleForUser(userId);
    await invalidateFunnelStage(userId);

    await trackEvent({
      userId,
      type: 'superadmin_trial_test_started',
      source: 'web',
      state: await resolveUserState(userId).catch(() => null),
      payload: {
        endsAt: endsAt.toISOString(),
      },
    });

    return res.json({ ok: true, trialEndsAt: endsAt.toISOString() });
  } catch (err) {
    console.error('❌ startSuperadminTrialTestHandler error', err);
    return res.status(500).json({ error: 'server_error' });
  }
}

export async function activateSuperadminPaymentTestHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    const role = String(req.user?.role ?? '').toUpperCase();
    if (!userId) return res.status(401).json({ error: 'unauthorized' });
    if (role !== 'SUPERADMIN') return res.status(403).json({ error: 'forbidden' });
    if (!isIsolatedSubscriptionTestDatabase()) return res.status(403).json({ error: 'isolated_test_database_required' });

    const planCode = typeof req.body?.planCode === 'string' && req.body.planCode.trim()
      ? req.body.planCode.trim()
      : 'monthly';
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await prisma.subscription.create({
      data: {
        userId,
        status: 'ACTIVE',
        planCode,
        startsAt: now,
        currentPeriodEnd: periodEnd,
        autoRenew: true,
      },
    });
    await syncLifecycleForUser(userId);
    await invalidateFunnelStage(userId);

    await trackEvent({
      userId,
      type: 'superadmin_payment_test_activated',
      source: 'web',
      state: await resolveUserState(userId).catch(() => null),
      payload: {
        planCode,
        currentPeriodEnd: periodEnd.toISOString(),
      },
    });

    return res.json({ ok: true, planCode, currentPeriodEnd: periodEnd.toISOString() });
  } catch (err) {
    console.error('❌ activateSuperadminPaymentTestHandler error', err);
    return res.status(500).json({ error: 'server_error' });
  }
}
