const deviceModel = require('../../models/deviceModel');
const { success } = require('../../utils/response');

async function registerDevice(req, res, next) {
  try {
    const { token, platform } = req.body || {};
    const device = await deviceModel.registerDevice({
      userId: req.user.id,
      token,
      platform,
    });
    return success(res, { device }, 'Device registered for push notifications', 201);
  } catch (err) {
    return next(err);
  }
}

async function unregisterDevice(req, res, next) {
  try {
    const token = (req.body && req.body.token) || req.query.token;
    const removed = await deviceModel.unregisterDevice({
      userId: req.user.id,
      token,
    });
    return success(res, { removed }, removed ? 'Device unregistered' : 'Device token not found');
  } catch (err) {
    return next(err);
  }
}

module.exports = { registerDevice, unregisterDevice };
