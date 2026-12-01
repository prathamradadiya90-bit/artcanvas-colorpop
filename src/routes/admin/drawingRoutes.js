const express = require('express');
const { authenticate, requireAdmin } = require('../../middleware/auth');
const upload = require('../../middleware/upload');
const drawingController = require('../../controllers/admin/drawingController');

const router = express.Router();

const drawingUploads = upload.fields([
  { name: 'line_art', maxCount: 1 },
  { name: 'reference_image', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 },
]);

router.use(authenticate, requireAdmin);
router.get('/', drawingController.listDrawings);
router.post('/', drawingUploads, drawingController.createDrawing);
router.patch('/:id', drawingUploads, drawingController.updateDrawing);
router.delete('/:id', drawingController.deleteDrawing);

module.exports = router;
