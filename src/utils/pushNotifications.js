const firebase = require('../config/firebase');
const deviceModel = require('../models/deviceModel');
const logger = require('./logger');

const PUSH_TITLE = 'ArtCanvas';

const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

const PUSH_BODY_BUILDERS = {
  post_like: (actor) => `${actor} liked your post`,
  comment_like: (actor) => `${actor} liked your comment`,
  post_comment: (actor, preview) =>
    preview ? `${actor} commented: "${preview}"` : `${actor} commented on your post`,
  comment_reply: (actor, preview) =>
    preview ? `${actor} replied: "${preview}"` : `${actor} replied to your comment`,
  follow: (actor) => `${actor} started following you`,
  follow_request: (actor) => `${actor} wants to follow you`,
  follow_accepted: (actor) => `${actor} accepted your follow request`,
};

function buildPushBody(type, actorName, previewText = null) {
  const actor = actorName && String(actorName).trim() ? String(actorName).trim() : 'Someone';
  const preview = previewText && String(previewText).trim() ? String(previewText).trim() : null;
  const builder = PUSH_BODY_BUILDERS[type];
  return builder ? builder(actor, preview) : `${actor} interacted with your content`;
}

function buildPushData({ notification, actorName }) {
  const actor = actorName && String(actorName).trim() ? String(actorName).trim() : 'Someone';
  const data = {
    type: String(notification.type),
    notification_id: String(notification.id),
    actor_id: String(notification.actor_id),
    actor_name: actor,
    title: PUSH_TITLE,
    body: buildPushBody(notification.type, actor, notification.preview_text),
  };

  if (notification.post_id) data.post_id = String(notification.post_id);
  if (notification.drawing_id) data.drawing_id = String(notification.drawing_id);
  if (notification.comment_id) data.comment_id = String(notification.comment_id);

  return data;
}

async function sendNotificationPush({ notification, resolveActorName }) {
  const messaging = firebase.getFirebaseMessaging();
  if (!messaging || !notification || !notification.recipient_id) return;

  try {
    const tokens = await deviceModel.getTokensByUser(notification.recipient_id);
    if (tokens.length === 0) return;

    const actorName = resolveActorName ? await resolveActorName(notification.actor_id) : 'Someone';
    const data = buildPushData({ notification, actorName });

    const response = await messaging.sendEachForMulticast({
      tokens,
      data,
      android: { priority: 'high' },
      apns: {
        headers: { 'apns-priority': '5' },
        payload: {
          aps: {
            alert: { title: data.title, body: data.body },
            sound: 'default',
          },
        },
      },
    });

    if (response.failureCount > 0 && Array.isArray(response.responses)) {
      const staleTokens = [];
      response.responses.forEach((res, idx) => {
        if (!res.success && res.error && STALE_TOKEN_CODES.has(res.error.code)) {
          staleTokens.push(tokens[idx]);
        }
      });
      if (staleTokens.length > 0) {
        await deviceModel.removeTokens(staleTokens);
      }
    }
  } catch (err) {
    logger.warn(`FCM push delivery failed for notification ${notification.id}: ${err.message}`);
  }
}

module.exports = {
  PUSH_TITLE,
  STALE_TOKEN_CODES,
  buildPushBody,
  buildPushData,
  sendNotificationPush,
};
