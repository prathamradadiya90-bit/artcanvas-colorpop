const express = require('express');
const { authenticate } = require('../../middleware/auth');
const subscriptionController = require('../../controllers/user/subscriptionController');

const router = express.Router();

router.get('/plans', subscriptionController.getPlans);
router.get('/status', authenticate, subscriptionController.getStatus);
router.post('/start-trial', authenticate, subscriptionController.startFreeTrial);
router.post('/subscribe', authenticate, subscriptionController.subscribe);

module.exports = router;
