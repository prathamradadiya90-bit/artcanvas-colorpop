# ART Canvas Draw Paint Color API — Postman Guide

Set Postman environment variables:
- `base_url`: `http://localhost:5000` *(local)* or `https://artcanvas-colorpop.onrender.com` *(Render)*
- `token`: User JWT from Google Sign-In
- `admin_token`: Admin JWT from Admin Login

---

## 1. Health Check

### `GET {{base_url}}/health`
Checks server health and uptime.

---

## 2. Authentication (User)

### `POST {{base_url}}/api/v1/user/auth/google`
Google Sign-In via Firebase ID token.
- **Headers**: `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "id_token": "<firebase_id_token>"
}
```

---

## 3. Home, Categories & Drawings

### `GET {{base_url}}/api/v1/user/home`
Home feed with categories, drawings (each includes `is_favorite`), and Pro banner.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `timestamp=2026-12-02T09:00:00.000Z` *(returns `changed: false` if unchanged)*, `limit=6` *(drawings per category)*

### `GET {{base_url}}/api/v1/user/home/timestamp`
Lightweight catalog timestamp check.

### `GET {{base_url}}/api/v1/user/categories`
List all active categories *(alias: `GET {{base_url}}/api/v1/user/drawings/categories`)*.
- **Query** *(optional)*: `fields=minimal` *(ID & name only)*, `timestamp=...`

### `GET {{base_url}}/api/v1/user/drawings/categories`
List all active categories.
- **Query** *(optional)*: `fields=minimal` *(ID & name only)*, `timestamp=...`

### `GET {{base_url}}/api/v1/user/drawings/trending`
Trending drawings sorted by likes & views. Includes `is_favorite`, `comments_count`, and `recent_comments`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=20`

### `GET {{base_url}}/api/v1/user/drawings/suggestions`
"Other drawings you might enjoy" — suggests active drawings excluding the current drawing, prioritizing the same category, with `is_favorite`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `exclude_drawing_id=1&category_id=1&limit=10&offset=0` *(also accepts `drawing_id` instead of `exclude_drawing_id`)*

### `GET {{base_url}}/api/v1/user/drawings`
Filter & search drawings (each includes `is_favorite`).
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `category_id=1&search=Moon&is_pro=false&sort=latest&limit=30&offset=0`

### `GET {{base_url}}/api/v1/user/drawings/:id`
Single drawing detail (`line_art_url`, `reference_image_url`, `thumbnail_url`, `is_favorite`, `comments_count`, `recent_comments`) + `recommended_posts`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/drawings/:id/recommended`
Paginated community artworks for a drawing.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `sort=popular&limit=20&offset=0`

---

## 4. Drawing / Trending Card Comments, Replies & Likes

### `GET {{base_url}}/api/v1/user/drawings/:id/comments`
List top-level comments on a drawing (each includes `likes_count`, `replies_count`, `is_liked`, and `recent_replies`).
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `POST {{base_url}}/api/v1/user/drawings/:id/comments`
Add a comment on a drawing (pass optional `parent_comment_id` to reply).
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "content": "Love this trending template!"
}
```

### `GET {{base_url}}/api/v1/user/drawings/:id/comments/:commentId/replies`
List all replies for a comment chronologically.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `POST {{base_url}}/api/v1/user/drawings/:id/comments/:commentId/replies`
Reply to a drawing comment (1-level Instagram thread).
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "content": "Me too!"
}
```

### `POST {{base_url}}/api/v1/user/drawings/:id/comments/:commentId/like`
Toggle like on a drawing comment.
- **Headers**: `Authorization: Bearer {{token}}`

### `DELETE {{base_url}}/api/v1/user/drawings/:id/comments/:commentId`
Delete your own drawing comment or reply.
- **Headers**: `Authorization: Bearer {{token}}`

---

## 5. Community Posts, Recreate, Likes & Comments

