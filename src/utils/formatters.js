function formatDrawingForUser(drawing, isProUser) {
  const isLocked = Boolean(drawing.is_pro && !isProUser);
  const base = {
    ...drawing,
    comments_count: drawing.comments_count || 0,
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

  const drawing = formatDrawingForUser(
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
  );

  return {
    ...rest,
    reference_image_url: drawing.reference_image_url,
    is_custom_reference: !post.drawing_id,
    comments_count: post.comments_count || 0,
    recent_comments: recentComments,
    drawing,
  };
}

module.exports = { formatDrawingForUser, formatPostForUser };
