const express = require('express');
const { authenticate, optionalAuth } = require('../../middleware/auth');
const drawingController = require('../../controllers/user/drawingController');
const { makeCommentHandlers } = require('../../controllers/user/commentController');

const router = express.Router();
const drawingComments = makeCommentHandlers('drawing');

router.get('/categories', drawingController.listCategories);
router.get('/trending', optionalAuth, drawingController.getTrending);
router.get('/suggestions', optionalAuth, drawingController.getSuggestions);
router.get('/', optionalAuth, drawingController.listDrawings);
router.get('/:id/recommended', optionalAuth, drawingController.getRecommendedPosts);
router.get('/:id/comments', optionalAuth, drawingComments.listComments);
router.post('/:id/comments', authenticate, drawingComments.addComment);
router.get('/:id/comments/:commentId/replies', optionalAuth, drawingComments.listReplies);
router.post('/:id/comments/:commentId/replies', authenticate, drawingComments.addReply);
router.post('/:id/comments/:commentId/like', authenticate, drawingComments.toggleCommentLike);
router.delete('/:id/comments/:commentId', authenticate, drawingComments.deleteComment);
router.get('/:id', optionalAuth, drawingController.getDrawingById);

module.exports = router;