### `POST {{base_url}}/api/v1/user/posts`
Publish colored artwork or drawing timelapse to the public feed (from a template `drawing_id`, a custom `reference_image` / `reference_image_url`, `library_id`, or **pure freehand** without any template/reference). Returns `drawing_id`, `reference_image_url`, `is_custom_reference`, `is_freehand`, `has_timelapse`, `timelapse_video_url`, `media_type`, and `drawing` details (`null` for freehand).
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (`form-data` or raw JSON)**:
  - `drawing_id`: `1` *(optional)*
  - `library_id`: `1` *(optional; pulls `drawing_id` or `reference_image_url` from your library)*
  - `reference_image`: *(File)* **or** `reference_image_url`: `https://example.com/ref.png` *(optional)*
  - `caption`: `My Moon Glow coloring!` *(optional; **max 200 characters**, returns `400` if longer)*
  - `post_image`: *(File)* **or** `post_image_url`: `https://example.com/my-art.png` *(required; for video posts, this is the last/final frame cover image)*
  - `include_timelapse`: `true` or `false` *(toggle button: when `true`, `timelapse_video` or `timelapse_video_url` is required; when `false`, video is omitted)*
  - `timelapse_video`: *(Video file: MP4, MOV, WEBM, M4V, 3GP, max 50 MB)* **or** `timelapse_video_url`: `https://example.com/timelapse.mp4`
  - `colors_used`: `["#5B3A29", "#0E2F44"]` *(optional array or comma-separated hex colors for card palette strip)*
  - `tools_used`: `["bucket", "brush", "pen"]` *(optional array or comma-separated tool names)*

### `GET {{base_url}}/api/v1/user/posts`
**Feed Tab** — List & search public posts (`Popular`, `Tops`, `Recent`, `Following`). Each post includes `is_liked`, `is_inspiration`, `is_following_author`, `author_follow_status`, `colors_used`, `tools_used`, and `share_url`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `tab=feed|pops&sort=popular|tops|recent|following&search=moon&drawing_id=1&user_id=2&limit=30&offset=0`

### `GET {{base_url}}/api/v1/user/posts/pops`
**Pops Tab (Reels)** — Vertical video feed returning only posts with drawing timelapse videos (`has_timelapse: true`). Supports `search` & `sort=popular|tops|recent|following`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `sort=popular|tops|recent|following&search=moon&drawing_id=1&user_id=2&limit=30&offset=0`

### `POST {{base_url}}/api/v1/user/posts/:id/play`
Increment `plays_count` when a user taps play on a Feed video or views a Pop.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/posts/:id/inspiration`
Toggle Save / Remove post in **Inspirations** (works for both Feed and Pops posts). Returns `{ post_id, saved, is_inspiration }`.
- **Headers**: `Authorization: Bearer {{token}}`

### `DELETE {{base_url}}/api/v1/user/posts/:id/inspiration`
Explicitly remove a post from your Inspirations.
- **Headers**: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/posts/report-reasons`
List standard report reasons (`inappropriate`, `spam`, `harassment`, `copyright`, `misleading`, `other`).

### `POST {{base_url}}/api/v1/user/posts/:id/report`
Report a Feed or Pops post (`What do you want to do? -> Report`). Rejects self-reports (`400`) and duplicate reports (`409`).
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON, optional)**:
```json
{
  "reason": "inappropriate",
  "details": "Optional extra details"
}
```

### `GET {{base_url}}/api/v1/user/posts/:id`
Get a single post with `drawing` template details and `recent_comments`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/posts/:id/recreate`
Get the linked drawing template (`{ post_id, drawing_id, drawing }`) to open directly in the canvas editor (`403 PRO_REQUIRED` if Pro template & free user).
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/posts/:id/like`
Toggle like on a post *(also supports `GET`)*.
- **Headers**: `Authorization: Bearer {{token}}`

