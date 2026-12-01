const drawingModel = require('../../models/drawingModel');
const libraryModel = require('../../models/libraryModel');
const { uploadFile } = require('../../utils/storage');
const { success, error } = require('../../utils/response');

async function getLibrary(req, res, next) {
  try {
    const items = await libraryModel.findByUser(req.user.id);
    return success(res, { items });
  } catch (err) {
    return next(err);
  }
}

async function saveToLibrary(req, res, next) {
  try {
    const { drawing_id, fill_data, is_completed, colored_image_url } = req.body;
    if (!drawing_id) {
      return error(res, 'drawing_id is required', 422);
    }

    const drawing = await drawingModel.findById(drawing_id);
    if (!drawing) {
      return error(res, 'Drawing not found', 404);
    }

    let uploadedUrl = colored_image_url || null;
    if (req.file) {
      uploadedUrl = await uploadFile(req.file, `users/${req.user.id}/colored`);
    }

    let parsedFillData = {};
    if (fill_data) {
      parsedFillData = typeof fill_data === 'string' ? JSON.parse(fill_data) : fill_data;
    }

    const entry = await libraryModel.upsert({
      userId: req.user.id,
      drawingId: drawing.id,
      coloredImageUrl: uploadedUrl,
      fillData: parsedFillData,
      isCompleted: is_completed === true || is_completed === 'true',
    });

    return success(res, { item: entry }, 'Artwork saved to library', 201);
  } catch (err) {
    return next(err);
  }
}

async function deleteFromLibrary(req, res, next) {
  try {
    const deleted = await libraryModel.remove(req.params.id, req.user.id);
    if (!deleted) {
      return error(res, 'Library item not found', 404);
    }
    return success(res, null, 'Artwork removed from library');
  } catch (err) {
    return next(err);
  }
}

module.exports = { getLibrary, saveToLibrary, deleteFromLibrary };
