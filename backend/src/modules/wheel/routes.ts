// backend/src/modules/wheel/wheel.routes.ts

import { Router } from 'express'
import { requireClientAccess } from '../access/guard.js'
import { authRequired } from '../auth/middleware/auth.js'
import { requireBehavioralReadAccess } from '../../core/access/behavioralAccess.js'

import {
  createWheelAssessment,
  generateWheelPDFHandler,
  sendWheelPdfToTelegramHandler,
  getWheelEligibilityHandler,
  getLatestWheelHandler,
  getWheelAnalyticsHandler,
  getWheelCooldownHandler,
  getWheelByIdHandler,
  getWheelHistoryHandler,
  saveWheelFocusHandler,
  sendWheelTelegramReminderHandler
} from './controller.js'

const router = Router()
router.use(authRequired)

/**
 * Create wheel
 * POST /api/wheel
 */
router.post('/', requireClientAccess({ deferSubscriptionCheck: true }), createWheelAssessment)

/**
 * Cooldown status
 * GET /api/wheel/cooldown
 */
const wheelEligibilityAccess = requireClientAccess({ deferSubscriptionCheck: true })
const wheelCooldownAccess = requireBehavioralReadAccess('wheel_cooldown')
router.get('/cooldown', (req, res, next) => {
  if (req.query.eligibility === '1') return wheelEligibilityAccess(req, res, next)
  return wheelCooldownAccess(req, res, next)
}, (req, res) => {
  if (req.query.eligibility === '1') return getWheelEligibilityHandler(req, res)
  return getWheelCooldownHandler(req, res)
})

/**
 * Wheel history
 * GET /api/wheel/history?limit=10
 */
router.get('/history', requireBehavioralReadAccess('wheel_history'), getWheelHistoryHandler)

/**
 * Latest wheel
 * GET /api/wheel/latest
 */
router.get('/latest', requireBehavioralReadAccess('wheel_latest'), getLatestWheelHandler)

/**
 * Analytics
 * GET /api/wheel/analytics
 */
router.get('/analytics', requireBehavioralReadAccess('wheel_analytics'), getWheelAnalyticsHandler)

/**
 * Telegram reminder
 * POST /api/wheel/:id/telegram-reminder
 */
router.post('/:id/telegram-reminder', requireClientAccess, sendWheelTelegramReminderHandler)

/**
 * Download PDF report
 * GET /api/wheel/:id/pdf
 */
router.get('/:id/pdf', requireClientAccess, generateWheelPDFHandler)
router.post('/:id/pdf/telegram', requireClientAccess, sendWheelPdfToTelegramHandler)

/**
 * One completed wheel and the focus chosen for it
 * GET /api/wheel/:id · PUT /api/wheel/:id/focus
 */
router.get('/:id', requireBehavioralReadAccess('wheel_history'), getWheelByIdHandler)
router.put('/:id/focus', requireBehavioralReadAccess('wheel_history'), saveWheelFocusHandler)

export default router