### `DELETE {{base_url}}/api/v1/user/posts/:id`
Delete your own post.
- **Headers**: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/posts/:id/comments`
List top-level comments on a post (each includes `likes_count`, `replies_count`, `is_liked`, and `recent_replies`).
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `POST {{base_url}}/api/v1/user/posts/:id/comments`
Add a comment on a post — or pass `parent_comment_id` (root comment ID **or** an existing reply ID to reply to a reply; 1-level Instagram thread).
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "content": "Great coloring!"
}
```
*(Or `{ "content": "@demo_artist Thanks!", "parent_comment_id": 2 }` to reply to a comment/reply.)*

### `GET {{base_url}}/api/v1/user/posts/:id/comments/:commentId/replies`
List all replies for a root comment chronologically.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `POST {{base_url}}/api/v1/user/posts/:id/comments/:commentId/replies`
Reply to a post comment **or reply to an existing reply** (`:commentId` can be either the root comment ID or a reply ID; flattens 1-level Instagram-style under the root comment and notifies the target reply's author).
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "content": "Thank you!"
}
```

### `POST {{base_url}}/api/v1/user/posts/:id/comments/:commentId/like`
Toggle like on a post comment.
- **Headers**: `Authorization: Bearer {{token}}`

### `DELETE {{base_url}}/api/v1/user/posts/:id/comments/:commentId`
Delete your own post comment or reply.
- **Headers**: `Authorization: Bearer {{token}}`

---

## 6. Notifications (Instagram-style Activity Feed)

Covers `post_like`, `post_comment`, `comment_reply`, `comment_like`, `follow`, `follow_request`, and `follow_accepted` events.

### `GET {{base_url}}/api/v1/user/notifications`
List notifications with actor info (`actor_name`, `actor_username`, `actor_avatar_url`), `actor_is_following`, `actor_follow_status`, `actor_is_followed_by`, `incoming_follow_request` (shows Accept/Decline when `true`), `message`, post/drawing metadata, and `unread_count`.
- **Headers**: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0&unread_only=true`

### `GET {{base_url}}/api/v1/user/notifications/unread-count`
Get unread notification badge count (`{ unread_count }`).
- **Headers**: `Authorization: Bearer {{token}}`

### `PATCH {{base_url}}/api/v1/user/notifications/read`
Mark all unread notifications as read *(or pass `{ "notification_id": 1 }` to mark one)*.
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON, optional)**:
```json
{
  "notification_id": 1
}
```

### `PATCH {{base_url}}/api/v1/user/notifications/:id/read`
Mark a single notification as read.
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/devices`
Register or refresh an FCM device token for Firebase push notifications (covers all 7 types: `post_like`, `comment_like`, `post_comment`, `comment_reply`, `follow`, `follow_request`, `follow_accepted`).
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "token": "<fcm_token>",
  "platform": "android"
}
```

