const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'json';

const db = require('../src/config/db');
const app = require('../src/app');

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

describe('ColourPop API', () => {
  it('GET /health returns ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
  });

  it('GET /api/v1/user/home returns sections and pro banner', async () => {
    const res = await fetch(`${baseUrl}/api/v1/user/home`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.pro_banner);
    assert.equal(body.data.sections.length, 3);

    const firstDrawing = body.data.sections[0].drawings[0];
    assert.ok(firstDrawing.line_art_url);
    assert.ok(firstDrawing.reference_image_url);
    assert.ok(firstDrawing.thumbnail_url);
  });

  it('GET /api/v1/user/drawings/1 returns line_art_url and reference_image_url', async () => {
    const res = await fetch(`${baseUrl}/api/v1/user/drawings/1`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.drawing.title, 'Moon Glow');
    assert.ok(body.data.drawing.line_art_url);
    assert.ok(body.data.drawing.reference_image_url);
  });

  it('POST /api/v1/user/auth/register & login', async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/user/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Artist',
        email: 'artist@example.com',
        password: 'password123',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.ok(regBody.data.token);
    userToken = regBody.data.token;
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
