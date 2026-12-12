import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  store: null as any,
  current: null as any,
  createCalls: [] as any[],
  claimCalls: [] as any[],
  rescheduleCalls: [] as any[],
  failDomain: false,
}));

function confirmationBy(where: { tokenHash?: string; id?: string }) {
  return state.current.confirmations.find((confirmation: any) => (
    confirmation.tokenHash === where.tokenHash || confirmation.id === where.id
  )) ?? null;
}

const tx = vi.hoisted(() => ({
  zoomRescheduleConfirmation: {
    create: vi.fn(async ({ data }) => {
      state.createCalls.push({ data });
      const confirmation = { id: `confirmation-${state.current.confirmations.length + 1}`, state: 'PENDING', ...data };
      state.current.confirmations.push(confirmation);
      return confirmation;
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      state.claimCalls.push({ where, data });
      const matches = state.current.confirmations.filter((confirmation: any) => (
        confirmation.tokenHash === where.tokenHash
        && confirmation.state === where.state
        && confirmation.actorScopeHash === where.actorScopeHash
        && confirmation.botScope === where.botScope
        && (!where.expiresAt || confirmation.expiresAt > where.expiresAt.gt)
      ));
      for (const confirmation of matches) Object.assign(confirmation, data);
      return { count: matches.length };
    }),
    findUnique: vi.fn(async ({ where }) => confirmationBy(where)),
    update: vi.fn(async ({ where, data }) => {
      const confirmation = confirmationBy(where);
      if (!confirmation) throw new Error('missing confirmation');
      Object.assign(confirmation, data);
      return confirmation;
    }),
  },
}));

const prisma = vi.hoisted(() => ({
  $transaction: async (callback: (client: typeof tx) => Promise<unknown>) => {
    const previous = state.current;
    const draft = structuredClone(state.store);
    state.current = draft;
    try {
      const result = await callback(tx);
      state.store = draft;
      return result;
    } finally {
      state.current = previous;
    }
  },
}));

const rescheduleGroupPracticeNotifications = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('../../../../src/db/client.js', () => ({ prisma }));
vi.mock('../../../../src/modules/zoom/notifications/zoom.reminders.service.js', () => ({
  rescheduleGroupPracticeNotifications,
}));
vi.mock('../../../../src/modules/zoom/booking/zoom.availability.service.js', () => ({
  lockAndLoadCoachManagedRescheduleSession: vi.fn(async () => state.current.session),
  validateCoachManagedSessionReschedule: vi.fn(async () => ({ isIndividual: state.current.session.type === 'INDIVIDUAL' })),
  rescheduleCoachManagedSessionInTransaction: vi.fn(async (_tx, input, options) => {
    state.rescheduleCalls.push({ tx: _tx, input });
    await options?.beforeReschedule?.(state.current.session);
    if (state.failDomain) throw new Error('TRANSIENT_DOMAIN_FAILURE');
    state.current.session.scheduledAt = input.scheduledAt;
    state.current.session.updatedAt = new Date(state.current.session.updatedAt.getTime() + 1);
    state.current.events += 1;
    state.current.history += 1;
    const attendeeUserIds = state.current.session.attendees.map((attendee: any) => attendee.userId);
    return {
      result: { session: state.current.session, idempotent: false, occurrenceId: input.occurrenceId },
      postCommitEffect: attendeeUserIds.length ? {
        session: state.current.session,
        attendeeUserIds,
        oldScheduledAt: new Date('2030-10-01T10:00:00.000Z'),
        occurrenceId: input.occurrenceId,
        ...(state.current.session.type === 'INDIVIDUAL' ? { isIndividual: true } : {}),
      } : null,
    };
  }),
}));

import {
  buildRescheduleSnapshot,
  cancelRescheduleConfirmation,
  confirmRescheduleConfirmation,
  createRescheduleConfirmation,
} from '../../../../src/modules/zoom/booking/zoom.reschedule-confirmation.service.js';

const now = new Date('2030-10-01T08:00:00.000Z');
const proposedScheduledAt = new Date('2030-10-01T12:00:00.000Z');

function setup(type: 'GROUP' | 'INDIVIDUAL' = 'GROUP', attendeeCount = 1) {
  state.store = {
    confirmations: [],
    events: 0,
    history: 0,
    session: {
      id: 'session-1', expertId: 'expert-1', type, status: 'SCHEDULED', topic: 'Focus',
      scheduledAt: new Date('2030-10-01T10:00:00.000Z'), updatedAt: new Date('2030-09-30T10:00:00.000Z'),
      requests: { durationMinutes: 60, zoomLink: 'https://zoom.example/kept' },
      attendees: Array.from({ length: attendeeCount }, (_, index) => ({
        id: `attendee-${index + 1}`, userId: `user-${index + 1}`, attended: false, question: 'kept question',
      })),
      commerceRequests: type === 'INDIVIDUAL' ? [{ id: 'commerce-1', status: 'PAID', amount: 60, currency: 'EUR' }] : [],
    },
  };
  state.current = null;
  state.createCalls.length = 0;
  state.claimCalls.length = 0;
  state.rescheduleCalls.length = 0;
  state.failDomain = false;
  vi.clearAllMocks();
}

async function create() {
  return createRescheduleConfirmation({
    sessionId: 'session-1', expertId: 'expert-1', actorScopeHash: 'actor-hash', botScope: 'bot-a',
    proposedScheduledAt, now, ttlMs: 60_000,
  });
}

