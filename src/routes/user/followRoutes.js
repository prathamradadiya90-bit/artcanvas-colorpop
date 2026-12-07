const express = require('express');
const { authenticate, optionalAuth } = require('../../middleware/auth');
const followController = require('../../controllers/user/followController');
const postController = require('../../controllers/user/postController');

const router = express.Router();

router.get('/', optionalAuth, followController.searchUsers);
router.get('/follow-requests', authenticate, followController.listFollowRequests);
router.get('/:id', optionalAuth, followController.getUserProfile);
router.get('/:id/inspirations', optionalAuth, postController.listUserInspirations);
router.get('/:id/followers', optionalAuth, followController.listFollowers);
router.get('/:id/following', optionalAuth, followController.listFollowing);
router.post('/:id/follow', authenticate, followController.followUser);
router.delete('/:id/follow', authenticate, followController.unfollowUser);
router.post('/:id/follow/toggle', authenticate, followController.toggleFollowUser);
router.post('/:id/follow-request/accept', authenticate, followController.acceptFollowRequest);
router.post('/:id/follow-request/decline', authenticate, followController.declineFollowRequest);

module.exports = router;
