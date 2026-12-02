# ColourPop API — Postman Testing Guide

Set a Postman environment variable `base_url`:
- **Local**: `http://localhost:5000`
- **Render**: `https://<your-render-service-name>.onrender.com`

Save the JWT returned from login/register into `{{token}}` (and admin JWT into `{{admin_token}}`).

---

## 1. Health Check
- **GET** `{{base_url}}/health`

---

## 2. Authentication (User)

### Register
- **POST** `{{base_url}}/api/v1/user/auth/register`
- **Headers**: `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "name": "Test Artist",
  "email": "artist@example.com",
  "password": "password123"
}
```

### Login
- **POST** `{{base_url}}/api/v1/user/auth/login`
- **Headers**: `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "email": "demo@colorpop.app",
  "password": "User@123"
}
```

### Google / Firebase Sign-In *(Added Today)*
- **POST** `{{base_url}}/api/v1/user/auth/google` *(or `/api/v1/user/auth/firebase`)*
- **Headers**: `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "id_token": "<firebase_id_token_or_google_id_token>"
}
```

---

## 3. Home, Categories & Drawings

### Home Feed (with Timestamp Sync)
- **GET** `{{base_url}}/api/v1/user/home`
- **With Sync Timestamp**: `{{base_url}}/api/v1/user/home?timestamp=2026-12-02T09:00:00.000Z`
- **Lightweight Timestamp Check**: `GET {{base_url}}/api/v1/user/home/timestamp`
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- Returns `changed: false` when Admin has not modified categories or drawings since `timestamp`.

### Category List (Full)
- **GET** `{{base_url}}/api/v1/user/drawings/categories`

### Category List (ID & Name Only) *(Added Today)*
- **GET** `{{base_url}}/api/v1/user/drawings/categories?fields=minimal`

### Trending Drawings (Sorted by Likes & Views)
- **GET** `{{base_url}}/api/v1/user/drawings/trending?limit=20`

### Drawings by Category / Search
- **GET** `{{base_url}}/api/v1/user/drawings?category_id=1&search=Moon&limit=30&offset=0`

### Single Drawing Detail + Recommended Artworks *(Updated Today)*
- **GET** `{{base_url}}/api/v1/user/drawings/1`
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`
- Returns `drawing` (`line_art_url`, `reference_image_url`, `thumbnail_url`) and `recommended_posts` (colored artworks by other users).

### Recommended Artworks by Other Users (Paginated) *(Added Today)*
- **GET** `{{base_url}}/api/v1/user/drawings/1/recommended?sort=popular&limit=20&offset=0`
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

---

## 4. Public Community Posts & Likes *(Added Today)*

### Publish Colored Artwork to Public Feed
- **POST** `{{base_url}}/api/v1/user/posts`
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (form-data)**:
  - `drawing_id`: `1` (Text)
  - `caption`: `My Moon Glow coloring!` (Text, optional)
  - `post_image`: *(File)* **OR** `post_image_url`: `https://example.com/my-art.png` (Text)

### Get All Public Posts
- **GET** `{{base_url}}/api/v1/user/posts?sort=latest&limit=30&offset=0`
- **Optional Query Filters**: `drawing_id=1`, `user_id=2`, `sort=popular`
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### Get Single Post
- **GET** `{{base_url}}/api/v1/user/posts/1`
- **Headers** *(optional)*: `Authorization: Bearer {{token}}`

### Toggle Like on a Post
- **POST** `{{base_url}}/api/v1/user/posts/1/like` *(or **GET** `{{base_url}}/api/v1/user/posts/1/like`)*
- **Headers**: `Authorization: Bearer {{token}}`

### Delete Own Post
- **DELETE** `{{base_url}}/api/v1/user/posts/1`
- **Headers**: `Authorization: Bearer {{token}}`

---

## 5. Favorites *(Added Today)*

### Get My Favorites
- **GET** `{{base_url}}/api/v1/user/favorites`
- **Headers**: `Authorization: Bearer {{token}}`

### Add to Favorites
- **POST** `{{base_url}}/api/v1/user/favorites`
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "drawing_id": 1
}
```

### Toggle Favorite
- **POST** `{{base_url}}/api/v1/user/favorites/toggle`
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "drawing_id": 1
}
```

---

## 6. User Library (Private Saved Drawings)

### Get My Drawings
- **GET** `{{base_url}}/api/v1/user/library`
- **Headers**: `Authorization: Bearer {{token}}`

### Save / Update Drawing
- **POST** `{{base_url}}/api/v1/user/library`
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (form-data or raw JSON)**:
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

### Delete Saved Drawing
- **DELETE** `{{base_url}}/api/v1/user/library/1`
- **Headers**: `Authorization: Bearer {{token}}`

---

## 7. Profile & Live Counts *(Updated Today)*

### Get Profile + Live Counts
- **GET** `{{base_url}}/api/v1/user/profile`
- **Headers**: `Authorization: Bearer {{token}}`
- Returns `user` + `counts` (`posts_count`, `drawings_count`, `favorites_count`, `likes_count`).

### Update Profile (`PUT` or `PATCH`)
- **PUT** `{{base_url}}/api/v1/user/profile`
- **Headers**: `Authorization: Bearer {{token}}`
- **Body (form-data)**:
  - `name`: `Updated Artist` (Text)
  - `avatar`: *(File, optional)*

---

## 8. Subscriptions (ColourPop Pro)

### Get Plans
- **GET** `{{base_url}}/api/v1/user/subscription/plans`

### Get Subscription Status
- **GET** `{{base_url}}/api/v1/user/subscription/status`
- **Headers**: `Authorization: Bearer {{token}}`

### Start Free Trial
- **POST** `{{base_url}}/api/v1/user/subscription/start-trial`
- **Headers**: `Authorization: Bearer {{token}}`

### Subscribe
- **POST** `{{base_url}}/api/v1/user/subscription/subscribe`
- **Headers**: `Authorization: Bearer {{token}}`, `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "plan_code": "pro_yearly"
}
```

---

## 9. Admin APIs

### Admin Login
- **POST** `{{base_url}}/api/v1/admin/auth/login`
- **Headers**: `Content-Type: application/json`
- **Body (raw JSON)**:
```json
{
  "email": "admin@colorpop.app",
  "password": "Admin@123"
}
```

### Dashboard Stats
- **GET** `{{base_url}}/api/v1/admin/dashboard/stats`
- **Headers**: `Authorization: Bearer {{admin_token}}`

### Categories CRUD
- **GET** `{{base_url}}/api/v1/admin/categories`
- **POST** `{{base_url}}/api/v1/admin/categories` (`{ "name": "Mandala", "display_order": 4 }`)
- **PATCH** `{{base_url}}/api/v1/admin/categories/1`
- **DELETE** `{{base_url}}/api/v1/admin/categories/1`

### Drawings CRUD
- **GET** `{{base_url}}/api/v1/admin/drawings`
- **POST** `{{base_url}}/api/v1/admin/drawings` *(form-data: `title`, `category_id`, `is_pro`, `line_art` file, `reference_image` file, `thumbnail` file — or `line_art_url`, `reference_image_url`, `thumbnail_url`)*
- **PATCH** `{{base_url}}/api/v1/admin/drawings/1`
- **DELETE** `{{base_url}}/api/v1/admin/drawings/1`
