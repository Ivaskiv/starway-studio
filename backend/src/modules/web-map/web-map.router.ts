import { Router } from 'express'
import { authenticate } from '../auth/middleware/auth.js'
import { requireClientAccess } from '../access/guard.js'
import {
  sendCoachQuestionHandler,
  generateWebMapHandler,
  generateMonthPlanAiDraftHandler,
  createWebMapGoalHandler,
  confirmMonthPlanHandler,
  getDailyQuestionHandler,
  getWebMapHandler,
  runMonthlyAnalysisHandler,
  setPrimaryGoalHandler,
  updateGoalProgressHandler,
  editWebMapGoalHandler,
  deleteWebMapGoalHandler,
} from './web-map.controller.js'

const router = Router()

router.use(authenticate)

router.get('/', getWebMapHandler)
router.post('/coach-question', sendCoachQuestionHandler)
router.post('/generate', generateWebMapHandler)
router.post('/goals', createWebMapGoalHandler)
router.put('/goals/:id', updateGoalProgressHandler)
router.patch('/goals/:id', editWebMapGoalHandler)
router.delete('/goals/:id', deleteWebMapGoalHandler)
router.put('/main-goal', setPrimaryGoalHandler)
router.post('/analysis', runMonthlyAnalysisHandler)
router.post('/month-plans/:year/:month/ai-draft', requireClientAccess, generateMonthPlanAiDraftHandler)
router.put('/month-plans/:year/:month', requireClientAccess, confirmMonthPlanHandler)
router.get('/daily-question', getDailyQuestionHandler)

export default router
