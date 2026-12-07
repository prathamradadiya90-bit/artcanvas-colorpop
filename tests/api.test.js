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

    // Both /drawings/categories and /categories alias return active categories
    const catsRes = await fetch(`${baseUrl}/api/v1/user/categories`);
    assert.equal(catsRes.status, 200);
    const catsBody = await catsRes.json();
    assert.equal(catsBody.data.categories.length, 3);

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

    // Updating reference_image_url replaces a broken /uploads/ thumbnail_url when no new thumbnail is sent
    const patchRelRes = await fetch(`${baseUrl}/api/v1/admin/drawings/${relBody.data.drawing.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        reference_image_url: 'https://artcanvas-draw-paint-color.s3.us-east-2.amazonaws.com/drawings/reference/new.png',
      }),
    });
    assert.equal(patchRelRes.status, 200);
    const patchRelBody = await patchRelRes.json();
    assert.equal(
      patchRelBody.data.drawing.thumbnail_url,
      'https://artcanvas-draw-paint-color.s3.us-east-2.amazonaws.com/drawings/reference/new.png'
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

  it('Trending drawing comments and visibility on trending cards', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Nice!' }),
    });
    assert.equal(unauthRes.status, 401);

    const emptyRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ content: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    const addRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ content: 'Love this trending template!' }),
    });
    assert.equal(addRes.status, 201);
    const addBody = await addRes.json();
    assert.equal(addBody.data.comments_count, 1);
    assert.equal(addBody.data.comment.content, 'Love this trending template!');
    assert.equal(addBody.data.comment.is_owner, true);
    const commentId = addBody.data.comment.id;

    // Comment shows on trending list and drawing detail
    const trendingRes = await fetch(`${baseUrl}/api/v1/user/drawings/trending`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(trendingRes.status, 200);
    const trendingBody = await trendingRes.json();
    const card = trendingBody.data.drawings.find((d) => d.id === 1);
    assert.ok(card);
    assert.equal(card.comments_count, 1);
    assert.equal(card.recent_comments.length, 1);
    assert.equal(card.recent_comments[0].content, 'Love this trending template!');

    const detailRes = await fetch(`${baseUrl}/api/v1/user/drawings/1`);
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.data.drawing.comments_count, 1);
    assert.equal(detailBody.data.drawing.recent_comments[0].id, commentId);

    const listRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/comments`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.data.total, 1);
    assert.equal(listBody.data.comments[0].id, commentId);

    // Non-owner cannot delete comment
    const forbiddenDel = await fetch(`${baseUrl}/api/v1/user/drawings/1/comments/${commentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(forbiddenDel.status, 403);

    // Owner can delete comment
    const delRes = await fetch(`${baseUrl}/api/v1/user/drawings/1/comments/${commentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.data.comments_count, 0);
  });

  it('Post includes drawing_id & template details, post comments, and recreate endpoint', async () => {
    const createPostRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/test-recreate.png',
        caption: 'Recreatable artwork',
      }),
    });
    assert.equal(createPostRes.status, 201);
    const createdBody = await createPostRes.json();
    const post = createdBody.data.post;
    assert.equal(post.drawing_id, 1);
    assert.ok(post.drawing);
    assert.equal(post.drawing.id, 1);
    assert.ok(post.drawing.line_art_url);
    assert.ok(post.drawing.reference_image_url);
    assert.equal(post.drawing.is_locked, false);

    // Add comment to the post
    const postCommentRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ content: 'Great coloring!' }),
    });
    assert.equal(postCommentRes.status, 201);
    const postCommentBody = await postCommentRes.json();
    const rootCommentId = postCommentBody.data.comment.id;

    // Reply to the comment (Instagram-style thread)
    const replyRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/comments/${rootCommentId}/replies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ content: 'Thank you!' }),
    });
    assert.equal(replyRes.status, 201);
    const replyBody = await replyRes.json();
    assert.equal(replyBody.data.comment.parent_comment_id, rootCommentId);
    assert.equal(replyBody.data.parent_replies_count, 1);
    assert.equal(replyBody.data.comments_count, 2);

    // Replying to a reply flattens to rootCommentId (1-level Instagram thread)
    const nestedReplyRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        content: 'You are welcome!',
        parent_comment_id: replyBody.data.comment.id,
      }),
    });
    assert.equal(nestedReplyRes.status, 201);
    const nestedReplyBody = await nestedReplyRes.json();
    assert.equal(nestedReplyBody.data.comment.parent_comment_id, rootCommentId);
    assert.equal(nestedReplyBody.data.parent_replies_count, 2);
    assert.equal(nestedReplyBody.data.comments_count, 3);

    // Like and unlike the root comment
    const likeCommentRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/comments/${rootCommentId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(likeCommentRes.status, 200);
    const likeCommentBody = await likeCommentRes.json();
    assert.equal(likeCommentBody.data.liked, true);
    assert.equal(likeCommentBody.data.likes_count, 1);

    // List top-level comments includes recent_replies & likes_count
    const commentsListRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/comments`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(commentsListRes.status, 200);
    const commentsListBody = await commentsListRes.json();
    assert.equal(commentsListBody.data.total, 1);
    assert.equal(commentsListBody.data.comments[0].replies_count, 2);
    assert.equal(commentsListBody.data.comments[0].likes_count, 1);
    assert.equal(commentsListBody.data.comments[0].is_liked, true);
    assert.equal(commentsListBody.data.comments[0].recent_replies.length, 2);

    // List all replies chronologically
    const repliesListRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/comments/${rootCommentId}/replies`);
    assert.equal(repliesListRes.status, 200);
    const repliesListBody = await repliesListRes.json();
    assert.equal(repliesListBody.data.total, 2);
    assert.equal(repliesListBody.data.replies[0].content, 'Thank you!');
    assert.equal(repliesListBody.data.replies[1].content, 'You are welcome!');

    // Like the post
    const likePostRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(likePostRes.status, 200);
    const likePostBody = await likePostRes.json();
    assert.equal(likePostBody.data.liked, true);
    assert.equal(likePostBody.data.like_count, 1);

    // List & detail include drawing object + comments
    const listRes = await fetch(`${baseUrl}/api/v1/user/posts`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const listedPost = listBody.data.posts.find((p) => p.id === post.id);
    assert.ok(listedPost);
    assert.equal(listedPost.drawing_id, 1);
    assert.ok(listedPost.drawing.line_art_url);
    assert.equal(listedPost.comments_count, 3);
    assert.equal(listedPost.like_count, 1);
    assert.equal(listedPost.recent_comments[0].content, 'Great coloring!');

    // Recreate endpoint opens the drawing template
    const recreateRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/recreate`);
    assert.equal(recreateRes.status, 200);
    const recreateBody = await recreateRes.json();
    assert.equal(recreateBody.data.post_id, post.id);
    assert.equal(recreateBody.data.drawing_id, 1);
    assert.equal(recreateBody.data.drawing.id, 1);
    assert.ok(recreateBody.data.drawing.line_art_url);

    // Clean up post
    const delPostRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(delPostRes.status, 200);
  });

  it('Instagram-style unique username generation, validation, check-username, and profile update', async () => {
    // Google sign-in user ('artist@example.com') received auto-generated unique username 'artist'
    const meRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.data.user.username, 'artist');

    // Check availability: 'demo_artist' is taken, 'fresh_artist.99' is available, 'bad..name' is invalid
    const takenRes = await fetch(`${baseUrl}/api/v1/user/profile/check-username?username=Demo_Artist`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(takenRes.status, 200);
    const takenBody = await takenRes.json();
    assert.equal(takenBody.data.valid, true);
    assert.equal(takenBody.data.available, false);

    const availRes = await fetch(`${baseUrl}/api/v1/user/profile/check-username?username=@Fresh_Artist.99`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(availRes.status, 200);
    const availBody = await availRes.json();
    assert.equal(availBody.data.valid, true);
    assert.equal(availBody.data.available, true);
    assert.equal(availBody.data.username, 'fresh_artist.99');

    const invalidCheckRes = await fetch(`${baseUrl}/api/v1/user/profile/check-username?username=bad..name`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(invalidCheckRes.status, 200);
    const invalidCheckBody = await invalidCheckRes.json();
    assert.equal(invalidCheckBody.data.valid, false);
    assert.equal(invalidCheckBody.data.available, false);

    // Updating to taken username -> 409
    const conflictRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ username: 'demo_artist' }),
    });
    assert.equal(conflictRes.status, 409);

    // Updating to invalid username -> 400
    const badRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ username: 'ab' }),
    });
    assert.equal(badRes.status, 400);

    // Updating to valid unique username + bio -> 200 and normalized lowercase
    const okRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        username: '@Demo.Artist_1',
        name: 'Color Artist',
        bio: 'Digital painter & mandala lover',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.data.user.username, 'demo.artist_1');
    assert.equal(okBody.data.user.name, 'Color Artist');
    assert.equal(okBody.data.user.bio, 'Digital painter & mandala lover');

    // Bio > 150 chars -> 400
    const longBioRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ bio: 'a'.repeat(151) }),
    });
    assert.equal(longBioRes.status, 400);

    // Clearing bio -> null
    const clearBioRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ bio: '' }),
    });
    assert.equal(clearBioRes.status, 200);
    const clearBioBody = await clearBioRes.json();
    assert.equal(clearBioBody.data.user.bio, null);
  });

  it('Instagram-style notifications for post likes, comments, comment replies, comment likes, and read state', async () => {
    // userToken creates a post
    const postRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/notif-test.png',
        caption: 'Notify me!',
      }),
    });
    assert.equal(postRes.status, 201);
    const postId = (await postRes.json()).data.post.id;

    // Self-like does NOT create notification
    await fetch(`${baseUrl}/api/v1/user/posts/${postId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });

    // adminToken likes the post -> post_like notification for userToken
    await fetch(`${baseUrl}/api/v1/user/posts/${postId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    // adminToken comments on the post -> post_comment notification for userToken
    const cRes = await fetch(`${baseUrl}/api/v1/user/posts/${postId}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ content: 'Amazing colors!' }),
    });
    assert.equal(cRes.status, 201);
    const commentId = (await cRes.json()).data.comment.id;

    // userToken replies to adminToken's comment -> comment_reply notification for adminToken
    await fetch(`${baseUrl}/api/v1/user/posts/${postId}/comments/${commentId}/replies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ content: 'Thanks!' }),
    });

    // userToken likes adminToken's comment -> comment_like notification for adminToken
    await fetch(`${baseUrl}/api/v1/user/posts/${postId}/comments/${commentId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });

    // Check userToken notifications (post_like + post_comment)
    const userNotifsRes = await fetch(`${baseUrl}/api/v1/user/notifications`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userNotifsRes.status, 200);
    const userNotifsBody = await userNotifsRes.json();
    const userTypes = userNotifsBody.data.notifications.map((n) => n.type);
    assert.ok(userTypes.includes('post_like'));
    assert.ok(userTypes.includes('post_comment'));
    assert.ok(userNotifsBody.data.unread_count >= 2);
    const likeNotif = userNotifsBody.data.notifications.find((n) => n.type === 'post_like' && n.post_id === postId);
    assert.equal(likeNotif.actor_username, 'admin');
    assert.equal(likeNotif.message, 'liked your post');

    // Check adminToken notifications (comment_reply + comment_like)
    const adminNotifsRes = await fetch(`${baseUrl}/api/v1/user/notifications?unread_only=true`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminNotifsRes.status, 200);
    const adminNotifsBody = await adminNotifsRes.json();
    const adminTypes = adminNotifsBody.data.notifications.map((n) => n.type);
    assert.ok(adminTypes.includes('comment_reply'));
    assert.ok(adminTypes.includes('comment_like'));

    // Unliking post removes the post_like notification
    await fetch(`${baseUrl}/api/v1/user/posts/${postId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const afterUnlikeRes = await fetch(`${baseUrl}/api/v1/user/notifications`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const afterUnlikeBody = await afterUnlikeRes.json();
    assert.equal(
      afterUnlikeBody.data.notifications.some((n) => n.type === 'post_like' && n.post_id === postId),
      false
    );

    // Mark all read for userToken
    const markAllRes = await fetch(`${baseUrl}/api/v1/user/notifications/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(markAllRes.status, 200);
    const markAllBody = await markAllRes.json();
    assert.equal(markAllBody.data.unread_count, 0);

    const unreadCountRes = await fetch(`${baseUrl}/api/v1/user/notifications/unread-count`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(unreadCountRes.status, 200);
    assert.equal((await unreadCountRes.json()).data.unread_count, 0);

    // Clean up post
    await fetch(`${baseUrl}/api/v1/user/posts/${postId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
  });

  it('Custom reference image: save to library, draw/update, publish post, and recreate', async () => {
    // 1. User selects a custom image to use as a reference and draw
    const createRefRes = await fetch(`${baseUrl}/api/v1/user/library/reference`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        title: 'My Pet Dog Sketch',
        reference_image_url: '/uploads/users/2/references/dog-ref.png',
      }),
    });
    assert.equal(createRefRes.status, 201);
    const createdRef = (await createRefRes.json()).data.item;
    assert.equal(createdRef.drawing_id, null);
    assert.equal(createdRef.is_custom_reference, true);
    assert.equal(createdRef.title, 'My Pet Dog Sketch');
    assert.ok(createdRef.reference_image_url.includes('/uploads/users/2/references/dog-ref.png'));

    // 2. Update drawing progress on that custom reference
    const updateRefRes = await fetch(`${baseUrl}/api/v1/user/library/reference`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        library_id: createdRef.id,
        colored_image_url: '/uploads/users/2/colored/dog-drawn.png',
        fill_data: { strokes: 12 },
        is_completed: true,
      }),
    });
    assert.equal(updateRefRes.status, 200);
    const updatedRef = (await updateRefRes.json()).data.item;
    assert.equal(updatedRef.is_completed, true);
    assert.deepEqual(updatedRef.fill_data, { strokes: 12 });

    // 3. Appears in user's library
    const libRes = await fetch(`${baseUrl}/api/v1/user/library`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(libRes.status, 200);
    const libItems = (await libRes.json()).data.items;
    assert.ok(libItems.some((item) => item.id === createdRef.id && item.is_custom_reference === true));

    // 4. Publish artwork drawn from the custom reference
    const postRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        library_id: createdRef.id,
        post_image_url: '/uploads/users/2/posts/dog-post.png',
        caption: 'Drawn from my own reference!',
      }),
    });
    assert.equal(postRes.status, 201);
    const post = (await postRes.json()).data.post;
    assert.equal(post.drawing_id, null);
    assert.equal(post.is_custom_reference, true);
    assert.ok(post.reference_image_url.includes('/uploads/users/2/references/dog-ref.png'));

    // 5. Another user can recreate / draw from that reference image
    const recreateRes = await fetch(`${baseUrl}/api/v1/user/posts/${post.id}/recreate`);
    assert.equal(recreateRes.status, 200);
    const recreateBody = await recreateRes.json();
    assert.equal(recreateBody.data.is_custom_reference, true);
    assert.ok(recreateBody.data.reference_image_url.includes('/uploads/users/2/references/dog-ref.png'));

    // Clean up
    await fetch(`${baseUrl}/api/v1/user/posts/${post.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    await fetch(`${baseUrl}/api/v1/user/library/${createdRef.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
  });

  it('Instagram-style follow, follow notifications, followers/following lists, and follow back', async () => {
    const meProfile = await (
      await fetch(`${baseUrl}/api/v1/user/profile`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    const userId = meProfile.data.user.id;

    // Self-follow rejected -> 400
    const selfFollowRes = await fetch(`${baseUrl}/api/v1/user/users/${userId}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(selfFollowRes.status, 400);

    // Admin (id 1) follows userToken
    const followRes = await fetch(`${baseUrl}/api/v1/user/users/${userId}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(followRes.status, 200);
    const followBody = await followRes.json();
    assert.equal(followBody.data.following, true);
    assert.equal(followBody.data.is_following, true);
    assert.equal(followBody.data.followers_count, 1);

    // userToken sees follow notification with actor_is_following: false (can Follow Back)
    const notifsRes = await fetch(`${baseUrl}/api/v1/user/notifications`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(notifsRes.status, 200);
    const followNotif = (await notifsRes.json()).data.notifications.find(
      (n) => n.type === 'follow' && n.actor_id === 1
    );
    assert.ok(followNotif);
    assert.equal(followNotif.message, 'started following you');
    assert.equal(followNotif.actor_is_following, false);
    assert.equal(followNotif.actor_is_followed_by, true);

    // userToken checks followers list & follows back
    const followersRes = await fetch(`${baseUrl}/api/v1/user/users/${userId}/followers`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(followersRes.status, 200);
    const followersBody = await followersRes.json();
    assert.equal(followersBody.data.total, 1);
    assert.equal(followersBody.data.users[0].id, 1);
    assert.equal(followersBody.data.users[0].is_following, false);

    // Follow back via toggle
    const followBackRes = await fetch(`${baseUrl}/api/v1/user/users/1/follow/toggle`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(followBackRes.status, 200);
    const followBackBody = await followBackRes.json();
    assert.equal(followBackBody.data.following, true);
    assert.equal(followBackBody.data.is_followed_by, true);

    // Notification now reflects actor_is_following: true
    const afterFollowBackNotifs = await (
      await fetch(`${baseUrl}/api/v1/user/notifications`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    const updatedFollowNotif = afterFollowBackNotifs.data.notifications.find(
      (n) => n.type === 'follow' && n.actor_id === 1
    );
    assert.equal(updatedFollowNotif.actor_is_following, true);

    // Public user profile & own profile counts reflect followers/following
    const pubProfileRes = await fetch(`${baseUrl}/api/v1/user/users/1`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(pubProfileRes.status, 200);
    const pubProfileBody = await pubProfileRes.json();
    assert.equal(pubProfileBody.data.is_following, true);
    assert.equal(pubProfileBody.data.is_followed_by, true);
    assert.equal(pubProfileBody.data.counts.followers_count, 1);
    assert.equal(pubProfileBody.data.counts.following_count, 1);

    // Unfollow cleans up follow & notification
    const unfollowRes = await fetch(`${baseUrl}/api/v1/user/users/${userId}/follow`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(unfollowRes.status, 200);
    assert.equal((await unfollowRes.json()).data.following, false);

    const afterUnfollowNotifs = await (
      await fetch(`${baseUrl}/api/v1/user/notifications`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    assert.equal(
      afterUnfollowNotifs.data.notifications.some((n) => n.type === 'follow' && n.actor_id === 1),
      false
    );
  });

  it('Private account follow requests: request notification, accept, follow_accepted, and decline', async () => {
    const meProfile = await (
      await fetch(`${baseUrl}/api/v1/user/profile`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    const userId = meProfile.data.user.id;

    // Make userToken private
    const privRes = await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ is_private: true }),
    });
    assert.equal(privRes.status, 200);
    assert.equal((await privRes.json()).data.user.is_private, true);

    // Admin (id 1) sends follow request to private userToken
    const reqRes = await fetch(`${baseUrl}/api/v1/user/users/${userId}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(reqRes.status, 200);
    const reqBody = await reqRes.json();
    assert.equal(reqBody.data.following, false);
    assert.equal(reqBody.data.requested, true);
    assert.equal(reqBody.data.follow_status, 'pending');
    assert.equal(reqBody.data.followers_count, 0);

    // userToken sees follow_request in notifications and in /follow-requests
    const notifs = await (
      await fetch(`${baseUrl}/api/v1/user/notifications`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    const followReqNotif = notifs.data.notifications.find(
      (n) => n.type === 'follow_request' && n.actor_id === 1
    );
    assert.ok(followReqNotif);
    assert.equal(followReqNotif.message, 'requested to follow you');
    assert.equal(followReqNotif.incoming_follow_request, true);

    const pendingListRes = await fetch(`${baseUrl}/api/v1/user/users/follow-requests`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(pendingListRes.status, 200);
    const pendingListBody = await pendingListRes.json();
    assert.equal(pendingListBody.data.total, 1);
    assert.equal(pendingListBody.data.users[0].id, 1);

    // userToken accepts follow request from admin (id 1)
    const acceptRes = await fetch(`${baseUrl}/api/v1/user/users/1/follow-request/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal((await acceptRes.json()).data.accepted, true);

    // Admin receives follow_accepted notification
    const adminNotifs = await (
      await fetch(`${baseUrl}/api/v1/user/notifications`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    const acceptedNotif = adminNotifs.data.notifications.find(
      (n) => n.type === 'follow_accepted' && n.actor_id === userId
    );
    assert.ok(acceptedNotif);
    assert.equal(acceptedNotif.message, 'accepted your follow request');

    // Clean up: admin unfollows & userToken switches back to public, test decline flow
    await fetch(`${baseUrl}/api/v1/user/users/${userId}/follow`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await fetch(`${baseUrl}/api/v1/user/users/${userId}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const declineRes = await fetch(`${baseUrl}/api/v1/user/users/1/follow-request/decline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(declineRes.status, 200);
    assert.equal((await declineRes.json()).data.declined, true);

    await fetch(`${baseUrl}/api/v1/user/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ is_private: false }),
    });
  });

  it('Feed & Pops tabs: include_timelapse toggle, video/image filtering, and play count', async () => {
    // 1. Toggle include_timelapse=true without video -> 422
    const missingVidRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/last-frame.png',
        include_timelapse: true,
      }),
    });
    assert.equal(missingVidRes.status, 422);

    // 2. Toggle include_timelapse=false omits video even if URL is passed (image-only post)
    const imgPostRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/feed-image.png',
        include_timelapse: false,
        timelapse_video_url: '/uploads/users/2/timelapses/ignored.mp4',
        caption: 'Image only post',
      }),
    });
    assert.equal(imgPostRes.status, 201);
    const imgPost = (await imgPostRes.json()).data.post;
    assert.equal(imgPost.has_timelapse, false);
    assert.equal(imgPost.timelapse_video_url, null);
    assert.equal(imgPost.media_type, 'image');

    // 3. Toggle include_timelapse=true with timelapse_video_url creates video post (last frame + video)
    const vidPostRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/vid-last-frame.png',
        include_timelapse: true,
        timelapse_video_url: '/uploads/users/2/timelapses/moon-glow.mp4',
        caption: 'Drawing timelapse!',
      }),
    });
    assert.equal(vidPostRes.status, 201);
    const vidPost = (await vidPostRes.json()).data.post;
    assert.equal(vidPost.has_timelapse, true);
    assert.equal(vidPost.media_type, 'video');
    assert.ok(vidPost.timelapse_video_url.includes('/uploads/users/2/timelapses/moon-glow.mp4'));
    assert.ok(vidPost.post_image_url.includes('/uploads/users/2/posts/vid-last-frame.png'));

    // 4. Feed tab returns both image and video posts
    const feedRes = await fetch(`${baseUrl}/api/v1/user/posts?tab=feed`);
    assert.equal(feedRes.status, 200);
    const feedBody = await feedRes.json();
    assert.equal(feedBody.data.tab, 'feed');
    assert.ok(feedBody.data.posts.some((p) => p.id === imgPost.id));
    assert.ok(feedBody.data.posts.some((p) => p.id === vidPost.id));

    // 5. Pops tab (Reels) returns ONLY timelapse video posts
    const popsRes = await fetch(`${baseUrl}/api/v1/user/posts/pops`);
    assert.equal(popsRes.status, 200);
    const popsBody = await popsRes.json();
    assert.equal(popsBody.data.tab, 'pops');
    assert.ok(popsBody.data.posts.some((p) => p.id === vidPost.id));
    assert.equal(popsBody.data.posts.some((p) => p.id === imgPost.id), false);

    // 6. Play endpoint increments plays_count
    const playRes = await fetch(`${baseUrl}/api/v1/user/posts/${vidPost.id}/play`, {
      method: 'POST',
    });
    assert.equal(playRes.status, 200);
    assert.equal((await playRes.json()).data.plays_count, 1);

    // Clean up
    await fetch(`${baseUrl}/api/v1/user/posts/${imgPost.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    await fetch(`${baseUrl}/api/v1/user/posts/${vidPost.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
  });

  it('Inspirations (Feed, Pops & Profile), Following sort, share_url, and Post Reporting', async () => {
    // Admin creates a Feed image post and a Pops timelapse post
    const feedPostRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/1/posts/insp-feed.png',
        caption: 'Inspiration feed piece',
      }),
    });
    assert.equal(feedPostRes.status, 201);
    const feedPost = (await feedPostRes.json()).data.post;
    assert.ok(feedPost.share_url.includes(`/api/v1/user/posts/${feedPost.id}`));

    const popsPostRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/1/posts/insp-pop.png',
        include_timelapse: true,
        timelapse_video_url: '/uploads/users/1/timelapses/insp-pop.mp4',
        caption: 'Inspiration pop reel',
      }),
    });
    assert.equal(popsPostRes.status, 201);
    const popsPost = (await popsPostRes.json()).data.post;

    // userToken saves both Feed & Pops posts to Inspirations
    const saveFeedInsp = await fetch(`${baseUrl}/api/v1/user/posts/${feedPost.id}/inspiration`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(saveFeedInsp.status, 200);
    assert.equal((await saveFeedInsp.json()).data.is_inspiration, true);

    const savePopInsp = await fetch(`${baseUrl}/api/v1/user/posts/${popsPost.id}/inspiration`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(savePopInsp.status, 200);
    assert.equal((await savePopInsp.json()).data.saved, true);

    // Feed & Pops show is_inspiration: true for userToken
    const feedListBody = await (
      await fetch(`${baseUrl}/api/v1/user/posts`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    assert.equal(
      feedListBody.data.posts.find((p) => p.id === feedPost.id).is_inspiration,
      true
    );

    const popsListBody = await (
      await fetch(`${baseUrl}/api/v1/user/posts/pops`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    assert.equal(
      popsListBody.data.posts.find((p) => p.id === popsPost.id).is_inspiration,
      true
    );

    // Profile Inspirations shows both on user's profile and supports ?tab=pops + inspirations_count
    const meProfileBody = await (
      await fetch(`${baseUrl}/api/v1/user/profile`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    assert.equal(meProfileBody.data.counts.inspirations_count, 2);
    const myUserId = meProfileBody.data.user.id;

    const myInspBody = await (
      await fetch(`${baseUrl}/api/v1/user/profile/inspirations`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    assert.equal(myInspBody.data.total, 2);

    const pubInspPopsBody = await (
      await fetch(`${baseUrl}/api/v1/user/users/${myUserId}/inspirations?tab=pops`)
    ).json();
    assert.equal(pubInspPopsBody.data.total, 1);
    assert.equal(pubInspPopsBody.data.posts[0].id, popsPost.id);

    // Following sort in Feed
    await fetch(`${baseUrl}/api/v1/user/users/1/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const followingFeedBody = await (
      await fetch(`${baseUrl}/api/v1/user/posts?sort=following`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json();
    assert.ok(followingFeedBody.data.posts.some((p) => p.id === feedPost.id));
    await fetch(`${baseUrl}/api/v1/user/users/1/follow`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });

    // Remove from Inspirations
    const removeInsp = await fetch(`${baseUrl}/api/v1/user/posts/${feedPost.id}/inspiration`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(removeInsp.status, 200);
    assert.equal((await removeInsp.json()).data.is_inspiration, false);

    // Report reasons & reporting a post (rejects self-report 400 and duplicate 409)
    const reasonsRes = await fetch(`${baseUrl}/api/v1/user/posts/report-reasons`);
    assert.equal(reasonsRes.status, 200);
    assert.ok((await reasonsRes.json()).data.reasons.includes('inappropriate'));

    const selfReportRes = await fetch(`${baseUrl}/api/v1/user/posts/${feedPost.id}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'spam' }),
    });
    assert.equal(selfReportRes.status, 400);

    const reportRes = await fetch(`${baseUrl}/api/v1/user/posts/${feedPost.id}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ reason: 'inappropriate', details: 'Off-topic artwork' }),
    });
    assert.equal(reportRes.status, 201);
    assert.equal((await reportRes.json()).data.report.reason, 'inappropriate');

    const dupReportRes = await fetch(`${baseUrl}/api/v1/user/posts/${feedPost.id}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ reason: 'spam' }),
    });
    assert.equal(dupReportRes.status, 409);

    // Clean up posts
    await fetch(`${baseUrl}/api/v1/user/posts/${feedPost.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await fetch(`${baseUrl}/api/v1/user/posts/${popsPost.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });

  it('Feed search, user search, palette strip (colors_used/tools_used), and is_following_author on posts', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/1/posts/palette-post.png',
        caption: 'Emerald Princess artwork',
        colors_used: ['#0B5345', '#D4AC0D', '#5B3A29'],
        tools_used: ['bucket', 'brush', 'pen'],
      }),
    });
    assert.equal(createRes.status, 201);
    const createdPost = (await createRes.json()).data.post;
    assert.deepEqual(createdPost.colors_used, ['#0B5345', '#D4AC0D', '#5B3A29']);
    assert.deepEqual(createdPost.tools_used, ['bucket', 'brush', 'pen']);

    // Follow admin so is_following_author becomes true
    await fetch(`${baseUrl}/api/v1/user/users/1/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });

    // Search posts by caption
    const postSearchRes = await fetch(
      `${baseUrl}/api/v1/user/posts?search=emerald&sort=popular`,
      { headers: { Authorization: `Bearer ${userToken}` } }
    );
    assert.equal(postSearchRes.status, 200);
    const postSearchBody = await postSearchRes.json();
    const foundPost = postSearchBody.data.posts.find((p) => p.id === createdPost.id);
    assert.ok(foundPost);
    assert.equal(foundPost.is_following_author, true);
    assert.equal(foundPost.author_follow_status, 'accepted');
    assert.deepEqual(foundPost.colors_used, ['#0B5345', '#D4AC0D', '#5B3A29']);

    // Search users by username
    const userSearchRes = await fetch(`${baseUrl}/api/v1/user/users?search=admin`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userSearchRes.status, 200);
    const userSearchBody = await userSearchRes.json();
    const foundAdmin = userSearchBody.data.users.find((u) => u.id === 1);
    assert.ok(foundAdmin);
    assert.equal(foundAdmin.is_following, true);

    // Clean up
    await fetch(`${baseUrl}/api/v1/user/users/1/follow`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    await fetch(`${baseUrl}/api/v1/user/posts/${createdPost.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });

  it('POST /api/v1/user/posts enforces 200-char caption limit', async () => {
    const overRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/caption-over.png',
        caption: 'a'.repeat(201),
      }),
    });
    assert.equal(overRes.status, 400);
    const overBody = await overRes.json();
    assert.match(overBody.message, /200 characters/);

    const okRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        drawing_id: 1,
        post_image_url: '/uploads/users/2/posts/caption-ok.png',
        caption: 'a'.repeat(200),
      }),
    });
    assert.equal(okRes.status, 201);
    const okBody = await okRes.json();
    assert.equal(okBody.data.post.caption.length, 200);

    await fetch(`${baseUrl}/api/v1/user/posts/${okBody.data.post.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
  });

  it('Saved screen: freehand save, library item detail, suggestions, and is_favorite bookmark', async () => {
    // 1. Save pure freehand artwork (no drawing_id, no reference_image)
    const saveFreehandRes = await fetch(`${baseUrl}/api/v1/user/library/reference`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        colored_image_url: '/uploads/users/2/colored/freehand-sketch.png',
        fill_data: { strokes: [{ color: '#FF3B30' }] },
        is_completed: true,
      }),
    });
    assert.equal(saveFreehandRes.status, 201);
    const savedItem = (await saveFreehandRes.json()).data.item;
    assert.equal(savedItem.drawing_id, null);
    assert.equal(savedItem.is_freehand, true);
    assert.equal(savedItem.is_custom_reference, false);
    assert.equal(savedItem.title, 'Freehand Drawing');
    assert.ok(savedItem.thumbnail_url.includes('/uploads/users/2/colored/freehand-sketch.png'));

    // 2. Fetch single library item by ID
    const detailRes = await fetch(`${baseUrl}/api/v1/user/library/${savedItem.id}`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(detailRes.status, 200);
    const detailItem = (await detailRes.json()).data.item;
    assert.equal(detailItem.id, savedItem.id);
    assert.equal(detailItem.is_freehand, true);

    // 3. Publish freehand artwork in Community
    const publishRes = await fetch(`${baseUrl}/api/v1/user/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        library_id: savedItem.id,
        post_image_url: '/uploads/users/2/posts/freehand-post.png',
        caption: 'My freehand sketch',
      }),
    });
    assert.equal(publishRes.status, 201);
    const publishedPost = (await publishRes.json()).data.post;
    assert.equal(publishedPost.is_freehand, true);
    assert.equal(publishedPost.is_custom_reference, false);
    assert.equal(publishedPost.drawing, null);

    // 4. Toggle bookmark on drawing #2 and fetch "Other drawings you might enjoy"
    await fetch(`${baseUrl}/api/v1/user/favorites/toggle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ drawing_id: 2 }),
    });

    const sugRes = await fetch(`${baseUrl}/api/v1/user/drawings/suggestions?exclude_drawing_id=1&limit=6`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(sugRes.status, 200);
    const sugDrawings = (await sugRes.json()).data.drawings;
    assert.equal(sugDrawings.length, 6);
    assert.equal(sugDrawings.some((d) => d.id === 1), false);
    const favDrawing = sugDrawings.find((d) => d.id === 2);
    assert.ok(favDrawing);
    assert.equal(favDrawing.is_favorite, true);

    // Un-toggle favorite & clean up
    await fetch(`${baseUrl}/api/v1/user/favorites/toggle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ drawing_id: 2 }),
    });
    await fetch(`${baseUrl}/api/v1/user/posts/${publishedPost.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    await fetch(`${baseUrl}/api/v1/user/library/${savedItem.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` },
    });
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
