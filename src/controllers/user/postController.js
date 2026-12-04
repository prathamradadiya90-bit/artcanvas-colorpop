const drawingModel = require('../../models/drawingModel');
const postModel = require('../../models/postModel');
const { uploadFile } = require('../../utils/storage');
const { stripBaseUrl } = require('../../utils/url');
const { success, error } = require('../../utils/response');

async function createPost(req, res, next) {
  try {
    const { drawing_id, caption, post_image_url } = req.body;
    if (!drawing_id) {
      return error(res, 'drawing_id is required', 422);
    }

    const drawing = await drawingModel.findById(drawing_id);
    if (!drawing || !drawing.is_active) {
      return error(res, 'Drawing not found', 404);
    }

    if (drawing.is_pro && !req.user.is_pro) {
      return error(res, 'ART Canvas Draw Paint Color Pro subscription required for this drawing', 403);
    }

    const imageUrl = req.file
      ? await uploadFile(req.file, `users/${req.user.id}/posts`)
      : stripBaseUrl(post_image_url, req);

    if (!imageUrl) {
      return error(res, 'post_image file or post_image_url is required', 422);
    }

    const post = await postModel.create({
      userId: req.user.id,
      drawingId: drawing.id,
      postImageUrl: imageUrl,
      caption: caption ? String(caption).trim() : null,
    });

    return success(res, { post }, 'Artwork posted to public feed', 201);
  } catch (err) {
    return next(err);
  }
}

async function listPosts(req, res, next) {
  try {
    const { user_id, drawing_id, sort, limit, offset } = req.query;
    const posts = await postModel.findAll({
      userId: user_id,
      drawingId: drawing_id,
      currentUserId: req.user ? req.user.id : null,
      sort,
      limit,
      offset,
    });
    return success(res, { posts });
  } catch (err) {
    return next(err);
  }
}

async function getPostById(req, res, next) {
  try {
    const post = await postModel.findById(
      req.params.id,
      req.user ? req.user.id : null
    );
    if (!post) {
      return error(res, 'Post not found', 404);
    }
    return success(res, { post });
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

module.exports = { createPost, listPosts, getPostById, deletePost, toggleLike };
