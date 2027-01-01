import express from 'express';
const router = express.Router();

import { requireBehavioralReadAccess, requireBehavioralWriteAccess } from '../../core/access/behavioralAccess.js';
import { authOrBotRequired } from '../auth/middleware/auth-or-bot.js';
import {
  completeTask,
  getHistoryController,
  getTasks,
  getToday,
  retryMorningMicroTasks,
  retryDayAnalysis,
  saveMorningAnswer,
  saveSessionAnswer,
  skipPreviousDay,
  upsertEntry
} from './controller.js';

const dailyWriteAccess = requireBehavioralWriteAccess('daily_write');

router.use(authOrBotRequired);

// GET today's entry
router.get('/today', requireBehavioralReadAccess('daily_today'), getToday);

// UPSERT daily entry
router.post('/entry', dailyWriteAccess, upsertEntry);

router.post('/entry/:entryId/microtasks/retry', dailyWriteAccess, retryMorningMicroTasks);
router.post('/entry/:entryId/analysis/retry', dailyWriteAccess, retryDayAnalysis);

// AUTOSAVE morning answer
router.patch('/morning/answer', dailyWriteAccess, saveMorningAnswer);

// AUTOSAVE session answer by step
router.patch('/session/:entryId/answer', dailyWriteAccess, saveSessionAnswer);

// SKIP yesterday recovery
router.post('/skip', dailyWriteAccess, skipPreviousDay);

// GET history
router.get('/history', requireBehavioralReadAccess('daily_history'), getHistoryController);

// GET user micro tasks
router.get('/tasks', requireBehavioralReadAccess('daily_history'), getTasks);

// COMPLETE micro task
router.post('/tasks/:taskId/complete', dailyWriteAccess, completeTask);

export default router;
