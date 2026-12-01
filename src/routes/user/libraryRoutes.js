const express = require('express');
const { authenticate } = require('../../middleware/auth');
const upload = require('../../middleware/upload');
const libraryController = require('../../controllers/user/libraryController');

const router = express.Router();

router.use(authenticate);
router.get('/', libraryController.getLibrary);
router.post('/', upload.single('colored_image'), libraryController.saveToLibrary);
router.delete('/:id', libraryController.deleteFromLibrary);

module.exports = router;
