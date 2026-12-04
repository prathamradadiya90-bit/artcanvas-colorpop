const notificationModel = require('../../models/notificationModel');
const { success, error } = require('../../utils/response');

async function listNotifications(req, res, next) {
  try {
    const unreadOnly = req.query.unread_only === 'true';
    const result = await notificationModel.listForUser(req.user.id, {
      limit: req.query.limit,
      offset: req.query.offset,
      unreadOnly,
    });
    return success(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getUnreadCount(req, res, next) {
  try {
    const unread_count = await notificationModel.getUnreadCount(req.user.id);
    return success(res, { unread_count });
  } catch (err) {
    return next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const notifId = req.body && req.body.notification_id ? req.body.notification_id : null;
    const result = await notificationModel.markRead(req.user.id, notifId);
    if (!result) {
      return error(res, 'Notification not found', 404);
    }
    return success(res, result, 'Notifications marked as read');
  } catch (err) {
    return next(err);
  }
}

async function markOneRead(req, res, next) {
  try {
    const result = await notificationModel.markRead(req.user.id, req.params.id);
    if (!result) {
      return error(res, 'Notification not found', 404);
    }
    return success(res, result, 'Notification marked as read');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markAllRead,
  markOneRead,
};