### `DELETE {{base_url}}/api/v1/user/devices`
Unregister an FCM device token on logout.
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "token": "<fcm_token>"
}
```

---

## 7. Profile & Username (Instagram-style)

### `GET {{base_url}}/api/v1/user/profile`
Get current user (`name`, unique `username`, `bio`, `is_private`, `avatar_url`, `is_pro`) + live `counts` (`posts_count`, `drawings_count`, `favorites_count`, `likes_count`, `followers_count`, `following_count`, `inspirations_count`).
- **Headers**: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/profile/inspirations`
List posts saved in your Profile **Inspirations** section (works for both Feed & Pops posts; optional `?tab=all|pops`). Also available at `GET {{base_url}}/api/v1/user/posts/inspirations`.
- **Headers**: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/profile/check-username`
Check if a username is valid & available (`{ valid, username, available, reason }`).
- **Headers**: `Authorization: Bearer {{token}}`
- **Query**: `username=fresh_artist.99`

### `PATCH {{base_url}}/api/v1/user/profile`
Update profile *(also supports `PUT`)*.
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (`form-data` or raw JSON)**:
  - `name`: `Color Artist` *(1–60 chars, non-unique)*
  - `username`: `demo.artist_1` *(unique, 3–30 chars, lowercase `a-z`, `0-9`, `.`, `_`)*
  - `bio`: `Digital painter & mandala lover` *(max 150 chars; `""` or `null` clears it)*
  - `is_private`: `true` or `false` *(optional; private accounts require follow request approval)*
  - `avatar`: *(File, optional)*

---

## 8. Follow, User Search, Followers/Following & Public Profiles (Instagram-style)

### `GET {{base_url}}/api/v1/user/users`
Search users/artists by `name` or `@username` (for the Feed Search icon `🔍`). Each item includes `is_following` and `follow_status`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `search=demo&limit=20&offset=0`

### `GET {{base_url}}/api/v1/user/users/:id`
Get any user's public profile (`id`, `name`, `username`, `bio`, `is_private`, `avatar_url`, `is_pro`), live `counts` (`followers_count`, `following_count`, `inspirations_count`, `posts_count`, `likes_count`), `follow_status`, `is_following`, `is_requested`, and `is_followed_by`.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/users/:id/inspirations`
List posts saved in user `:id`'s Profile **Inspirations** section (`?tab=all|pops&limit=30&offset=0`).
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/users/:id/follow`
Follow a user (or follow back from notifications/followers list). Sends a `follow` notification to `:id`.
- **Headers**: `Authorization: Bearer {{token}}`

### `DELETE {{base_url}}/api/v1/user/users/:id/follow`
Unfollow a user.
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/users/:id/follow/toggle`
Toggle follow/unfollow on a user.
- **Headers**: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/users/:id/followers`
List a user's followers (each user includes `is_following` and `is_followed_by` so UI can show **Follow Back** or **Following**).
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `GET {{base_url}}/api/v1/user/users/:id/following`
List users that `:id` is following.
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `GET {{base_url}}/api/v1/user/users/follow-requests`
List pending incoming follow requests for your private account.
- **Headers**: `Authorization: Bearer {{token}}`
- **Query** *(optional)*: `limit=30&offset=0`

### `POST {{base_url}}/api/v1/user/users/:id/follow-request/accept`
Accept a pending follow request from user `:id`. Converts it to an accepted follow and sends a `follow_accepted` notification to `:id`.
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/users/:id/follow-request/decline`
Decline a pending follow request from user `:id` and remove its `follow_request` notification.
- **Headers**: `Authorization: Bearer {{token}}`

---

## 9. Favorites

### `GET {{base_url}}/api/v1/user/favorites`
List user's favorite drawings.
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/favorites`
Add a drawing to favorites.
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "drawing_id": 1
}
```

### `POST {{base_url}}/api/v1/user/favorites/toggle`
Toggle favorite status for a drawing.
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "drawing_id": 1
}
```

---

## 10. User Library (Private Saved Drawings)

### `GET {{base_url}}/api/v1/user/library`
List user's saved artworks (template, custom reference, and freehand drawings).
- **Headers**: `Authorization: Bearer {{token}}`

### `GET {{base_url}}/api/v1/user/library/:id`
Get a single saved library item by ID (used when tapping **Brush** to re-edit on the Saved screen).
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/library`
Save or update drawing progress for a template `drawing_id` *(if `drawing_id` is omitted, automatically routes to custom reference / freehand save)*.
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (`form-data` or raw JSON)**:
```json
{
  "drawing_id": 1,
  "colored_image_url": "https://example.com/colored.png",
  "fill_data": {
    "layers": [{ "region": 1, "color": "#FF5733" }]
  },
  "is_completed": true
}
```
*(Or upload a file field named `colored_image` via `form-data`.)*

