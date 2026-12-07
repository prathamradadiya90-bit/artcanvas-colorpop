function formatDrawingForUser(drawing, isProUser, favoriteSet = null) {
  const isLocked = Boolean(drawing.is_pro && !isProUser);
  const isFavorite = favoriteSet ? favoriteSet.has(drawing.id) : Boolean(drawing.is_favorite);
  const base = {
    ...drawing,
    comments_count: drawing.comments_count || 0,
    is_favorite: isFavorite,
  };

  if (isLocked) {
    return {
      ...base,
      line_art_url: null,
      reference_image_url: null,
      is_locked: true,
    };
  }

  return {
    ...base,
    is_locked: false,
  };
}

function formatPostForUser(post, isProUser, recentComments = []) {
  const {
    drawing_thumbnail_url,
    drawing_line_art_url,
    drawing_reference_image_url,
    drawing_is_pro,
    drawing_is_active,
    ...rest
  } = post;

  const hasTemplateOrRef = Boolean(post.drawing_id || drawing_reference_image_url);
  const drawing = hasTemplateOrRef
    ? formatDrawingForUser(
        {
          id: post.drawing_id || null,
          title: post.drawing_title,
          thumbnail_url: drawing_thumbnail_url || null,
          line_art_url: drawing_line_art_url || null,
          reference_image_url: drawing_reference_image_url || null,
          is_pro: Boolean(drawing_is_pro),
          is_active: drawing_is_active !== undefined ? Boolean(drawing_is_active) : true,
          category_id: post.category_id || null,
          category_name: post.category_name || null,
          category_slug: post.category_slug || null,
          is_custom_reference: !post.drawing_id,
        },
        isProUser
      )
    : null;

  const hasTimelapse = Boolean(post.has_timelapse && post.timelapse_video_url);

  return {
    ...rest,
    timelapse_video_url: hasTimelapse ? post.timelapse_video_url : null,
    has_timelapse: hasTimelapse,
    media_type: hasTimelapse ? 'video' : 'image',
    colors_used: Array.isArray(post.colors_used) ? post.colors_used : [],
    tools_used: Array.isArray(post.tools_used) ? post.tools_used : [],
    plays_count: Number(post.plays_count || 0),
    is_liked: Boolean(post.is_liked),
    is_inspiration: Boolean(post.is_inspiration),
    is_following_author: Boolean(post.is_following_author),
    author_follow_status: post.author_follow_status || 'none',
    share_url: `/api/v1/user/posts/${post.id}`,
    reference_image_url: drawing ? drawing.reference_image_url : null,
    is_custom_reference: Boolean(!post.drawing_id && drawing && drawing.reference_image_url),
    is_freehand: !hasTemplateOrRef,
    comments_count: post.comments_count || 0,
    recent_comments: recentComments,
    drawing,
  };
}

module.exports = { formatDrawingForUser, formatPostForUser };
