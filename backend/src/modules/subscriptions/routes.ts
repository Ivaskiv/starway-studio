// backend/src/modules/subscriptions/routes.ts
// Роути підписок + WayForPay callback — authRequired для захищених ендпоінтів
// Приклад: router.get('/status', authRequired, getSubscriptionStatus)

import { authRequired } from '../auth/middleware/auth.js';
import { Router } from 'express';
import {
  activateSubscriptionGrantHandler,
  activateSuperadminPaymentTestHandler,
  getFocusSimulationHandler,
  getTestPaymentHandler,
  activateFocusSimulationHandler,
  getSubscriptionStatus,
  initiateSubscriptionPaymentHandler,
  listSubscriptions,
  reportFocusPaymentIssueHandler,
  renderWayForPayCheckoutPageHandler,
  wayForPayReturnHandler,
  startSuperadminTrialTestHandler,
} from './api/controller.js';
import { wayForPayCallback } from './payments/callback.js';

const router = Router();

// Публічний webhook — WayForPay не передає Bearer token
router.post('/payments/wayforpay/callback', wayForPayCallback);
router.get('/payments/wayforpay/checkout/:token', renderWayForPayCheckoutPageHandler);
router.get('/payments/wayforpay/return', wayForPayReturnHandler);
router.post('/payments/wayforpay/return', wayForPayReturnHandler);

router.get('/status', authRequired, getSubscriptionStatus);
router.get('/',       authRequired, listSubscriptions);
router.post('/grants/activate', authRequired, activateSubscriptionGrantHandler);
router.post('/payments/wayforpay/initiate', authRequired, initiateSubscriptionPaymentHandler);
router.post('/payments/wayforpay/report-issue', authRequired, reportFocusPaymentIssueHandler);
router.post('/test/superadmin/trial', authRequired, startSuperadminTrialTestHandler);
router.post('/test/superadmin/payment', authRequired, activateSuperadminPaymentTestHandler);
router.get('/test/payment', authRequired, getTestPaymentHandler);
router.get('/test/focus', authRequired, getFocusSimulationHandler);
router.post('/test/focus', authRequired, activateFocusSimulationHandler);

export default router;
