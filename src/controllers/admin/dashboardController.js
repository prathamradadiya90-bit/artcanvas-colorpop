const userModel = require('../../models/userModel');
const categoryModel = require('../../models/categoryModel');
const drawingModel = require('../../models/drawingModel');
const subscriptionModel = require('../../models/subscriptionModel');
const { success } = require('../../utils/response');

async function getStats(_req, res, next) {
  try {
    const [totalUsers, categories, totalDrawings, activeSubscriptions] = await Promise.all([
      userModel.countAll(),
      categoryModel.findAll({ includeInactive: true }),
      drawingModel.countAll(),
      subscriptionModel.countActive(),
    ]);

    return success(res, {
      total_users: totalUsers,
      total_categories: categories.length,
      total_drawings: totalDrawings,
      active_subscriptions: activeSubscriptions,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getStats };
