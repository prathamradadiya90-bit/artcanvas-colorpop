const express = require('express');
const { authenticate } = require('../../middleware/auth');
const notificationController = require('../../controllers/user/notificationController');

const router = express.Router();

router.use(authenticate);
router.get('/', notificationController.listNotifications);
router.get('/unread-count', notificationController.getUnreadCount);
router.patch('/read', notificationController.markAllRead);
router.patch('/:id/read', notificationController.markOneRead);

module.exports = router;
