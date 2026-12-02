const categoryModel = require('../../models/categoryModel');
const drawingModel = require('../../models/drawingModel');
const { formatDrawingForUser } = require('./drawingController');
const { SUBSCRIPTION_PLANS } = require('../../models/seedData');
const { success } = require('../../utils/response');

async function getHomeFeed(req, res, next) {
  try {
    const limitPerCategory = Number(req.query.limit) || 6;
    const [categories, drawings] = await Promise.all([
      categoryModel.findAll(),
      drawingModel.findAll({ limit: 200 }),
    ]);

    const isProUser = Boolean(req.user && req.user.is_pro);
    const yearlyPlan = SUBSCRIPTION_PLANS.find((p) => p.code === 'pro_yearly');

    const sections = categories.map((cat) => {
      const catDrawings = drawings
        .filter((d) => d.category_id === cat.id)
        .slice(0, limitPerCategory)
        .map((d) => formatDrawingForUser(d, isProUser));

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        drawings: catDrawings,
      };
    });

    return success(res, {
      is_pro_user: isProUser,
      pro_banner: isProUser
        ? null
        : {
            title: 'ColourPop Pro',
            subtitle: 'All drawings, colors & pro tools',
            cta_text: 'Try free',
            price_label: yearlyPlan ? `₹${yearlyPlan.price_inr.toLocaleString('en-IN')}/yr` : '₹1,999/yr',
            plan_code: 'pro_yearly',
          },
      sections,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getHomeFeed };
