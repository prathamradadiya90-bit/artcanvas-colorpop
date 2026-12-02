const express = require('express');
const { optionalAuth } = require('../../middleware/auth');
const drawingController = require('../../controllers/user/drawingController');

const router = express.Router();

router.get('/categories', drawingController.listCategories);
router.get('/trending', optionalAuth, drawingController.getTrending);
router.get('/', optionalAuth, drawingController.listDrawings);
router.get('/:id/recommended', optionalAuth, drawingController.getRecommendedPosts);
router.get('/:id', optionalAuth, drawingController.getDrawingById);

module.exports = router;
