const commentModel = require('../../models/commentModel');
const { success, error } = require('../../utils/response');

const MAX_COMMENT_LENGTH = 500;

function validateCommentContent(rawContent) {
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    return { error: 'Comment content is required' };
  }
  const content = rawContent.trim();
  if (content.length > MAX_COMMENT_LENGTH) {
    return { error: `Comment content must be at most ${MAX_COMMENT_LENGTH} characters` };
  }
  return { content };
}

function makeCommentHandlers(targetType) {
  const label = targetType === 'drawing' ? 'Drawing' : 'Post';

  async function listComments(req, res, next) {
    try {
      const currentUserId = req.user ? req.user.id : null;
      const result = await commentModel.listByTarget({
        targetType,
        targetId: req.params.id,
        currentUserId,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      if (!result) return error(res, `${label} not found`, 404);
      return success(res, result);
    } catch (err) {
      return next(err);
    }
  }

  async function listReplies(req, res, next) {
    try {
      const currentUserId = req.user ? req.user.id : null;
      const result = await commentModel.listReplies({
        targetType,
        targetId: req.params.id,
        commentId: req.params.commentId,
        currentUserId,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      if (!result) return error(res, 'Comment not found', 404);
      return success(res, result);
    } catch (err) {
      return next(err);
    }
  }

  async function createCommentOrReply(req, res, next, explicitParentId = null) {
    try {
      const { content, error: contentErr } = validateCommentContent(req.body && req.body.content);
      if (contentErr) return error(res, contentErr, 400);

      const parentCommentId = explicitParentId || (req.body && req.body.parent_comment_id) || null;
      const result = await commentModel.create({
        targetType,
        targetId: req.params.id,
        userId: req.user.id,
        content,
        parentCommentId,
      });

      if (result.notFound === 'target') return error(res, `${label} not found`, 404);
      if (result.notFound === 'parent') return error(res, 'Parent comment not found', 404);

      return success(
        res,
        result,
        parentCommentId ? 'Reply added' : 'Comment added',
        201
      );
    } catch (err) {
      return next(err);
    }
  }

  function addComment(req, res, next) {
    return createCommentOrReply(req, res, next, null);
  }

  function addReply(req, res, next) {
    return createCommentOrReply(req, res, next, req.params.commentId);
  }

  async function deleteComment(req, res, next) {
    try {
      const result = await commentModel.removeOwned({
        targetType,
        targetId: req.params.id,
        commentId: req.params.commentId,
        userId: req.user.id,
      });

      if (result.status === 'not_found') {
        return error(res, 'Comment not found', 404);
      }
      if (result.status === 'forbidden') {
        return error(res, 'You can only delete your own comments', 403);
      }
      return success(
        res,
        {
          deleted: true,
          comment_id: Number(req.params.commentId),
          comments_count: result.comments_count,
        },
        'Comment deleted'
      );
    } catch (err) {
      return next(err);
    }
  }

  async function toggleCommentLike(req, res, next) {
    try {
      const result = await commentModel.toggleLike({
        targetType,
        targetId: req.params.id,
        commentId: req.params.commentId,
        userId: req.user.id,
      });
      if (!result) return error(res, 'Comment not found', 404);
      return success(res, result, result.liked ? 'Comment liked' : 'Comment unliked');
    } catch (err) {
      return next(err);
    }
  }

  return {
    listComments,
    listReplies,
    addComment,
    addReply,
    deleteComment,
    toggleCommentLike,
  };
}

module.exports = { makeCommentHandlers };
