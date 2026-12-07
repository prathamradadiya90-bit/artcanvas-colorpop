const drawingModel = require('../../models/drawingModel');
const libraryModel = require('../../models/libraryModel');
const postModel = require('../../models/postModel');
const commentModel = require('../../models/commentModel');
const inspirationModel = require('../../models/inspirationModel');
const reportModel = require('../../models/reportModel');
const { uploadFile } = require('../../utils/storage');
const { stripBaseUrl } = require('../../utils/url');
const { formatDrawingForUser, formatPostForUser } = require('../../utils/formatters');
const { success, error } = require('../../utils/response');

const MAX_CAPTION_LENGTH = 200;

function parseStringArray(raw) {
  if (!raw) return [];
  let arr = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    arr = trimmed.startsWith('[') ? JSON.parse(trimmed) : trimmed.split(',');
  }
  if (!Array.isArray(arr)) return [];
  return arr.map((item) => String(item).trim()).filter(Boolean).slice(0, 30);
}

async function createPost(req, res, next) {
  try {
    const {
      drawing_id,
      library_id,
      reference_image_url,
      caption,
      post_image_url,
      include_timelapse,
      timelapse_video_url,
      colors_used,
      tools_used,
    } = req.body;

    const trimmedCaption = caption !== undefined && caption !== null ? String(caption).trim() : '';
    if (trimmedCaption.length > MAX_CAPTION_LENGTH) {
      return error(res, `Caption must be at most ${MAX_CAPTION_LENGTH} characters`, 400);
    }

    const postFile = req.file || (req.files && req.files.post_image && req.files.post_image[0]);
    const refFile = req.files && req.files.reference_image && req.files.reference_image[0];
    const timelapseFile =
      req.files && req.files.timelapse_video && req.files.timelapse_video[0];

    let resolvedDrawingId = null;
    let resolvedRefUrl = refFile
      ? await uploadFile(refFile, `users/${req.user.id}/references`)
      : stripBaseUrl(reference_image_url, req) || null;

    if (drawing_id) {
      const drawing = await drawingModel.findById(drawing_id);
      if (!drawing || !drawing.is_active) {
        return error(res, 'Drawing not found', 404);
      }
      if (drawing.is_pro && !req.user.is_pro) {
        return error(res, 'ART Canvas Draw Paint Color Pro subscription required for this drawing', 403);
      }
      resolvedDrawingId = drawing.id;
    } else if (library_id) {
      const libItem = await libraryModel.findByIdOwned(library_id, req.user.id);
      if (!libItem) {
        return error(res, 'Library item not found', 404);
      }
      resolvedDrawingId = libItem.drawing_id || null;
      if (!resolvedRefUrl && !resolvedDrawingId) {
        resolvedRefUrl = libItem.reference_image_url || null;
      }
    }

    const imageUrl = postFile
      ? await uploadFile(postFile, `users/${req.user.id}/posts`)
      : stripBaseUrl(post_image_url, req);

    if (!imageUrl) {
      return error(res, 'post_image file or post_image_url is required', 422);
    }

    const toggleExplicitFalse = include_timelapse === false || include_timelapse === 'false';
    const toggleExplicitTrue = include_timelapse === true || include_timelapse === 'true';

    let timelapseUrl = null;
    let hasTimelapse = false;
    if (!toggleExplicitFalse) {
      timelapseUrl = timelapseFile
        ? await uploadFile(timelapseFile, `users/${req.user.id}/timelapses`)
        : stripBaseUrl(timelapse_video_url, req) || null;

      if (toggleExplicitTrue && !timelapseUrl) {
        return error(
          res,
          'timelapse_video file or timelapse_video_url is required when include_timelapse is true',
          422
        );
      }
      hasTimelapse = Boolean(timelapseUrl);
    }

    let parsedColors = [];
    let parsedTools = [];
    try {
      parsedColors = parseStringArray(colors_used);
      parsedTools = parseStringArray(tools_used);
    } catch (_err) {
      return error(res, 'Invalid JSON in colors_used or tools_used', 400);
    }

    const post = await postModel.create({
      userId: req.user.id,
      drawingId: resolvedDrawingId,
      referenceImageUrl: resolvedRefUrl,
      postImageUrl: imageUrl,
      timelapseVideoUrl: timelapseUrl,
      hasTimelapse,
      colorsUsed: parsedColors,
      toolsUsed: parsedTools,
      caption: trimmedCaption || null,
    });

    const isProUser = Boolean(req.user && req.user.is_pro);
    return success(res, { post: formatPostForUser(post, isProUser, []) }, 'Artwork posted to public feed', 201);
  } catch (err) {
    return next(err);
  }
}

async function listPostsByTab(req, res, next, forcedTab = null) {
  try {
    const { user_id, drawing_id, search, sort, limit, offset, tab: queryTab } = req.query;
    const tab = forcedTab || (queryTab === 'pops' ? 'pops' : 'feed');
    const currentUserId = req.user ? req.user.id : null;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const posts = await postModel.findAll({
      userId: user_id,
      drawingId: drawing_id,
      currentUserId,
      tab,
      search,
      sort,
      limit,
      offset,
    });
    const recentCommentsMap = await commentModel.getRecentByTargets({
      targetType: 'post',
      targetIds: posts.map((p) => p.id),
      currentUserId,
    });
    const formatted = posts.map((p) =>
      formatPostForUser(p, isProUser, recentCommentsMap.get(p.id) || [])
    );
    return success(res, { tab, posts: formatted });
  } catch (err) {
    return next(err);
  }
}

