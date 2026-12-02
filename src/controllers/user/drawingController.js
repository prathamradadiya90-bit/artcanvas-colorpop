const categoryModel = require('../../models/categoryModel');
const drawingModel = require('../../models/drawingModel');
const postModel = require('../../models/postModel');
const catalogMetaModel = require('../../models/catalogMetaModel');
const { success, error } = require('../../utils/response');

function formatDrawingForUser(drawing, isProUser) {
  const isLocked = Boolean(drawing.is_pro && !isProUser);
  if (isLocked) {
    return {
      ...drawing,
      line_art_url: null,
      reference_image_url: null,
      is_locked: true,
    };
  }
  return {
    ...drawing,
    is_locked: false,
  };
}

async function listCategories(req, res, next) {
  try {
    const clientTs = req.query.timestamp || req.headers['if-modified-since'];
    const { changed, timestamp } = await catalogMetaModel.checkIfChanged(clientTs);
    if (!changed) {
      return success(res, { changed: false, timestamp }, 'No catalog changes since timestamp');
    }

    const categories = await categoryModel.findAll();
    const mapped =
      req.query.fields === 'minimal'
        ? categories.map((c) => ({ id: c.id, name: c.name }))
        : categories;

    return success(res, { changed: true, timestamp, categories: mapped });
  } catch (err) {
    return next(err);
  }
}

async function listDrawings(req, res, next) {
  try {
    const clientTs = req.query.timestamp || req.headers['if-modified-since'];
    const { changed, timestamp } = await catalogMetaModel.checkIfChanged(clientTs);
    if (!changed) {
      return success(res, { changed: false, timestamp }, 'No catalog changes since timestamp');
    }

    const { category_id, search, is_pro, sort, limit = 30, offset = 0 } = req.query;
    const isProFilter = is_pro === 'true' ? true : is_pro === 'false' ? false : undefined;
    const isProUser = Boolean(req.user && req.user.is_pro);

    const drawings = await drawingModel.findAll({
      categoryId: category_id,
      search,
      isPro: isProFilter,
      sort,
      limit,
      offset,
    });

    const data = drawings.map((d) => formatDrawingForUser(d, isProUser));

    return success(res, { changed: true, timestamp, drawings: data });
  } catch (err) {
    return next(err);
  }
}

async function getTrending(req, res, next) {
  try {
    const limit = Number(req.query.limit) || 20;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const drawings = await drawingModel.findAll({ sort: 'trending', limit });

    const data = drawings.map((d) => formatDrawingForUser(d, isProUser));

    return success(res, { drawings: data });
  } catch (err) {
    return next(err);
  }
}

async function getDrawingById(req, res, next) {
  try {
    const drawing = await drawingModel.findById(req.params.id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing not found', 404);
    }

    await drawingModel.incrementViews(drawing.id);
    const isProUser = Boolean(req.user && req.user.is_pro);
    const currentUserId = req.user ? req.user.id : null;

    const recommendedPosts = await postModel.findAll({
      drawingId: drawing.id,
      excludeUserId: currentUserId,
      currentUserId,
      sort: 'popular',
      limit: 10,
      offset: 0,
    });

    return success(res, {
      drawing: formatDrawingForUser(
        { ...drawing, views_count: drawing.views_count + 1 },
        isProUser
      ),
      recommended_posts: recommendedPosts,
    });
  } catch (err) {
    return next(err);
  }
}

async function getRecommendedPosts(req, res, next) {
  try {
    const drawing = await drawingModel.findById(req.params.id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing not found', 404);
    }

    const { limit = 20, offset = 0, sort = 'popular' } = req.query;
    const currentUserId = req.user ? req.user.id : null;

    const recommendedPosts = await postModel.findAll({
      drawingId: drawing.id,
      excludeUserId: currentUserId,
      currentUserId,
      sort,
      limit,
      offset,
    });

    return success(res, {
      drawing_id: drawing.id,
      recommended_posts: recommendedPosts,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listCategories,
  listDrawings,
  getTrending,
  getDrawingById,
  getRecommendedPosts,
  formatDrawingForUser,
};
