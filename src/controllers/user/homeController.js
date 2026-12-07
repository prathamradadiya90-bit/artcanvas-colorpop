const categoryModel = require('../../models/categoryModel');
const drawingModel = require('../../models/drawingModel');
const favoriteModel = require('../../models/favoriteModel');
const catalogMetaModel = require('../../models/catalogMetaModel');
const { formatDrawingForUser } = require('./drawingController');
const { SUBSCRIPTION_PLANS } = require('../../models/seedData');
const { success } = require('../../utils/response');

async function getCatalogTimestamp(_req, res, next) {
  try {
    const timestamp = await catalogMetaModel.getTimestamp();
    return success(res, { timestamp });
  } catch (err) {
    return next(err);
  }
}

async function getHomeFeed(req, res, next) {
  try {
    const clientTs = req.query.timestamp || req.headers['if-modified-since'];
    const { changed, timestamp } = await catalogMetaModel.checkIfChanged(clientTs);

    if (!changed) {
      return success(res, { changed: false, timestamp }, 'No catalog changes since timestamp');
    }

    const limitPerCategory = Number(req.query.limit) || 6;
    const currentUserId = req.user ? req.user.id : null;
    const [categories, drawings, favoriteSet] = await Promise.all([
      categoryModel.findAll(),
      drawingModel.findAll({ limit: 200 }),
      favoriteModel.getFavoriteSet(currentUserId),
    ]);

    const isProUser = Boolean(req.user && req.user.is_pro);
    const yearlyPlan = SUBSCRIPTION_PLANS.find((p) => p.code === 'pro_yearly');

    const sections = categories.map((cat) => {
      const catDrawings = drawings
        .filter((d) => d.category_id === cat.id)
        .slice(0, limitPerCategory)
        .map((d) => formatDrawingForUser(d, isProUser, favoriteSet));

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        drawings: catDrawings,
      };
    });

    return success(res, {
      changed: true,
      timestamp,
      is_pro_user: isProUser,
      pro_banner: isProUser
        ? null
        : {
            title: 'ART Canvas Draw Paint Color Pro',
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

module.exports = { getHomeFeed, getCatalogTimestamp };