function listPosts(req, res, next) {
  return listPostsByTab(req, res, next, null);
}

function listPops(req, res, next) {
  return listPostsByTab(req, res, next, 'pops');
}

async function recordPlay(req, res, next) {
  try {
    const result = await postModel.incrementPlays(req.params.id);
    if (!result) {
      return error(res, 'Post not found', 404);
    }
    return success(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getPostById(req, res, next) {
  try {
    const currentUserId = req.user ? req.user.id : null;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const post = await postModel.findById(req.params.id, currentUserId);
    if (!post) {
      return error(res, 'Post not found', 404);
    }
    const recentCommentsMap = await commentModel.getRecentByTargets({
      targetType: 'post',
      targetIds: [post.id],
      currentUserId,
    });
    return success(res, {
      post: formatPostForUser(post, isProUser, recentCommentsMap.get(post.id) || []),
    });
  } catch (err) {
    return next(err);
  }
}

async function recreateFromPost(req, res, next) {
  try {
    const currentUserId = req.user ? req.user.id : null;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const post = await postModel.findById(req.params.id, currentUserId);
    if (!post) {
      return error(res, 'Post not found', 404);
    }

    if (!post.drawing_id) {
      const refUrl = post.drawing_reference_image_url || post.reference_image_url;
      if (!refUrl) {
        return error(res, 'Drawing template not found', 404);
      }
      return success(res, {
        post_id: post.id,
        drawing_id: null,
        reference_image_url: refUrl,
        is_custom_reference: true,
        drawing: formatDrawingForUser(
          {
            id: null,
            title: post.drawing_title || 'Custom Reference',
            thumbnail_url: refUrl,
            line_art_url: null,
            reference_image_url: refUrl,
            is_pro: false,
            is_active: true,
            is_custom_reference: true,
          },
          isProUser
        ),
      });
    }

    const drawing = await drawingModel.findById(post.drawing_id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing template not found', 404);
    }

    if (drawing.is_pro && !isProUser) {
      return res.status(403).json({
        success: false,
        message: 'ART Canvas Draw Paint Color Pro subscription required to recreate this drawing',
        code: 'PRO_REQUIRED',
      });
    }

    await drawingModel.incrementViews(drawing.id);
    return success(res, {
      post_id: post.id,
      drawing_id: drawing.id,
      drawing: formatDrawingForUser({ ...drawing, views_count: drawing.views_count + 1 }, isProUser),
    });
  } catch (err) {
    return next(err);
  }
}

async function deletePost(req, res, next) {
  try {
    const deleted = await postModel.removeOwned(req.params.id, req.user.id);
    if (!deleted) {
      return error(res, 'Post not found or you do not have permission to delete it', 404);
    }
    return success(res, null, 'Post deleted');
  } catch (err) {
    return next(err);
  }
}

async function toggleLike(req, res, next) {
  try {
    const result = await postModel.toggleLike(req.params.id, req.user.id);
    if (!result) {
      return error(res, 'Post not found', 404);
    }
    return success(
      res,
      result,
      result.liked ? 'Post liked' : 'Post unliked'
    );
  } catch (err) {
    return next(err);
  }
}

async function toggleInspiration(req, res, next) {
  try {
    const result = await inspirationModel.toggle(req.user.id, req.params.id);
    if (!result) return error(res, 'Post not found', 404);
    return success(
      res,
      result,
      result.saved ? 'Added to Inspirations' : 'Removed from Inspirations'
    );
  } catch (err) {
    return next(err);
  }
}

async function removeInspiration(req, res, next) {
  try {
    const result = await inspirationModel.setSaved(req.user.id, req.params.id, false);
    if (!result) return error(res, 'Post not found', 404);
    return success(res, result, 'Removed from Inspirations');
  } catch (err) {
    return next(err);
  }
}

async function listInspirationsForUser(targetUserId, req, res, next) {
  try {
    const currentUserId = req.user ? req.user.id : null;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const tab = req.query.tab === 'pops' ? 'pops' : 'all';
    const result = await inspirationModel.listByUser({
      targetUserId,
      currentUserId,
      tab,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    if (!result) return error(res, 'User not found', 404);

    const recentCommentsMap = await commentModel.getRecentByTargets({
      targetType: 'post',
      targetIds: result.posts.map((p) => p.id),
      currentUserId,
    });

    return success(res, {
      ...result,
      posts: result.posts.map((p) =>
        formatPostForUser(p, isProUser, recentCommentsMap.get(p.id) || [])
      ),
    });
  } catch (err) {
    return next(err);
  }
}

function listMyInspirations(req, res, next) {
  return listInspirationsForUser(req.user.id, req, res, next);
}

function listUserInspirations(req, res, next) {
  return listInspirationsForUser(req.params.id, req, res, next);
}

async function reportPost(req, res, next) {
  try {
    const result = await reportModel.createReport({
      postId: req.params.id,
      reporterId: req.user.id,
      reason: req.body && req.body.reason,
      details: req.body && req.body.details,
    });
    if (result.status === 'not_found') return error(res, 'Post not found', 404);
    return success(res, { report: result.report }, 'Post reported', 201);
  } catch (err) {
    return next(err);
  }
}

function getReportReasons(_req, res) {
  return success(res, { reasons: reportModel.REPORT_REASONS });
}

module.exports = {
  createPost,
  listPosts,
  listPops,
  getPostById,
  recreateFromPost,
  recordPlay,
  deletePost,
  toggleLike,
  toggleInspiration,
  removeInspiration,
  listMyInspirations,
  listUserInspirations,
  reportPost,
  getReportReasons,
};
