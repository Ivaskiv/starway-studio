import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Prisma } from '@starway/db/prisma-client';
import { prisma } from '../../../db/client.js';
import {
  lockAndLoadCoachManagedRescheduleSession,
  rescheduleCoachManagedSessionInTransaction,
  type LockedRescheduleSession,
  type ReschedulePostCommitEffect,
  validateCoachManagedSessionReschedule,
} from './zoom.availability.service.js';
import { rescheduleGroupPracticeNotifications } from '../notifications/zoom.reminders.service.js';

const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

type SnapshotSession = Pick<LockedRescheduleSession,
  'id' | 'expertId' | 'type' | 'status' | 'scheduledAt' | 'requests' | 'updatedAt' | 'attendees'>;

type ConfirmationTerminalCode =
  | 'RESCHEDULE_CONFIRMATION_NOT_FOUND'
  | 'RESCHEDULE_CONFIRMATION_EXPIRED'
  | 'RESCHEDULE_CONFIRMATION_CANCELLED'
  | 'RESCHEDULE_CONFIRMATION_SCOPE_MISMATCH'
  | 'RESCHEDULE_ALREADY_PROCESSED';

class StaleConfirmationError extends Error {}

function rescheduleConfirmationError(code: ConfirmationTerminalCode | 'RESCHEDULE_STALE_CONFIRMATION' | 'RESCHEDULE_NO_CHANGE'): Error {
  return new Error(code);
}

function sessionDurationMinutes(requests: Prisma.JsonValue): number {
  if (!requests || Array.isArray(requests) || typeof requests !== 'object') return 60;
  const duration = (requests as Record<string, unknown>).durationMinutes;
  return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : 60;
}

export function hashRescheduleConfirmationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function buildRescheduleSnapshot(session: SnapshotSession): string {
  const attendeeSnapshot = session.attendees
    .map((attendee) => ({ id: attendee.id, userId: attendee.userId, attended: attendee.attended }))
    .sort((left, right) => left.id.localeCompare(right.id) || left.userId.localeCompare(right.userId));
  return createHash('sha256').update(JSON.stringify({
    sessionId: session.id,
    expertId: session.expertId,
    type: session.type,
    status: session.status,
    scheduledAt: session.scheduledAt.toISOString(),
    durationMinutes: sessionDurationMinutes(session.requests),
    updatedAt: session.updatedAt.toISOString(),
    attendees: attendeeSnapshot,
  })).digest('hex');
}

