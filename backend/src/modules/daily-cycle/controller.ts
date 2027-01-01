import { Response } from 'express';
import type { AuthenticatedRequest } from '../../types/globalTypes.js';
import type { DailyEntryInput, SaveDailyAnswerInput, SkipDailyEntryInput, UpsertDailyEntryInput } from './types.js';
import { getCachedTodayEntry } from '../../lib/db/dailyCache.js';

import {
  getDailyEntryForDate,
  getHistoricalDailyEntryForDate,
  getOrCreateTodayEntry,
  upsertDailyEntry,
  saveDailySession,
  retryCompletedDayAnalysis,
  saveDailyAnswer,
  skipDailyEntry,
  regenerateMorningMicroTaskGeneration,
  resolveEveningMicroTasks,
  getMicroTasks,
  completeMicroTask,
  getDailyEntryHistory,
} from './service.js';
import { getRecoveryPolicy } from './recoveryPolicy.js';
import { rewardEngine } from '../gamification/reward.engine.js';
import { ensureUserExpertId } from '../ai-mentor/helpers.js';
import { prisma } from '../../db/client.js';
import { getJournalDayAnchor, getSessionMeta } from './helpers.js';
import { generateMicroTasksFromEntry } from '../microTask/service.js';

export async function retryDayAnalysis(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' })
  try {
    return res.json(await retryCompletedDayAnalysis(req.user.id, req.params.entryId))
  } catch (error) {
    const code = error instanceof Error ? error.message : 'daily_analysis_unavailable'
    if (code === 'daily_entry_not_found') return res.status(404).json({ error: code })
    if (code === 'day_not_completed' || code === 'daily_analysis_conflict') return res.status(409).json({ error: code })
    console.error('[daily-cycle] analysis retry failed', error)
    return res.status(503).json({ error: 'daily_analysis_unavailable' })
  }
}

export async function retryMorningMicroTasks(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' })

  try {
    const userId = req.user.id
    const entryId = req.params.entryId
    const entry = await prisma.dailyEntry.findFirst({
      where: { id: entryId, userId },
      select: { content: true },
    })
    if (!entry) return res.status(404).json({ error: 'entry_not_found' })

    const completedAt = getSessionMeta(entry.content, 'morning').completedAt
    if (typeof completedAt !== 'string' || !completedAt.trim()) {
      return res.status(409).json({ error: 'morning_not_finalized' })
    }

    const where = { userId, generatedFromEntryId: entryId, status: { not: 'manual' } }
    if (await prisma.microTask.findFirst({ where, select: { id: true } })) {
      return res.json({ result: 'already_existing' })
    }

    let alreadyExisting = false
    await generateMicroTasksFromEntry(userId, entryId, {
      replaceExisting: false,
      onExisting: () => { alreadyExisting = true },
    })
    const exists = await prisma.microTask.findFirst({ where, select: { id: true } })
    if (!exists && !alreadyExisting) return res.status(500).json({ result: 'failed' })
    return res.json({ result: alreadyExisting ? 'already_existing' : 'completed' })
  } catch (error) {
    console.error('[daily-cycle] microtask retry failed', error)
    return res.status(500).json({ result: 'failed' })
  }
}

function isDailySessionPayload(
  payload: DailyEntryInput | { session?: 'morning' | 'evening'; answers?: unknown; date?: unknown; regenerateMicroTasks?: unknown; finalize?: unknown; channel?: unknown },
): payload is {
  session: 'morning' | 'evening'
  answers: Record<string, string>
  date: string
  regenerateMicroTasks?: boolean
  finalize?: boolean
  channel?: 'tg' | 'miniapp' | 'web'
} {
  const session = 'session' in payload ? payload.session : undefined
  const date = 'date' in payload ? payload.date : undefined
  const answers = 'answers' in payload ? payload.answers : undefined

  return (
    (session === 'morning' || session === 'evening')
    && typeof date === 'string'
    && typeof answers === 'object'
    && answers !== null
    && !Array.isArray(answers)
  )
}

