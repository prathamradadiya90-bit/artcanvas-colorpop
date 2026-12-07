const express = require('express');
const { authenticate } = require('../../middleware/auth');
const upload = require('../../middleware/upload');
const libraryController = require('../../controllers/user/libraryController');

const router = express.Router();

router.use(authenticate);
router.get('/', libraryController.getLibrary);
router.get('/:id', libraryController.getLibraryItem);
router.post('/', upload.single('colored_image'), libraryController.saveToLibrary);
router.post(
  '/reference',
  upload.fields([
    { name: 'reference_image', maxCount: 1 },
    { name: 'colored_image', maxCount: 1 },
  ]),
  libraryController.saveReferenceDrawing
);
router.delete('/:id', libraryController.deleteFromLibrary);

module.exports = router;
