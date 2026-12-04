# ART Canvas Draw Paint Color Backend API

REST API for the **ART Canvas Draw Paint Color** coloring & art canvas application (User & Admin APIs), built with **Express**, **PostgreSQL** (with automatic local JSON store fallback for zero-setup development), **JWT**, **Multer**, and **AWS S3** (with local `/uploads` fallback).

## Key Image Fields

Each drawing provides two core images for the coloring workflow:
- `line_art_url`: Blank image with borders/outlines where users fill colors.
- `reference_image_url`: Completed colored image shown as a reference/guide.
- `thumbnail_url`: Feed preview image for Home, Trending, and Category cards.

When a user saves their work in the Library:
- `colored_image_url`: Rendered colored artwork saved by the user.
- `fill_data`: JSON state of color layers/fills so users can resume editing.
- `is_completed`: Boolean indicating whether the drawing is finished.

## Quick Start

```bash
npm install
npm run db:init
npm start
```

Server starts at `http://localhost:5000` (health check: `GET /health`).

## Default Seeded Accounts

- **Admin**: `admin@colorpop.app` / `Admin@123`
- **Demo User**: `demo@colorpop.app` / `User@123`

## API Endpoints

### User (`/api/v1/user`)
- `POST /auth/google` (Google Sign-In via Firebase ID token)
- `GET /home` (Home feed with `Classical`, `Zen`, `Animals` sections + Pro banner)
- `GET /drawings/categories`, `GET /drawings/trending`, `GET /drawings`, `GET /drawings/:id`
- `GET /library`, `POST /library`, `DELETE /library/:id`
- `GET /profile`, `PATCH /profile`
- `GET /subscription/plans`, `GET /subscription/status`, `POST /subscription/start-trial`, `POST /subscription/subscribe`

### Admin (`/api/v1/admin`)
- `POST /auth/login`
- `GET /dashboard/stats`
- `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id`
- `GET /drawings`, `POST /drawings`, `PATCH /drawings/:id`, `DELETE /drawings/:id`

## Running Tests

```bash
npm test
```