// =====================================================
// GET TODAY'S ENTRY
// =====================================================
export async function getToday(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : ''
    if (rawDate) {
      const entry = await getDailyEntryForDate(user.id, rawDate).catch(async (error) => {
        if (error instanceof Error && error.message === 'daily_recovery_forbidden') {
          return getHistoricalDailyEntryForDate(user.id, rawDate)
        }

        throw error
      })
      return res.json(entry)
    }

    const cached = await getCachedTodayEntry(user.id)
    const entry = cached ?? await getOrCreateTodayEntry(user.id);

    res.json(entry);
  } catch (err) {
    if (err instanceof Error && err.message === 'daily_recovery_forbidden') {
      return res.status(403).json({ error: 'daily_recovery_forbidden' })
    }
    console.error('getToday error', err);
    res.status(500).json({ error: 'Server error' });
  }
}

// =====================================================
// UPSERT DAILY ENTRY
// =====================================================
export async function upsertEntry(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const payload = req.body as
      | DailyEntryInput
      | {
        session?: 'morning' | 'evening'
        answers?: Record<string, string>
        date?: string
        regenerateMicroTasks?: boolean
        finalize?: boolean
        channel?: 'tg' | 'miniapp' | 'web'
      };

    if (isDailySessionPayload(payload)) {
      const isFinalize = Boolean(payload.finalize)
      console.info('[DailyCycle] upsertEntry payload', {
        userId: user.id,
        session: payload.session,
        date: payload.date,
        finalize: isFinalize,
        regenerateMicroTasks: Boolean(payload.regenerateMicroTasks),
      })
      const entry = await saveDailySession(user.id, {
        session: payload.session,
        answers: payload.answers,
        date: payload.date,
        finalize: payload.finalize,
        channel: payload.channel,
      })
      const regenerateMicroTasks = Boolean(payload.regenerateMicroTasks)
      const recoveryPolicy = getRecoveryPolicy(payload.date)
      const shouldGenerateMorningTasks = payload.session === 'morning' && !recoveryPolicy.isYesterday
      // Rewarded once per user, day and session when the session is completed, not on every save.
      if (isFinalize && !regenerateMicroTasks) {
        await rewardEngine.onDailySessionCompleted(
          user.id,
          payload.session,
          getJournalDayAnchor(payload.date).toISOString().slice(0, 10),
        );
      }
      if (isFinalize && payload.session === 'evening') {
        console.info('[DailyCycle] finalize evening requested, resolving microtasks before response', {
          userId: user.id,
          date: payload.date,
          entryId: entry.id,
        })
        await resolveEveningMicroTasks(user.id, payload.date)
      }
      if (isFinalize) {
        res.json(entry);
        return;
      }
      if (payload.session === 'morning') {
        if (regenerateMicroTasks && shouldGenerateMorningTasks) {
          await regenerateMorningMicroTaskGeneration(user.id, entry.id)
        }
      } else {
        console.info('[DailyCycle] evening session saved, resolving microtasks', {
          userId: user.id,
          date: payload.date,
          entryId: entry.id,
        })
        await resolveEveningMicroTasks(user.id, payload.date)
      }
      res.json(entry);
      return;
    }

    const entryPayload = payload as DailyEntryInput;

    if (!entryPayload.id) {
      return res.status(400).json({ error: 'Entry ID missing' });
    }

    const expertId = user.expertId ?? await ensureUserExpertId(user.id);

    const entryInput: UpsertDailyEntryInput = {
      ...entryPayload,
      entryId: entryPayload.id,
      userId: user.id,
      expertId,
      date: entryPayload.date ? new Date(entryPayload.date) : new Date(),
    };

    const entry = await upsertDailyEntry(entryInput);
    await rewardEngine.onDailySessionCompleted(
      user.id,
      'entry',
      getJournalDayAnchor(entryInput.date).toISOString().slice(0, 10),
    );

    res.json(entry);
  } catch (err) {
    if (err instanceof Error && err.message === 'daily_recovery_forbidden') {
      return res.status(403).json({ error: 'daily_recovery_forbidden' })
    }
    if (err instanceof Error && err.message === 'microtasks_regeneration_limit_reached') {
      return res.status(409).json({ error: 'microtasks_regeneration_limit_reached' })
    }
    console.error('upsertEntry error', err);
    res.status(500).json({ error: 'Server error' });
  }
}

