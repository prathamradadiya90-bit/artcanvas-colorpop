const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'json';

const db = require('../src/config/db');
const app = require('../src/app');
const authController = require('../src/controllers/user/authController');

let server;
let baseUrl;
let userToken;
let adminToken;
let createdDrawingId;
let createdLibraryId;

before(async () => {
  await db.initConnection();
  db.resetJsonStore();
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('ART Canvas Draw Paint Color API', () => {
  it('GET /health returns ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
  });

  it('GET /api/v1/user/home returns sections, pro banner, and timestamp sync', async () => {
    const res = await fetch(`${baseUrl}/api/v1/user/home`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.changed, true);
    assert.ok(body.data.timestamp);
    assert.ok(body.data.pro_banner);
    assert.equal(body.data.sections.length, 3);

    // Same timestamp -> changed: false (skip full payload)
    const cachedRes = await fetch(
      `${baseUrl}/api/v1/user/home?timestamp=${encodeURIComponent(body.data.timestamp)}`
    );
    assert.equal(cachedRes.status, 200);
    const cachedBody = await cachedRes.json();
    assert.equal(cachedBody.data.changed, false);
    assert.equal(cachedBody.data.sections, undefined);

    // Lightweight timestamp check endpoint
    const tsRes = await fetch(`${baseUrl}/api/v1/user/home/timestamp`);
    assert.equal(tsRes.status, 200);
    assert.equal((await tsRes.json()).data.timestamp, body.data.timestamp);

    const freeDrawing = body.data.sections[0].drawings.find((d) => !d.is_pro);
    const proDrawing = body.data.sections[0].drawings.find((d) => d.is_pro);
    assert.ok(freeDrawing);
    assert.ok(freeDrawing.line_art_url);
    assert.ok(freeDrawing.reference_image_url);
    assert.ok(freeDrawing.thumbnail_url);
    assert.ok(proDrawing);
    assert.equal(proDrawing.is_locked, true);
    assert.equal(proDrawing.line_art_url, null);
    assert.ok(proDrawing.thumbnail_url);
  });

  it('GET /api/v1/user/drawings/1 returns line_art_url and reference_image_url', async () => {
    const res = await fetch(`${baseUrl}/api/v1/user/drawings/1`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.drawing.title, 'Moon Glow');
    assert.equal(
      body.data.drawing.line_art_url,
      `${baseUrl}/assets/samples/moon-glow-line-art.png`
    );
    assert.equal(
      body.data.drawing.reference_image_url,
      `${baseUrl}/assets/samples/moon-glow-reference.png`
    );

    // Behind a reverse proxy (e.g. Render), X-Forwarded-Proto/Host auto-sets base URL
    const fwdRes = await fetch(`${baseUrl}/api/v1/user/drawings/10`, {
      headers: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'artcanvas-colorpop.onrender.com',
      },
    });
    assert.equal(fwdRes.status, 200);
    const fwdBody = await fwdRes.json();
    assert.equal(
      fwdBody.data.drawing.line_art_url,
      'https://artcanvas-colorpop.onrender.com/uploads/drawings/line-art/mermaid-dolphin-line-art.png'
    );
  });

  it('GET /api/v1/user/drawings/3 masks Pro URLs for free users & handles invalid IDs', async () => {
    const proRes = await fetch(`${baseUrl}/api/v1/user/drawings/3`);
    assert.equal(proRes.status, 200);
    const proBody = await proRes.json();
    assert.equal(proBody.data.drawing.is_locked, true);
    assert.equal(proBody.data.drawing.line_art_url, null);
    assert.equal(proBody.data.drawing.reference_image_url, null);

    const badRes = await fetch(`${baseUrl}/api/v1/user/drawings/not-a-number`);
    assert.equal(badRes.status, 400);

    const catRes = await fetch(`${baseUrl}/api/v1/user/drawings/categories?fields=minimal`);
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.deepEqual(Object.keys(catBody.data.categories[0]), ['id', 'name']);
  });

  it('POST /api/v1/user/auth/google signs in user and returns token', async () => {
    authController.setGoogleVerifier(async () => ({
      sub: 'google-uid-test-artist',
      email: 'artist@example.com',
      email_verified: true,
      name: 'Test Artist',
      picture: 'https://example.com/artist.png',
    }));

    const regRes = await fetch(`${baseUrl}/api/v1/user/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'test-artist-google-token' }),
    });
    assert.equal(regRes.status, 200);
    const regBody = await regRes.json();
    assert.ok(regBody.data.token);
    userToken = regBody.data.token;
    authController.setGoogleVerifier(null);
  });

  it('POST /api/v1/user/library saves user colored artwork & fill_data', async () => {
    const res = await fetch(`${baseUrl}/api/v1/user/library`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        colored_image_url: 'https://example.com/colored-moon-glow.png',
        fill_data: { layers: [{ region: 1, color: '#FF5733' }] },
        is_completed: true,
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    createdLibraryId = body.data.item.id;
    assert.equal(body.data.item.is_completed, true);

    const listRes = await fetch(`${baseUrl}/api/v1/user/library`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.data.items.length, 1);

    const badJsonRes = await fetch(`${baseUrl}/api/v1/user/library`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        fill_data: '{invalid-json',
      }),
    });
    assert.equal(badJsonRes.status, 400);
  });

  it('Public posts, toggle like, favorites, and live profile counts', async () => {
    // Create public post
    const postRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: 'https://example.com/public-post.png',
        caption: 'My Moon Glow artwork!',
      }),
    });
    assert.equal(postRes.status, 201);
    const postBody = await postRes.json();
    const postId = postBody.data.post.id;
    assert.equal(postBody.data.post.like_count, 0);

    // Toggle like ON
    const likeRes = await fetch(`${baseUrl}/api/v1/user/posts/${postId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(likeRes.status, 200);
    const likeBody = await likeRes.json();
    assert.equal(likeBody.data.liked, true);
    assert.equal(likeBody.data.like_count, 1);

    // Get all posts & single post
    const allPostsRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(allPostsRes.status, 200);
    const allPostsBody = await allPostsRes.json();
    assert.equal(allPostsBody.data.posts.length, 1);
    assert.equal(allPostsBody.data.posts[0].is_liked, true);

    const singlePostRes = await fetch(`${baseUrl}/api/v1/user/posts/${postId}`);
    assert.equal(singlePostRes.status, 200);

    // Recommended posts for drawing 1:
    // - Same user (creator) should NOT see their own post in recommended_posts
    const recSelfRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/recommended`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(recSelfRes.status, 200);
    const recSelfBody = await recSelfRes.json();
    assert.equal(recSelfBody.data.recommended_posts.length, 0);

    // - Another user (or guest) DOES see the colored post by other user
    const recGuestRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/recommended`);
    assert.equal(recGuestRes.status, 200);
    const recGuestBody = await recGuestRes.json();
    assert.equal(recGuestBody.data.recommended_posts.length, 1);
    assert.equal(recGuestBody.data.recommended_posts[0].id, postId);

    // - Drawing detail endpoint also includes recommended_posts
    const detailWithRecRes = await fetch(`${baseUrl}/api/v1/user/drawings/1`);
    assert.equal(detailWithRecRes.status, 200);
    const detailWithRecBody = await detailWithRecRes.json();
    assert.equal(detailWithRecBody.data.recommended_posts.length, 1);

    // Add & toggle favorite
    const favAddRes = await fetch(`${baseUrl}/api/v1/user/favorites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ drawing_id: 1 }),
    });
    assert.equal(favAddRes.status, 201);

    // Live profile counts + PUT /profile
    const profileRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(profileRes.status, 200);
    const profileBody = await profileRes.json();
    assert.equal(profileBody.data.counts.posts_count, 1);
    assert.equal(profileBody.data.counts.drawings_count, 1);
    assert.equal(profileBody.data.counts.favorites_count, 1);
    assert.equal(profileBody.data.counts.likes_count, 1);

    const putProfileRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ name: 'Updated Artist' }),
    });
    assert.equal(putProfileRes.status, 200);
    const putProfileBody = await putProfileRes.json();
    assert.equal(putProfileBody.data.user.name, 'Updated Artist');

    // Toggle favorite OFF & delete post
    const favToggleRes = await fetch(`${baseUrl}/api/v1/user/favorites/toggle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ drawing_id: 1 }),
    });
    assert.equal(favToggleRes.status, 200);
    assert.equal((await favToggleRes.json()).data.is_favorite, false);

    const delPostRes = await fetch(`${baseUrl}/api/v1/user/posts/${postId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(delPostRes.status, 200);
  });

  it('POST /api/v1/user/subscription/start-trial activates Pro trial', async () => {
    const res = await fetch(`${baseUrl}/api/v1/user/subscription/start-trial`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.subscription.status, 'trial');

    const statusRes = await fetch(`${baseUrl}/api/v1/user/subscription/status`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const statusBody = await statusRes.json();
    assert.equal(statusBody.data.is_pro, true);
  });

  it('Admin login, create drawing with line_art_url & reference_image_url, and dashboard stats', async () => {
    const loginRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@colorpop.app',
        password: 'Admin@123',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    adminToken = loginBody.data.token;

    const createRes = await fetch(`${baseUrl}/api/v1/admin/drawings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'Starlight Mandala',
        category_id: 2,
        line_art_url: 'https://example.com/starlight-line-art.png',
        reference_image_url: 'https://example.com/starlight-reference.png',
        is_pro: false,
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    createdDrawingId = createBody.data.drawing.id;
    assert.equal(createBody.data.drawing.title, 'Starlight Mandala');

    const statsRes = await fetch(`${baseUrl}/api/v1/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(statsRes.status, 200);
    const statsBody = await statsRes.json();
    assert.ok(statsBody.data.total_drawings >= 10);

    // Admin creating a drawing advances catalog timestamp so client sees changed: true
    const homeAfterAdmin = await fetch(
      `${baseUrl}/api/v1/user/home?timestamp=${encodeURIComponent('2020-01-01T00:00:00.000Z')}`
    );
    const homeAfterBody = await homeAfterAdmin.json();
    assert.equal(homeAfterBody.data.changed, true);

    // Passing a full local/app URL stores only the relative path in DB, while GET resolves baseUrl
    const drawingModel = require('../src/models/drawingModel');
    const relRes = await fetch(`${baseUrl}/api/v1/admin/drawings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'Relative Path Check',
        category_id: 2,
        line_art_url: `${baseUrl}/uploads/drawings/line-art/rel-check.png`,
        reference_image_url: 'https://artcanvas-colorpop.onrender.com/uploads/drawings/reference/rel-check.png',
        is_pro: false,
      }),
    });
    assert.equal(relRes.status, 201);
    const relBody = await relRes.json();
    const stored = await drawingModel.findById(relBody.data.drawing.id);
    assert.equal(stored.line_art_url, '/uploads/drawings/line-art/rel-check.png');
    assert.equal(stored.reference_image_url, '/uploads/drawings/reference/rel-check.png');
    assert.equal(
      relBody.data.drawing.line_art_url,
      `${baseUrl}/uploads/drawings/line-art/rel-check.png`
    );
    await drawingModel.remove(relBody.data.drawing.id);

    // Duplicate category name blocked on create & update; allowed again after delete
    const catCreate1 = await fetch(`${baseUrl}/api/v1/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Space Art' }),
    });
    assert.equal(catCreate1.status, 201);
    const cat1 = (await catCreate1.json()).data.category;

    const catDup = await fetch(`${baseUrl}/api/v1/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'space art' }),
    });
    assert.equal(catDup.status, 409);

    const catRenameDup = await fetch(`${baseUrl}/api/v1/admin/categories/${cat1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Animals' }),
    });
    assert.equal(catRenameDup.status, 409);

    const catDel = await fetch(`${baseUrl}/api/v1/admin/categories/${cat1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(catDel.status, 200);

    const catRecreate = await fetch(`${baseUrl}/api/v1/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Space Art' }),
    });
    assert.equal(catRecreate.status, 201);
    const cat2 = (await catRecreate.json()).data.category;
    await fetch(`${baseUrl}/api/v1/admin/categories/${cat2.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });

  it('POST /api/v1/user/auth/google creates, signs in, and links Google users', async () => {
    // Missing id_token -> 422
    const missingRes = await fetch(`${baseUrl}/api/v1/user/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(missingRes.status, 422);

    // Invalid id_token -> 401
    authController.setGoogleVerifier(async () => {
      throw new Error('Invalid token');
    });
    const invalidRes = await fetch(`${baseUrl}/api/v1/user/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'bad-token' }),
    });
    assert.equal(invalidRes.status, 401);

    // Valid new Google user via Firebase -> 200 + is_new_user: true
    authController.setGoogleVerifier(async () => ({
      uid: 'firebase-uid-1001',
      email: 'google.artist@example.com',
      email_verified: true,
      name: 'Google Artist',
      picture: 'https://example.com/google-avatar.png',
      provider: 'firebase',
    }));
    const newRes = await fetch(`${baseUrl}/api/v1/user/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'valid-token-1' }),
    });
    assert.equal(newRes.status, 200);
    const newBody = await newRes.json();
    assert.ok(newBody.data.token);
    assert.equal(newBody.data.is_new_user, true);
    assert.equal(newBody.data.user.auth_provider, 'firebase');
    assert.equal(newBody.data.user.google_id, 'firebase-uid-1001');

    // Returning Google user -> is_new_user: false
    const returningRes = await fetch(`${baseUrl}/api/v1/user/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'valid-token-1' }),
    });
    assert.equal(returningRes.status, 200);
    const returningBody = await returningRes.json();
    assert.equal(returningBody.data.is_new_user, false);

    // Removed auth endpoints (/firebase, /login, /register) return 404
    const fbRes = await fetch(`${baseUrl}/api/v1/user/auth/firebase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'firebase-id-token' }),
    });
    assert.equal(fbRes.status, 404);

    // Existing seeded user signing in with Google links google_id
    authController.setGoogleVerifier(async () => ({
      sub: 'google-uid-link-2002',
      email: 'demo@colorpop.app',
      email_verified: true,
      name: 'Demo Artist',
      picture: 'https://example.com/linked-avatar.png',
    }));
    const linkRes = await fetch(`${baseUrl}/api/v1/user/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'valid-token-link' }),
    });
    assert.equal(linkRes.status, 200);
    const linkBody = await linkRes.json();
    assert.equal(linkBody.data.is_new_user, false);
    assert.equal(linkBody.data.user.google_id, 'google-uid-link-2002');

    authController.setGoogleVerifier(null);
  });

  it('DELETE library item and admin drawing', async () => {
    const delLib = await fetch(`${baseUrl}/api/v1/user/library/${createdLibraryId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(delLib.status, 200);

    const delDraw = await fetch(`${baseUrl}/api/v1/admin/drawings/${createdDrawingId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delDraw.status, 200);
  });
});
