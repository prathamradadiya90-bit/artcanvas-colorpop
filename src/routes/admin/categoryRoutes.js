const express = require('express');
const { authenticate, requireAdmin } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const categoryController = require('../../controllers/admin/categoryController');

const router = express.Router();

router.use(authenticate, requireAdmin);
router.get('/', categoryController.listCategories);
router.post('/', validate({ name: 'required|string|min:2|max:100' }), categoryController.createCategory);
router.patch('/:id', categoryController.updateCategory);
router.delete('/:id', categoryController.deleteCategory);

module.exports = router;
