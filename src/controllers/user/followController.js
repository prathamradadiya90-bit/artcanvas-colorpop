const userModel = require('../../models/userModel');
const followModel = require('../../models/followModel');
const { parsePositiveInt } = require('../../utils/params');
const { success, error } = require('../../utils/response');

async function getUserProfile(req, res, next) {
  try {
    const targetUserId = parsePositiveInt(req.params.id, 'user_id');
    const targetUser = await userModel.findById(targetUserId);
    if (!targetUser) {
      return error(res, 'User not found', 404);
    }

    const currentUserId = req.user ? req.user.id : null;
    const [counts, followStats] = await Promise.all([
      userModel.getProfileCounts(targetUserId),
      followModel.getFollowStats(targetUserId, currentUserId),
    ]);

    return success(res, {
      user: {
        id: targetUser.id,
        name: targetUser.name,
        username: targetUser.username || null,
        bio: targetUser.bio || null,
        avatar_url: targetUser.avatar_url || null,
        is_pro: Boolean(targetUser.is_pro),
      },
      counts,
      is_following: followStats.is_following,
      is_followed_by: followStats.is_followed_by,
    });
  } catch (err) {
    return next(err);
  }
}

async function followUser(req, res, next) {
  try {
    const result = await followModel.follow(req.user.id, req.params.id);
    if (!result) return error(res, 'User not found', 404);
    return success(res, result, 'User followed');
  } catch (err) {
    return next(err);
  }
}

async function unfollowUser(req, res, next) {
  try {
    const result = await followModel.unfollow(req.user.id, req.params.id);
    if (!result) return error(res, 'User not found', 404);
    return success(res, result, 'User unfollowed');
  } catch (err) {
    return next(err);
  }
}

async function toggleFollowUser(req, res, next) {
  try {
    const result = await followModel.toggleFollow(req.user.id, req.params.id);
    if (!result) return error(res, 'User not found', 404);
    return success(res, result, result.following ? 'User followed' : 'User unfollowed');
  } catch (err) {
    return next(err);
  }
}

function makeFollowListHandler(mode) {
  return async function handleFollowList(req, res, next) {
    try {
      const currentUserId = req.user ? req.user.id : null;
      const result = await followModel.listFollowList({
        mode,
        targetUserId: req.params.id,
        currentUserId,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      if (!result) return error(res, 'User not found', 404);
      return success(res, result);
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  getUserProfile,
  followUser,
  unfollowUser,
  toggleFollowUser,
  listFollowers: makeFollowListHandler('followers'),
  listFollowing: makeFollowListHandler('following'),
};
