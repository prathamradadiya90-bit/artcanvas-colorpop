const drawingModel = require('../../models/drawingModel');
const favoriteModel = require('../../models/favoriteModel');
const { success, error } = require('../../utils/response');

async function getFavorites(req, res, next) {
  try {
    const items = await favoriteModel.findByUser(req.user.id);
    return success(res, { favorites: items });
  } catch (err) {
    return next(err);
  }
}

async function addFavorite(req, res, next) {
  try {
    const { drawing_id } = req.body;
    if (!drawing_id) {
      return error(res, 'drawing_id is required', 422);
    }

    const drawing = await drawingModel.findById(drawing_id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing not found', 404);
    }

    const result = await favoriteModel.add(req.user.id, drawing.id);
    return success(res, result, 'Added to favorites', 201);
  } catch (err) {
    return next(err);
  }
}

async function toggleFavorite(req, res, next) {
  try {
    const { drawing_id } = req.body;
    if (!drawing_id) {
      return error(res, 'drawing_id is required', 422);
    }

    const drawing = await drawingModel.findById(drawing_id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing not found', 404);
    }

    const result = await favoriteModel.toggle(req.user.id, drawing.id);
    return success(
      res,
      result,
      result.is_favorite ? 'Added to favorites' : 'Removed from favorites'
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { getFavorites, addFavorite, toggleFavorite };
