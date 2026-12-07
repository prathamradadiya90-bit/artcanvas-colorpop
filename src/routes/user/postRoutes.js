const express = require('express');
const { authenticate, optionalAuth } = require('../../middleware/auth');
const upload = require('../../middleware/upload');
const postController = require('../../controllers/user/postController');
const { makeCommentHandlers } = require('../../controllers/user/commentController');

const router = express.Router();
const postComments = makeCommentHandlers('post');

router.get('/', optionalAuth, postController.listPosts);
router.get('/pops', optionalAuth, postController.listPops);
router.get('/inspirations', authenticate, postController.listMyInspirations);
router.get('/report-reasons', postController.getReportReasons);
router.get('/:id/recreate', optionalAuth, postController.recreateFromPost);
router.post('/:id/play', optionalAuth, postController.recordPlay);
router.post('/:id/inspiration', authenticate, postController.toggleInspiration);
router.delete('/:id/inspiration', authenticate, postController.removeInspiration);
router.post('/:id/report', authenticate, postController.reportPost);
router.get('/:id/comments', optionalAuth, postComments.listComments);
router.post('/:id/comments', authenticate, postComments.addComment);
router.get('/:id/comments/:commentId/replies', optionalAuth, postComments.listReplies);
router.post('/:id/comments/:commentId/replies', authenticate, postComments.addReply);
router.post('/:id/comments/:commentId/like', authenticate, postComments.toggleCommentLike);
router.delete('/:id/comments/:commentId', authenticate, postComments.deleteComment);
router.get('/:id', optionalAuth, postController.getPostById);
router.post(
  '/',
  authenticate,
  upload.postMedia.fields([
    { name: 'post_image', maxCount: 1 },
    { name: 'reference_image', maxCount: 1 },
    { name: 'timelapse_video', maxCount: 1 },
  ]),
  postController.createPost
);
router.delete('/:id', authenticate, postController.deletePost);
router.post('/:id/like', authenticate, postController.toggleLike);
router.get('/:id/like', authenticate, postController.toggleLike);

module.exports = router;
