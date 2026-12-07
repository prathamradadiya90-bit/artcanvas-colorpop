const categoryModel = require('../../models/categoryModel');
const drawingModel = require('../../models/drawingModel');
const postModel = require('../../models/postModel');
const commentModel = require('../../models/commentModel');
const favoriteModel = require('../../models/favoriteModel');
const catalogMetaModel = require('../../models/catalogMetaModel');
const { formatDrawingForUser, formatPostForUser } = require('../../utils/formatters');
const { success, error } = require('../../utils/response');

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
    const currentUserId = req.user ? req.user.id : null;

    const [drawings, favoriteSet] = await Promise.all([
      drawingModel.findAll({
        categoryId: category_id,
        search,
        isPro: isProFilter,
        sort,
        limit,
        offset,
      }),
      favoriteModel.getFavoriteSet(currentUserId),
    ]);

    const data = drawings.map((d) => formatDrawingForUser(d, isProUser, favoriteSet));

    return success(res, { changed: true, timestamp, drawings: data });
  } catch (err) {
    return next(err);
  }
}

async function getTrending(req, res, next) {
  try {
    const limit = Number(req.query.limit) || 20;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const currentUserId = req.user ? req.user.id : null;
    const [drawings, favoriteSet] = await Promise.all([
      drawingModel.findAll({ sort: 'trending', limit }),
      favoriteModel.getFavoriteSet(currentUserId),
    ]);
    const recentCommentsMap = await commentModel.getRecentByTargets({
      targetType: 'drawing',
      targetIds: drawings.map((d) => d.id),
      currentUserId,
    });

    const data = drawings.map((d) => ({
      ...formatDrawingForUser(d, isProUser, favoriteSet),
      recent_comments: recentCommentsMap.get(d.id) || [],
    }));

    return success(res, { drawings: data });
  } catch (err) {
    return next(err);
  }
}

async function getSuggestions(req, res, next) {
  try {
    const excludeDrawingId = req.query.exclude_drawing_id || req.query.drawing_id || null;
    let preferredCategoryId = req.query.category_id || null;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const currentUserId = req.user ? req.user.id : null;

    if (excludeDrawingId && !preferredCategoryId) {
      const sourceDrawing = await drawingModel.findById(excludeDrawingId);
      if (sourceDrawing) {
        preferredCategoryId = sourceDrawing.category_id;
      }
    }

    const [drawings, favoriteSet] = await Promise.all([
      drawingModel.findSuggestions({
        excludeDrawingId,
        categoryId: preferredCategoryId,
        limit: req.query.limit,
        offset: req.query.offset,
      }),
      favoriteModel.getFavoriteSet(currentUserId),
    ]);

    return success(res, {
      drawings: drawings.map((d) => formatDrawingForUser(d, isProUser, favoriteSet)),
    });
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

    const [recommendedPosts, recentDrawingComments, favoriteSet] = await Promise.all([
      postModel.findAll({
        drawingId: drawing.id,
        excludeUserId: currentUserId,
        currentUserId,
        sort: 'popular',
        limit: 10,
        offset: 0,
      }),
      commentModel.getRecentByTargets({
        targetType: 'drawing',
        targetIds: [drawing.id],
        currentUserId,
      }),
      favoriteModel.getFavoriteSet(currentUserId),
    ]);

    const recentPostComments = await commentModel.getRecentByTargets({
      targetType: 'post',
      targetIds: recommendedPosts.map((p) => p.id),
      currentUserId,
    });

    return success(res, {
      drawing: {
        ...formatDrawingForUser(
          { ...drawing, views_count: drawing.views_count + 1 },
          isProUser,
          favoriteSet
        ),
        recent_comments: recentDrawingComments.get(drawing.id) || [],
      },
      recommended_posts: recommendedPosts.map((p) =>
        formatPostForUser(p, isProUser, recentPostComments.get(p.id) || [])
      ),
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
    const isProUser = Boolean(req.user && req.user.is_pro);
    const currentUserId = req.user ? req.user.id : null;

    const recommendedPosts = await postModel.findAll({
      drawingId: drawing.id,
      excludeUserId: currentUserId,
      currentUserId,
      sort,
      limit,
      offset,
    });

    const recentPostComments = await commentModel.getRecentByTargets({
      targetType: 'post',
      targetIds: recommendedPosts.map((p) => p.id),
      currentUserId,
    });

    return success(res, {
      drawing_id: drawing.id,
      recommended_posts: recommendedPosts.map((p) =>
        formatPostForUser(p, isProUser, recentPostComments.get(p.id) || [])
      ),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listCategories,
  listDrawings,
  getTrending,
  getSuggestions,
  getDrawingById,
  getRecommendedPosts,
  formatDrawingForUser,
};