describe('Zoom reschedule confirmation', () => {
  beforeEach(() => setup());

  it('persists only a hashed opaque token and a deterministic, attendee-order independent snapshot', async () => {
    const confirmation = await create();
    const persisted = state.store.confirmations[0];
    expect(persisted).toMatchObject({ state: 'PENDING', occurrenceId: confirmation.occurrenceId, sessionId: 'session-1' });
    expect(persisted.tokenHash).not.toBe(confirmation.token);
    expect(JSON.stringify(state.createCalls[0].data)).not.toContain(confirmation.token);
    expect(state.store.events).toBe(0);
    expect(state.store.history).toBe(0);
    const reversed = { ...state.store.session, attendees: [...state.store.session.attendees].reverse() };
    expect(buildRescheduleSnapshot(reversed)).toBe(buildRescheduleSnapshot(state.store.session));
  });

  it('atomically claims and reschedules a Group once with the persisted occurrence identity', async () => {
    const confirmation = await create();
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).resolves.toEqual({
      occurrenceId: confirmation.occurrenceId, sessionId: 'session-1',
    });
    expect(state.claimCalls[0]).toMatchObject({ where: expect.objectContaining({ state: 'PENDING', tokenHash: expect.any(String) }), data: { state: 'CONSUMED' } });
    expect(state.rescheduleCalls[0].input.occurrenceId).toBe(confirmation.occurrenceId);
    expect(state.store).toMatchObject({ events: 1, history: 1, session: { scheduledAt: proposedScheduledAt } });
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(1);
  });

  it('keeps a booked PAID Individual intact and emits one user effect, while a free individual emits none', async () => {
    setup('INDIVIDUAL', 1);
    const booked = await create();
    await confirmRescheduleConfirmation({ token: booked.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now });
    expect(state.store.session).toMatchObject({
      commerceRequests: [{ id: 'commerce-1', status: 'PAID', amount: 60, currency: 'EUR' }],
      attendees: [expect.objectContaining({ question: 'kept question' })],
      requests: expect.objectContaining({ zoomLink: 'https://zoom.example/kept' }),
    });
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(1);

    setup('INDIVIDUAL', 0);
    const free = await create();
    await confirmRescheduleConfirmation({ token: free.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now });
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled();
  });

  it('processes a duplicate confirm exactly once', async () => {
    const confirmation = await create();
    await confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now });
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).rejects.toThrow('RESCHEDULE_ALREADY_PROCESSED');
    expect(state.store).toMatchObject({ events: 1, history: 1 });
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(1);
  });

  it('cancels atomically and never rolls a consumed reschedule back', async () => {
    const confirmation = await create();
    await cancelRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now });
    expect(state.store.confirmations[0].state).toBe('CANCELLED');
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).rejects.toThrow('RESCHEDULE_CONFIRMATION_CANCELLED');
    expect(state.store).toMatchObject({ events: 0, history: 0 });

    const consumed = await create();
    await confirmRescheduleConfirmation({ token: consumed.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now });
    await expect(cancelRescheduleConfirmation({ token: consumed.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).rejects.toThrow('RESCHEDULE_ALREADY_PROCESSED');
    expect(state.store).toMatchObject({ events: 1, history: 1 });
  });

  it('rejects expired and wrong-scope tokens without mutations or data leakage', async () => {
    const confirmation = await create();
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'wrong-actor', botScope: 'bot-a', now })).rejects.toThrow('RESCHEDULE_CONFIRMATION_SCOPE_MISMATCH');
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'wrong-bot', now })).rejects.toThrow('RESCHEDULE_CONFIRMATION_SCOPE_MISMATCH');
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now: new Date(now.getTime() + 60_001) })).rejects.toThrow('RESCHEDULE_CONFIRMATION_EXPIRED');
    expect(state.store).toMatchObject({ events: 0, history: 0, session: { scheduledAt: new Date('2030-10-01T10:00:00.000Z') } });
    expect(state.store.confirmations[0].state).toBe('PENDING');
  });

  it.each([
    ['scheduledAt changed', (session: any) => { session.scheduledAt = new Date('2030-10-01T10:15:00.000Z'); }],
    ['updatedAt changed', (session: any) => { session.updatedAt = new Date('2030-09-30T10:01:00.000Z'); }],
    ['attendee status changed', (session: any) => { session.attendees[0].attended = true; }],
    ['attendee added', (session: any) => { session.attendees.push({ id: 'attendee-2', userId: 'user-2', attended: false }); }],
    ['attendee removed', (session: any) => { session.attendees.pop(); }],
  ])('cancels a stale confirmation when %s', async (_label, mutate) => {
    const confirmation = await create();
    mutate(state.store.session);
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).rejects.toThrow('RESCHEDULE_STALE_CONFIRMATION');
    expect(state.store.confirmations[0].state).toBe('CANCELLED');
    expect(state.store).toMatchObject({ events: 0, history: 0 });
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled();
  });

  it('rolls a claimed confirmation back to PENDING when canonical reschedule fails, then permits retry', async () => {
    const confirmation = await create();
    state.failDomain = true;
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).rejects.toThrow('TRANSIENT_DOMAIN_FAILURE');
    expect(state.store.confirmations[0].state).toBe('PENDING');
    expect(state.store).toMatchObject({ events: 0, history: 0 });
    state.failDomain = false;
    await expect(confirmRescheduleConfirmation({ token: confirmation.token, actorScopeHash: 'actor-hash', botScope: 'bot-a', now })).resolves.toMatchObject({ occurrenceId: confirmation.occurrenceId });
    expect(state.store).toMatchObject({ events: 1, history: 1 });
  });
});