// =====================================================
// SAVE MORNING ANSWER (autosave)
// =====================================================
export async function saveMorningAnswer(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const payload = req.body as { date?: string; answers?: Record<string, string> }
    if (typeof payload.date !== 'string' || !payload.answers || typeof payload.answers !== 'object' || Array.isArray(payload.answers)) {
      return res.status(400).json({ error: 'Invalid payload' })
    }

    const entry = await saveDailySession(user.id, {
      session: 'morning',
      answers: payload.answers,
      date: payload.date,
    })

    res.json(entry)
  } catch (error) {
    if (error instanceof Error && error.message === 'daily_recovery_forbidden') {
      return res.status(403).json({ error: 'daily_recovery_forbidden' })
    }
    console.error('saveMorningAnswer error', error)
    res.status(500).json({ error: 'Server error' })
  }
}

export async function saveSessionAnswer(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const payload = req.body as Partial<SaveDailyAnswerInput>
    if (
      (payload.session !== 'morning' && payload.session !== 'evening')
      || typeof payload.questionId !== 'string'
      || typeof payload.answer !== 'string'
      || typeof payload.date !== 'string'
      || typeof payload.lastQuestionIndex !== 'number'
      || (payload.channel != null && payload.channel !== 'tg' && payload.channel !== 'miniapp' && payload.channel !== 'web')
    ) {
      return res.status(400).json({ error: 'Invalid payload' })
    }

    const entry = await saveDailyAnswer(user.id, {
      entryId: req.params.entryId,
      session: payload.session,
      questionId: payload.questionId,
      answer: payload.answer,
      date: payload.date,
      lastQuestionIndex: payload.lastQuestionIndex,
      channel: payload.channel,
    })

    res.json(entry)
  } catch (error) {
    if (error instanceof Error && error.message === 'daily_recovery_forbidden') {
      return res.status(403).json({ error: 'daily_recovery_forbidden' })
    }
    console.error('saveSessionAnswer error', error)
    const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined
    res.status(500).json({ error: 'Server error', ...(code ? { code } : {}) })
  }
}

export async function skipPreviousDay(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const payload = req.body as Partial<SkipDailyEntryInput>
    if (typeof payload.date !== 'string') {
      return res.status(400).json({ error: 'Invalid payload' })
    }

    const entry = await skipDailyEntry(user.id, payload.date)
    res.json(entry)
  } catch (error) {
    if (error instanceof Error && error.message === 'daily_recovery_forbidden') {
      return res.status(403).json({ error: 'daily_recovery_forbidden' })
    }
    console.error('skipPreviousDay error', error)
    res.status(500).json({ error: 'Server error' })
  }
}

// =====================================================
// GET MICRO TASKS
// =====================================================
export async function getTasks(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // ⚠️ тепер micro tasks прив’язані до entryId
    const entryId = req.query.entryId as string;

    if (!entryId) {
      return res.status(400).json({ error: 'Entry ID missing' });
    }

    const tasks = await getMicroTasks(entryId);

    res.json(tasks);
  } catch (err) {
    console.error('getTasks error', err);
    res.status(500).json({ error: 'Server error' });
  }
}

// =====================================================
// COMPLETE MICRO TASK
// =====================================================
export async function completeTask(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const entryId = req.query.entryId as string;
    const taskId = req.params.taskId;

    if (!entryId) {
      return res.status(400).json({ error: 'Entry ID missing' });
    }

    if (!taskId) {
      return res.status(400).json({ error: 'Task ID missing' });
    }

    const updated = await completeMicroTask(entryId, taskId);

    if (!updated) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json(updated);
  } catch (err) {
    console.error('completeTask error', err);
    res.status(500).json({ error: 'Server error' });
  }
}

// ============================================
// HISTORY
// ============================================

export async function getHistoryController(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const history = await getDailyEntryHistory(user.id);
    res.json(history);
  } catch (err) {
    console.error('getHistoryController error', err);
    res.status(500).json({ error: 'Server error' });
  }
}
