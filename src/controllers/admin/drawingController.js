const categoryModel = require('../../models/categoryModel');
const drawingModel = require('../../models/drawingModel');
const { uploadFile } = require('../../utils/storage');
const { stripBaseUrl } = require('../../utils/url');
const { success, error } = require('../../utils/response');

async function listDrawings(req, res, next) {
  try {
    const { category_id, search, limit = 100, offset = 0 } = req.query;
    const drawings = await drawingModel.findAll({
      categoryId: category_id,
      search,
      limit,
      offset,
      includeInactive: true,
    });
    return success(res, { drawings });
  } catch (err) {
    return next(err);
  }
}

async function createDrawing(req, res, next) {
  try {
    const { title, category_id, is_pro } = req.body;
    if (!title || typeof title !== 'string' || !title.trim() || !category_id) {
      return error(res, 'Non-empty title and category_id are required', 422);
    }

    const category = await categoryModel.findById(category_id);
    if (!category) {
      return error(res, 'Category not found', 404);
    }

    const files = req.files || {};
    const lineArtFile = files.line_art ? files.line_art[0] : null;
    const referenceFile = files.reference_image ? files.reference_image[0] : null;
    const thumbFile = files.thumbnail ? files.thumbnail[0] : null;

    const lineArtUrl = lineArtFile
      ? await uploadFile(lineArtFile, 'drawings/line-art')
      : stripBaseUrl(req.body.line_art_url, req);

    const referenceImageUrl = referenceFile
      ? await uploadFile(referenceFile, 'drawings/reference')
      : stripBaseUrl(req.body.reference_image_url, req);

    const thumbnailUrl = thumbFile
      ? await uploadFile(thumbFile, 'drawings/thumbnails')
      : stripBaseUrl(req.body.thumbnail_url, req) || referenceImageUrl;

    if (!lineArtUrl || !referenceImageUrl) {
      return error(
        res,
        'Both line_art (blank border image) and reference_image (colored image) are required',
        422
      );
    }

    const drawing = await drawingModel.create({
      title,
      category_id: category.id,
      line_art_url: lineArtUrl,
      reference_image_url: referenceImageUrl,
      thumbnail_url: thumbnailUrl,
      is_pro: is_pro === true || is_pro === 'true',
    });

    return success(res, { drawing }, 'Drawing created', 201);
  } catch (err) {
    return next(err);
  }
}

async function updateDrawing(req, res, next) {
  try {
    const existing = await drawingModel.findById(req.params.id);
    if (!existing) {
      return error(res, 'Drawing not found', 404);
    }

    const files = req.files || {};
    const fields = {};

    if (req.body.title !== undefined) {
      if (typeof req.body.title !== 'string' || !req.body.title.trim()) {
        return error(res, 'title cannot be empty', 422);
      }
      fields.title = req.body.title;
    }
    if (req.body.category_id !== undefined) {
      const cat = await categoryModel.findById(req.body.category_id);
      if (!cat) {
        return error(res, 'Category not found', 404);
      }
      fields.category_id = cat.id;
    }
    if (req.body.is_pro !== undefined) fields.is_pro = req.body.is_pro === true || req.body.is_pro === 'true';
    if (req.body.is_active !== undefined) fields.is_active = req.body.is_active === true || req.body.is_active === 'true';

    if (files.line_art && files.line_art[0]) {
      fields.line_art_url = await uploadFile(files.line_art[0], 'drawings/line-art');
    } else if (req.body.line_art_url) {
      fields.line_art_url = stripBaseUrl(req.body.line_art_url, req);
    }

    if (files.reference_image && files.reference_image[0]) {
      fields.reference_image_url = await uploadFile(files.reference_image[0], 'drawings/reference');
    } else if (req.body.reference_image_url) {
      fields.reference_image_url = stripBaseUrl(req.body.reference_image_url, req);
    }

    if (files.thumbnail && files.thumbnail[0]) {
      fields.thumbnail_url = await uploadFile(files.thumbnail[0], 'drawings/thumbnails');
    } else if (req.body.thumbnail_url) {
      fields.thumbnail_url = stripBaseUrl(req.body.thumbnail_url, req);
    } else if (
      fields.reference_image_url &&
      (!existing.thumbnail_url ||
        existing.thumbnail_url === existing.reference_image_url ||
        existing.thumbnail_url.startsWith('/uploads/'))
    ) {
      fields.thumbnail_url = fields.reference_image_url;
    }

    const updated = await drawingModel.update(req.params.id, fields);
    return success(res, { drawing: updated }, 'Drawing updated');
  } catch (err) {
    return next(err);
  }
}

async function deleteDrawing(req, res, next) {
  try {
    const deleted = await drawingModel.remove(req.params.id);
    if (!deleted) {
      return error(res, 'Drawing not found', 404);
    }
    return success(res, null, 'Drawing deleted');
  } catch (err) {
    return next(err);
  }
}

module.exports = { listDrawings, createDrawing, updateDrawing, deleteDrawing };