function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export async function createRescheduleConfirmation(input: {
  sessionId: string;
  expertId: string;
  actorScopeHash: string;
  botScope: string;
  proposedScheduledAt: Date;
  now?: Date;
  ttlMs?: number;
}): Promise<{
  token: string;
  occurrenceId: string;
  sessionId: string;
  oldScheduledAt: Date;
  proposedScheduledAt: Date;
  attendeeCount: number;
  expiresAt: Date;
}> {
  const now = input.now ?? new Date();
  const ttlMs = input.ttlMs ?? CONFIRMATION_TTL_MS;
  if (!Number.isFinite(input.proposedScheduledAt.getTime()) || input.proposedScheduledAt <= now || ttlMs <= 0) {
    throw rescheduleConfirmationError('RESCHEDULE_NO_CHANGE');
  }
  const token = generateOpaqueToken();
  const tokenHash = hashRescheduleConfirmationToken(token);
  const occurrenceId = randomUUID();
  const expiresAt = new Date(now.getTime() + ttlMs);

  return prisma.$transaction(async (tx) => {
    const session = await lockAndLoadCoachManagedRescheduleSession(tx, {
      sessionId: input.sessionId,
      expertId: input.expertId,
      scheduledAt: input.proposedScheduledAt,
    });
    if (session.scheduledAt.getTime() === input.proposedScheduledAt.getTime()) {
      throw rescheduleConfirmationError('RESCHEDULE_NO_CHANGE');
    }
    await validateCoachManagedSessionReschedule(tx, {
      sessionId: input.sessionId,
      expertId: input.expertId,
      scheduledAt: input.proposedScheduledAt,
    }, session);
    await tx.zoomRescheduleConfirmation.create({
      data: {
        tokenHash,
        occurrenceId,
        sessionId: session.id,
        expertId: input.expertId,
        actorScopeHash: input.actorScopeHash,
        botScope: input.botScope,
        proposedScheduledAt: input.proposedScheduledAt,
        expectedSnapshotHash: buildRescheduleSnapshot(session),
        expiresAt,
      },
    });
    return {
      token,
      occurrenceId,
      sessionId: session.id,
      oldScheduledAt: session.scheduledAt,
      proposedScheduledAt: input.proposedScheduledAt,
      attendeeCount: session.attendees.length,
      expiresAt,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function resolveUnclaimedConfirmation(
  tx: Prisma.TransactionClient,
  input: { tokenHash: string; actorScopeHash: string; botScope: string; now: Date },
): Promise<ConfirmationTerminalCode> {
  const confirmation = await tx.zoomRescheduleConfirmation.findUnique({
    where: { tokenHash: input.tokenHash },
    select: { state: true, expiresAt: true, actorScopeHash: true, botScope: true },
  });
  if (!confirmation) return 'RESCHEDULE_CONFIRMATION_NOT_FOUND';
  if (confirmation.actorScopeHash !== input.actorScopeHash || confirmation.botScope !== input.botScope) {
    return 'RESCHEDULE_CONFIRMATION_SCOPE_MISMATCH';
  }
  if (confirmation.state === 'CONSUMED') return 'RESCHEDULE_ALREADY_PROCESSED';
  if (confirmation.state === 'CANCELLED') return 'RESCHEDULE_CONFIRMATION_CANCELLED';
  if (confirmation.expiresAt <= input.now) return 'RESCHEDULE_CONFIRMATION_EXPIRED';
  return 'RESCHEDULE_CONFIRMATION_NOT_FOUND';
}

export async function confirmRescheduleConfirmation(input: {
  token: string;
  actorScopeHash: string;
  botScope: string;
  now?: Date;
}): Promise<{ occurrenceId: string; sessionId: string }> {
  const now = input.now ?? new Date();
  const tokenHash = hashRescheduleConfirmationToken(input.token);
  let postCommitEffect: ReschedulePostCommitEffect | null = null;
  const outcome = await prisma.$transaction(async (tx) => {
    const claim = await tx.zoomRescheduleConfirmation.updateMany({
      where: {
        tokenHash,
        state: 'PENDING',
        expiresAt: { gt: now },
        actorScopeHash: input.actorScopeHash,
        botScope: input.botScope,
      },
      data: { state: 'CONSUMED' },
    });
    if (claim.count !== 1) return { code: await resolveUnclaimedConfirmation(tx, { ...input, tokenHash, now }) };

    const confirmation = await tx.zoomRescheduleConfirmation.findUnique({
      where: { tokenHash },
    });
    if (!confirmation) throw rescheduleConfirmationError('RESCHEDULE_CONFIRMATION_NOT_FOUND');

    try {
      const rescheduled = await rescheduleCoachManagedSessionInTransaction(tx, {
        sessionId: confirmation.sessionId,
        expertId: confirmation.expertId,
        scheduledAt: confirmation.proposedScheduledAt,
        occurrenceId: confirmation.occurrenceId,
      }, {
        beforeReschedule: (session) => {
          if (buildRescheduleSnapshot(session) !== confirmation.expectedSnapshotHash) {
            throw new StaleConfirmationError();
          }
        },
      });
      postCommitEffect = rescheduled.postCommitEffect;
      return { code: null, occurrenceId: confirmation.occurrenceId, sessionId: confirmation.sessionId };
    } catch (error) {
      if (!(error instanceof StaleConfirmationError)) throw error;
      await tx.zoomRescheduleConfirmation.update({
        where: { id: confirmation.id },
        data: { state: 'CANCELLED' },
      });
      return { code: 'RESCHEDULE_STALE_CONFIRMATION' as const };
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (outcome.code) throw rescheduleConfirmationError(outcome.code);
  if (postCommitEffect) await rescheduleGroupPracticeNotifications(postCommitEffect);
  return { occurrenceId: outcome.occurrenceId, sessionId: outcome.sessionId };
}

export async function cancelRescheduleConfirmation(input: {
  token: string;
  actorScopeHash: string;
  botScope: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  const tokenHash = hashRescheduleConfirmationToken(input.token);
  const result = await prisma.$transaction(async (tx) => {
    const cancellation = await tx.zoomRescheduleConfirmation.updateMany({
      where: { tokenHash, state: 'PENDING', actorScopeHash: input.actorScopeHash, botScope: input.botScope },
      data: { state: 'CANCELLED' },
    });
    if (cancellation.count === 1) return null;
    return resolveUnclaimedConfirmation(tx, { tokenHash, actorScopeHash: input.actorScopeHash, botScope: input.botScope, now });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (result) throw rescheduleConfirmationError(result);
}
