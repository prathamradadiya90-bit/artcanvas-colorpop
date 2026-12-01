const categoryModel = require('../../models/categoryModel');
const { success, error } = require('../../utils/response');

async function listCategories(_req, res, next) {
  try {
    const categories = await categoryModel.findAll({ includeInactive: true });
    return success(res, { categories });
  } catch (err) {
    return next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const { name, display_order = 0, is_active = true } = req.body;
    const category = await categoryModel.create({ name, display_order, is_active });
    return success(res, { category }, 'Category created', 201);
  } catch (err) {
    return next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const updated = await categoryModel.update(req.params.id, req.body);
    if (!updated) {
      return error(res, 'Category not found', 404);
    }
    return success(res, { category: updated }, 'Category updated');
  } catch (err) {
    return next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const deleted = await categoryModel.remove(req.params.id);
    if (!deleted) {
      return error(res, 'Category not found', 404);
    }
    return success(res, null, 'Category deleted');
  } catch (err) {
    return next(err);
  }
}

module.exports = { listCategories, createCategory, updateCategory, deleteCategory };
