const drawingModel = require('../../models/drawingModel');
const libraryModel = require('../../models/libraryModel');
const postModel = require('../../models/postModel');
const commentModel = require('../../models/commentModel');
const { uploadFile } = require('../../utils/storage');
const { stripBaseUrl } = require('../../utils/url');
const { formatDrawingForUser, formatPostForUser } = require('../../utils/formatters');
const { success, error } = require('../../utils/response');

async function createPost(req, res, next) {
  try {
    const { drawing_id, library_id, reference_image_url, caption, post_image_url } = req.body;
    const postFile = req.file || (req.files && req.files.post_image && req.files.post_image[0]);
    const refFile = req.files && req.files.reference_image && req.files.reference_image[0];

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

    if (!resolvedDrawingId && !resolvedRefUrl) {
      return error(res, 'drawing_id or reference_image is required', 422);
    }

    const imageUrl = postFile
      ? await uploadFile(postFile, `users/${req.user.id}/posts`)
      : stripBaseUrl(post_image_url, req);

    if (!imageUrl) {
      return error(res, 'post_image file or post_image_url is required', 422);
    }

    const post = await postModel.create({
      userId: req.user.id,
      drawingId: resolvedDrawingId,
      referenceImageUrl: resolvedRefUrl,
      postImageUrl: imageUrl,
      caption: caption ? String(caption).trim() : null,
    });

    const isProUser = Boolean(req.user && req.user.is_pro);
    return success(res, { post: formatPostForUser(post, isProUser, []) }, 'Artwork posted to public feed', 201);
  } catch (err) {
    return next(err);
  }
}

async function listPosts(req, res, next) {
  try {
    const { user_id, drawing_id, sort, limit, offset } = req.query;
    const currentUserId = req.user ? req.user.id : null;
    const isProUser = Boolean(req.user && req.user.is_pro);
    const posts = await postModel.findAll({
      userId: user_id,
      drawingId: drawing_id,
      currentUserId,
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
    return success(res, { posts: formatted });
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

module.exports = { createPost, listPosts, getPostById, recreateFromPost, deletePost, toggleLike };