### `POST {{base_url}}/api/v1/user/library/reference`
Save or update a **custom reference** drawing OR a **pure freehand** drawing (pass `library_id` to update existing).
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (`form-data` or raw JSON)**:
  - `title`: `My Pet Dog Sketch` *(optional; defaults to `"Custom Reference"` or `"Freehand Drawing"`)*
  - `reference_image`: *(File)* **or** `reference_image_url`: `https://example.com/ref.png` *(optional — omit for pure freehand)*
  - `library_id`: `1` *(optional; pass when updating progress)*
  - `colored_image`: *(File)* **or** `colored_image_url`: `https://example.com/drawn.png` *(optional; required with `fill_data` if no `reference_image`)*
  - `fill_data`: `{ "strokes": 12 }` *(optional)*
  - `is_completed`: `true` *(optional)*

### `DELETE {{base_url}}/api/v1/user/library/:id`
Delete a saved drawing from library.
- **Headers**: `Authorization: Bearer {{token}}`

---

## 11. Subscriptions (ART Canvas Pro)

### `GET {{base_url}}/api/v1/user/subscription/plans`
List available Pro plans.

### `GET {{base_url}}/api/v1/user/subscription/status`
Get current user's subscription status.
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/subscription/start-trial`
Activate free Pro trial.
- **Headers**: `Authorization: Bearer {{token}}`

### `POST {{base_url}}/api/v1/user/subscription/subscribe`
Subscribe to a Pro plan.
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "plan_code": "pro_yearly"
}
```

---

## 12. Admin APIs

### `POST {{base_url}}/api/v1/admin/auth/login`
Admin login.
- **Headers**: `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "email": "admin@colorpop.app",
  "password": "Admin@123"
}
```

### `GET {{base_url}}/api/v1/admin/dashboard/stats`
Get admin dashboard stats.
- **Headers**: `Authorization: Bearer {{admin_token}}`

### `GET {{base_url}}/api/v1/admin/categories`
List all categories *(Admin)*.
- **Headers**: `Authorization: Bearer {{admin_token}}`

### `POST {{base_url}}/api/v1/admin/categories`
Create a category.
- **Headers**: `Authorization: Bearer {{admin_token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "name": "Mandala",
  "display_order": 4
}
```

### `PATCH {{base_url}}/api/v1/admin/categories/:id`
Update a category.
- **Headers**: `Authorization: Bearer {{admin_token}}`, `Content-Type: application/json`
- **Body (raw JSON, any fields)**:
```json
{
  "name": "Mandala",
  "display_order": 4,
  "is_active": true
}
```

### `DELETE {{base_url}}/api/v1/admin/categories/:id`
Delete a category.
- **Headers**: `Authorization: Bearer {{admin_token}}`

### `GET {{base_url}}/api/v1/admin/drawings`
List all drawings *(Admin, includes inactive)*.
- **Headers**: `Authorization: Bearer {{admin_token}}`
- **Query** *(optional)*: `category_id=1&search=Sunflower&limit=100&offset=0`

### `POST {{base_url}}/api/v1/admin/drawings`
Create a drawing (`form-data`: `title`, `category_id`, `is_pro`, `line_art` file, `reference_image` file, optional `thumbnail` file — or `line_art_url`, `reference_image_url`, `thumbnail_url` in JSON).
- **Headers**: `Authorization: Bearer {{admin_token}}`

### `PATCH {{base_url}}/api/v1/admin/drawings/:id`
Update a drawing (`form-data` or raw JSON). If `reference_image` / `reference_image_url` is updated without sending `thumbnail`, `thumbnail_url` automatically syncs when the old thumbnail was missing, equal to the old reference, or an old `/uploads/...` path.
- **Headers**: `Authorization: Bearer {{admin_token}}`
- **Body (`form-data` or raw JSON, all optional)**:
  - `title`: `Sunflower Updated`
  - `category_id`: `12`
  - `is_pro`: `false`
  - `is_active`: `true`
  - `line_art`: *(File)* or `line_art_url`
  - `reference_image`: *(File)* or `reference_image_url`
  - `thumbnail`: *(File)* or `thumbnail_url`

### `DELETE {{base_url}}/api/v1/admin/drawings/:id`
Delete a drawing.
- **Headers**: `Authorization: Bearer {{admin_token}}`
