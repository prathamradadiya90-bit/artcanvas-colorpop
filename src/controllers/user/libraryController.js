const drawingModel = require('../../models/drawingModel');
const libraryModel = require('../../models/libraryModel');
const { uploadFile } = require('../../utils/storage');
const { stripBaseUrl } = require('../../utils/url');
const { success, error } = require('../../utils/response');

function parseFillData(fillData) {
  if (!fillData) return {};
  return typeof fillData === 'string' ? JSON.parse(fillData) : fillData;
}

async function getLibrary(req, res, next) {
  try {
    const items = await libraryModel.findByUser(req.user.id);
    return success(res, { items });
  } catch (err) {
    return next(err);
  }
}

async function getLibraryItem(req, res, next) {
  try {
    const item = await libraryModel.findByIdOwned(req.params.id, req.user.id);
    if (!item) {
      return error(res, 'Library item not found', 404);
    }
    return success(res, { item });
  } catch (err) {
    return next(err);
  }
}

async function saveToLibrary(req, res, next) {
  try {
    const { drawing_id, fill_data, is_completed, colored_image_url, reference_image_url, library_id } = req.body;
    const hasColoredUpload = Boolean(req.file || (req.files && req.files.colored_image && req.files.colored_image[0]));
    if (!drawing_id && (reference_image_url || library_id || hasColoredUpload || colored_image_url)) {
      return saveReferenceDrawing(req, res, next);
    }
    if (!drawing_id) {
      return error(res, 'drawing_id is required', 422);
    }

    const drawing = await drawingModel.findById(drawing_id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing not found', 404);
    }

    if (drawing.is_pro && !req.user.is_pro) {
      return error(res, 'ART Canvas Draw Paint Color Pro subscription required for this drawing', 403);
    }

    const uploadedFile = req.file || (req.files && req.files.colored_image && req.files.colored_image[0]);
    let uploadedUrl = stripBaseUrl(colored_image_url, req) || null;
    if (uploadedFile) {
      uploadedUrl = await uploadFile(uploadedFile, `users/${req.user.id}/colored`);
    }

    let parsedFillData;
    try {
      parsedFillData = parseFillData(fill_data);
    } catch (_err) {
      return error(res, 'Invalid JSON in fill_data', 400);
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

async function saveReferenceDrawing(req, res, next) {
  try {
    const { library_id, title, reference_image_url, colored_image_url, fill_data, is_completed } = req.body;
    const refFile = req.files && req.files.reference_image && req.files.reference_image[0];
    const coloredFile = req.file || (req.files && req.files.colored_image && req.files.colored_image[0]);

    const refUrl = refFile
      ? await uploadFile(refFile, `users/${req.user.id}/references`)
      : stripBaseUrl(reference_image_url, req) || null;

    const coloredUrl = coloredFile
      ? await uploadFile(coloredFile, `users/${req.user.id}/colored`)
      : stripBaseUrl(colored_image_url, req) || null;

    let parsedFillData;
    try {
      parsedFillData = parseFillData(fill_data);
    } catch (_err) {
      return error(res, 'Invalid JSON in fill_data', 400);
    }

    const hasFillData = Boolean(
      parsedFillData && typeof parsedFillData === 'object' && Object.keys(parsedFillData).length > 0
    );

    if (!library_id && !refUrl && !coloredUrl && !hasFillData) {
      return error(res, 'reference_image, colored_image, or fill_data is required', 422);
    }

    const defaultTitle = refUrl ? 'Custom Reference' : 'Freehand Drawing';
    const entry = await libraryModel.saveCustomReference({
      userId: req.user.id,
      libraryId: library_id || null,
      title: title || (library_id ? undefined : defaultTitle),
      referenceImageUrl: refUrl,
      coloredImageUrl: coloredUrl,
      fillData: parsedFillData,
      isCompleted: is_completed === true || is_completed === 'true',
    });

    if (!entry) {
      return error(res, 'Custom reference drawing not found', 404);
    }

    return success(
      res,
      { item: entry },
      library_id ? 'Reference drawing updated' : 'Reference drawing saved to library',
      library_id ? 200 : 201
    );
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

module.exports = { getLibrary, getLibraryItem, saveToLibrary, saveReferenceDrawing, deleteFromLibrary };
