const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'json';

const db = require('../src/config/db');
const env = require('../src/config/env');
const jwt = require('jsonwebtoken');
const firebase = require('../src/config/firebase');
const deviceModel = require('../src/models/deviceModel');
const notificationModel = require('../src/models/notificationModel');
const app = require('../src/app');

let server;
let baseUrl;
let userToken;
let adminToken;
const origGetMessaging = firebase.getFirebaseMessaging;

before(async () => {
  await db.initConnection();
  db.resetJsonStore();
  userToken = jwt.sign({ id: 2, role: 'user' }, env.jwt.secret, { expiresIn: '1h' });
  adminToken = jwt.sign({ id: 1, role: 'admin' }, env.jwt.secret, { expiresIn: '1h' });
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

afterEach(() => {
  firebase.getFirebaseMessaging = origGetMessaging;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('Firebase Push Notifications & Device Tokens', () => {
  it('registers, reassigns, validates, and unregisters device tokens', async () => {
    const badTokenRes = await fetch(`${baseUrl}/api/v1/user/devices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ token: '   ' }),
    });
    assert.equal(badTokenRes.status, 422);

    const badPlatformRes = await fetch(`${baseUrl}/api/v1/user/devices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ token: 'fcm-tok-1', platform: 'blackberry' }),
    });
    assert.equal(badPlatformRes.status, 400);

    const regRes = await fetch(`${baseUrl}/api/v1/user/devices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ token: 'fcm-tok-1', platform: 'android' }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.data.device.user_id, 2);
    assert.equal(regBody.data.device.token, 'fcm-tok-1');

    // Reassign same device token to admin user (user 1)
    const reassignRes = await fetch(`${baseUrl}/api/v1/user/devices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ token: 'fcm-tok-1', platform: 'ios' }),
    });
    assert.equal(reassignRes.status, 201);
    assert.deepEqual(await deviceModel.getTokensByUser(2), []);
    assert.deepEqual(await deviceModel.getTokensByUser(1), ['fcm-tok-1']);

    const delRes = await fetch(`${baseUrl}/api/v1/user/devices`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ token: 'fcm-tok-1' }),
    });
    assert.equal(delRes.status, 200);
    assert.equal((await delRes.json()).data.removed, true);
    assert.deepEqual(await deviceModel.getTokensByUser(1), []);
  });

  it('sends FCM high-priority data push for all 7 notification types and cleans stale tokens', async () => {
    db.resetJsonStore();
    await deviceModel.registerDevice({ userId: 2, token: 'valid-fcm-token', platform: 'android' });
    await deviceModel.registerDevice({ userId: 2, token: 'stale-fcm-token', platform: 'android' });

    const sentPayloads = [];
    firebase.getFirebaseMessaging = () => ({
      async sendEachForMulticast(payload) {
        sentPayloads.push(payload);
        return {
          successCount: payload.tokens.includes('stale-fcm-token') ? 1 : payload.tokens.length,
          failureCount: payload.tokens.includes('stale-fcm-token') ? 1 : 0,
          responses: payload.tokens.map((t) =>
            t === 'stale-fcm-token'
              ? { success: false, error: { code: 'messaging/registration-token-not-registered' } }
              : { success: true, messageId: 'msg-1' }
          ),
        };
      },
    });

    const cases = [
      { type: 'post_like', postId: 7, expectedBody: 'ART Canvas Draw Paint Color Admin liked your post' },
      { type: 'comment_like', postId: 7, commentId: 3, expectedBody: 'ART Canvas Draw Paint Color Admin liked your comment' },
      { type: 'post_comment', postId: 7, commentId: 4, previewText: 'Great coloring!', expectedBody: 'ART Canvas Draw Paint Color Admin commented: "Great coloring!"' },
      { type: 'comment_reply', postId: 7, commentId: 5, previewText: 'Thank you!', expectedBody: 'ART Canvas Draw Paint Color Admin replied: "Thank you!"' },
      { type: 'follow', expectedBody: 'ART Canvas Draw Paint Color Admin started following you' },
      { type: 'follow_request', expectedBody: 'ART Canvas Draw Paint Color Admin wants to follow you' },
      { type: 'follow_accepted', expectedBody: 'ART Canvas Draw Paint Color Admin accepted your follow request' },
    ];

    for (const c of cases) {
      await notificationModel.createNotification({
        recipientId: 2,
        actorId: 1,
        type: c.type,
        postId: c.postId || null,
        commentId: c.commentId || null,
        previewText: c.previewText || null,
      });
    }

    assert.equal(sentPayloads.length, 7);
    // Stale token removed after first multicast; subsequent pushes only target valid token
    assert.deepEqual(sentPayloads[0].tokens, ['valid-fcm-token', 'stale-fcm-token']);
    assert.deepEqual(sentPayloads[1].tokens, ['valid-fcm-token']);

    for (let i = 0; i < cases.length; i += 1) {
      const payload = sentPayloads[i];
      assert.equal(payload.android.priority, 'high');
      assert.equal(payload.data.type, cases[i].type);
      assert.equal(payload.data.title, 'ArtCanvas');
      assert.equal(payload.data.body, cases[i].expectedBody);
      assert.equal(typeof payload.data.notification_id, 'string');
      assert.equal(payload.data.actor_id, '1');
      if (cases[i].postId) assert.equal(payload.data.post_id, String(cases[i].postId));
      if (cases[i].commentId) assert.equal(payload.data.comment_id, String(cases[i].commentId));
    }
  });

  it('swallows FCM errors without breaking notification creation', async () => {
    await deviceModel.registerDevice({ userId: 2, token: 'err-token', platform: 'android' });
    firebase.getFirebaseMessaging = () => ({
      async sendEachForMulticast() {
        throw new Error('FCM temporary outage');
      },
    });

    const notif = await notificationModel.createNotification({
      recipientId: 2,
      actorId: 1,
      type: 'post_comment',
      postId: 9,
      commentId: 11,
      previewText: 'Nice work!',
    });
    assert.ok(notif && notif.id);
  });
});
