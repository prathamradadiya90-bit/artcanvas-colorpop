# ColourPop Backend — Bug & Security Audit Report

**Date:** 2026-12-03  
**Scope:** `src/` routes, controllers, middleware, models, `schema.sql`, config, and Render deployment behavior.

---

## Summary

| Severity | Count | Key Areas |
| --- | --- | --- |
| **Critical** | 2 | Unverified Pro subscription bypass, fresh DB `schema.sql` crash |
| **High** | 4 | Stale `is_pro` access after expiry, missing `/assets/samples/` & ephemeral `/uploads/`, hardcoded JWT fallback secret, SVG upload XSS risk on S3 |
| **Medium** | 5 | `"false"` string coerced to `true`, missing rate limiting & `helmet`, unvalidated image URL schemes, duplicate category rename `500`, open CORS on admin routes |

---

## 1. Critical Issues

### 1.1 Unverified Pro Subscription Bypass (`POST /api/v1/user/subscription/subscribe`)
- **Location:** [subscriptionController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/subscriptionController.js#L62-L87)
- **Issue:** Any authenticated user can call `POST /api/v1/user/subscription/subscribe` with `{ "plan_code": "pro_yearly" }` and immediately receive `is_pro: true` without any payment gateway verification (Google Play Billing receipt, Apple App Store receipt, Stripe, or Razorpay webhook).
- **Impact:** Complete bypass of paid Pro features and Pro templates.
- **Fix:** Require a verified store purchase token / payment receipt or server-to-server webhook before activating a subscription.

### 1.2 `schema.sql` Crashes on a Fresh PostgreSQL Database
- **Location:** [schema.sql](file:///Users/pc/Documents/color%20pop/src/models/schema.sql#L33-L56)
- **Issue:** Line 33 runs:
  ```sql
  ALTER TABLE drawings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
  ```
  **before** `CREATE TABLE IF NOT EXISTS drawings (...)` on line 44.
- **Impact:** Running `node src/models/initDb.js` against a brand-new empty PostgreSQL database fails with `relation "drawings" does not exist`.
- **Fix:** Move `ALTER TABLE drawings ...` to **after** `CREATE TABLE IF NOT EXISTS drawings (...)` (or include `updated_at` directly inside the `CREATE TABLE` definition).

---

## 2. High-Severity Issues

### 2.1 Expired Pro Trials / Subscriptions Retain Pro Access Indefinitely
- **Location:** [subscriptionController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/subscriptionController.js#L10-L20), [drawingController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/drawingController.js#L53), [libraryController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/libraryController.js#L27), [postController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/postController.js#L18)
- **Issue:** `users.is_pro` is only synced against `subscriptions.ends_at` when the user explicitly calls `GET /api/v1/user/subscription/status`. All other endpoints trust `req.user.is_pro` directly.
- **Impact:** Once a 3-day or 7-day trial expires, users keep full Pro access until they manually hit `/subscription/status`.
- **Fix:** Check `subscriptionModel.findActiveByUser(user.id)` (or sync `is_pro` inside `authenticate` / a helper) when gating Pro content.

### 2.2 Missing `/assets/samples/*` Static Route & Ephemeral `/uploads` on Render
- **Location:** [app.js](file:///Users/pc/Documents/color%20pop/src/app.js#L20-L28), [seedData.js](file:///Users/pc/Documents/color%20pop/src/models/seedData.js#L81-L188)
- **Issue:**
  1. Seeded drawings `1`–`9` reference `/assets/samples/*.png|webp`, but there is no `assets/` folder or `express.static` route for `/assets` in `src/app.js` (returns `404`).
  2. Drawings `10`–`19` use `/uploads/drawings/...`, and `uploads/` is gitignored and ephemeral on Render's free tier unless AWS S3 (`AWS_ACCESS_KEY_ID`) is configured.
- **Impact:** Template images return `404` on Render unless stored in S3 or committed to a tracked static directory.
- **Fix:** Configure AWS S3 env vars on Render for uploaded assets, and either add/serve static sample assets or remove broken `/assets/samples/` seed paths.

### 2.3 Hardcoded Fallback `JWT_SECRET`
- **Location:** [env.js](file:///Users/pc/Documents/color%20pop/src/config/env.js#L18-L21)
- **Issue:** `secret: process.env.JWT_SECRET || 'colorpop-dev-secret-key'` silently falls back to a known hardcoded string if `JWT_SECRET` is missing in production.
- **Impact:** Anyone knowing the fallback secret can forge valid user and admin JWTs.
- **Fix:** Throw an error at startup if `NODE_ENV === 'production'` and `process.env.JWT_SECRET` is not set.

### 2.4 SVG Uploads Allowed (`image/svg+xml`) — Stored XSS Risk on S3
- **Location:** [upload.js](file:///Users/pc/Documents/color%20pop/src/middleware/upload.js#L3-L9), [storage.js](file:///Users/pc/Documents/color%20pop/src/utils/storage.js#L21-L37)
- **Issue:** `upload.js` allows `image/svg+xml`. While `app.js` sets `Content-Security-Policy: sandbox` for local `/uploads`, S3/CDN URLs do not automatically inherit that header.
- **Impact:** A malicious SVG uploaded to S3 can execute JavaScript in the S3/CDN origin if opened directly.
- **Fix:** Remove `image/svg+xml` from `ALLOWED_MIME_TYPES` (or sanitize SVGs / set `ContentDisposition: 'attachment'` on S3 uploads).

---

## 3. Medium-Severity Issues

### 3.1 String `"false"` Coerced to `true` in Category Updates
- **Location:** [categoryModel.js](file:///Users/pc/Documents/color%20pop/src/models/categoryModel.js#L89-L92)
- **Issue:** `Boolean(fields.is_active)` evaluates `Boolean("false")` as `true`.
- **Fix:** Use `fields.is_active === true || fields.is_active === 'true'`, matching `drawingController.js`.

### 3.2 Missing Rate Limiting & Security Headers (`helmet`)
- **Location:** [app.js](file:///Users/pc/Documents/color%20pop/src/app.js), [authRoutes.js](file:///Users/pc/Documents/color%20pop/src/routes/admin/authRoutes.js)
- **Issue:** No rate limiting on `POST /api/v1/admin/auth/login` or `POST /api/v1/user/auth/google`, and no `helmet()` middleware.
- **Fix:** Add `helmet()` globally and `express-rate-limit` on auth endpoints.

### 3.3 Unvalidated Image URL Fields (`javascript:` / `data:` Schemes)
- **Location:** [drawingController.js](file:///Users/pc/Documents/color%20pop/src/controllers/admin/drawingController.js), [libraryController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/libraryController.js), [postController.js](file:///Users/pc/Documents/color%20pop/src/controllers/user/postController.js)
- **Issue:** String URL fields (`line_art_url`, `reference_image_url`, `thumbnail_url`, `colored_image_url`, `post_image_url`) accept any non-empty string without checking for `http://`, `https://`, or relative `/uploads/` / `/assets/` paths.
- **Fix:** Validate URLs in `stripBaseUrl` or a dedicated URL validator to allow only `http:`, `https:`, or relative `/...` paths.

### 3.4 Duplicate Category Rename Returns `500` in PostgreSQL
- **Location:** [categoryModel.js](file:///Users/pc/Documents/color%20pop/src/models/categoryModel.js#L73-L102)
- **Issue:** `create()` checks for duplicate name/slug and throws `HttpError(409, ...)`, but `update()` does not — causing a PostgreSQL `23505` unique violation to bubble up as `500 Internal server error`.
- **Fix:** Check for conflicting slug/name on `update()` (excluding `id = numId`) and throw `HttpError(409, ...)`.

### 3.5 Wide-Open CORS (`*`) Including Admin Routes
- **Location:** [app.js](file:///Users/pc/Documents/color%20pop/src/app.js#L14)
- **Issue:** `app.use(cors())` allows any origin to make requests to `/api/v1/admin/*`.
- **Fix:** Restrict `cors({ origin: ... })` via an `ALLOWED_ORIGINS` env variable in production.
