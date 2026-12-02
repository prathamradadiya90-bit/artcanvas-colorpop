const express = require('express');
const { authenticate, optionalAuth } = require('../../middleware/auth');
const upload = require('../../middleware/upload');
const postController = require('../../controllers/user/postController');

const router = express.Router();

router.get('/', optionalAuth, postController.listPosts);
router.get('/:id', optionalAuth, postController.getPostById);
router.post('/', authenticate, upload.single('post_image'), postController.createPost);
router.delete('/:id', authenticate, postController.deletePost);
router.post('/:id/like', authenticate, postController.toggleLike);
router.get('/:id/like', authenticate, postController.toggleLike);

module.exports = router;
