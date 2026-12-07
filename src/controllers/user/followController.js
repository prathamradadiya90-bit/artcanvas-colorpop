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
        is_private: Boolean(targetUser.is_private),
        is_pro: Boolean(targetUser.is_pro),
      },
      counts,
      follow_status: followStats.follow_status,
      is_following: followStats.is_following,
      is_requested: followStats.is_requested,
      is_followed_by: followStats.is_followed_by,
      has_pending_request_from: followStats.has_pending_request_from,
    });
  } catch (err) {
    return next(err);
  }
}

async function followUser(req, res, next) {
  try {
    const result = await followModel.follow(req.user.id, req.params.id);
    if (!result) return error(res, 'User not found', 404);
    const msg = result.requested ? 'Follow request sent' : 'User followed';
    return success(res, result, msg);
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
    const msg = result.requested
      ? 'Follow request sent'
      : result.following
        ? 'User followed'
        : 'User unfollowed';
    return success(res, result, msg);
  } catch (err) {
    return next(err);
  }
}

async function listFollowRequests(req, res, next) {
  try {
    const result = await followModel.listFollowList({
      mode: 'requests',
      targetUserId: req.user.id,
      currentUserId: req.user.id,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    return success(res, result);
  } catch (err) {
    return next(err);
  }
}

async function acceptFollowRequest(req, res, next) {
  try {
    const result = await followModel.acceptFollowRequest(req.user.id, req.params.id);
    if (!result) return error(res, 'Follow request not found', 404);
    return success(res, result, 'Follow request accepted');
  } catch (err) {
    return next(err);
  }
}

async function declineFollowRequest(req, res, next) {
  try {
    const result = await followModel.declineFollowRequest(req.user.id, req.params.id);
    if (!result) return error(res, 'Follow request not found', 404);
    return success(res, result, 'Follow request declined');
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

async function searchUsers(req, res, next) {
  try {
    const currentUserId = req.user ? req.user.id : null;
    const users = await userModel.searchUsers({
      search: req.query.search || '',
      currentUserId,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    return success(res, { users });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  searchUsers,
  getUserProfile,
  followUser,
  unfollowUser,
  toggleFollowUser,
  listFollowRequests,
  acceptFollowRequest,
  declineFollowRequest,
  listFollowers: makeFollowListHandler('followers'),
  listFollowing: makeFollowListHandler('following'),
};
