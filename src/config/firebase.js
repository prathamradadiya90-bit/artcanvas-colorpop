const fs = require('fs');
const path = require('path');
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getMessaging } = require('firebase-admin/messaging');
const env = require('./env');
const logger = require('../utils/logger');

let firebaseAuth = null;
let firebaseMessaging = null;

function initFirebase() {
  if (firebaseAuth) return firebaseAuth;

  try {
    let credentialObj = null;

    if (env.firebase.serviceAccountJson) {
      credentialObj = JSON.parse(env.firebase.serviceAccountJson);
    } else if (env.firebase.serviceAccountPath) {
      const resolvedPath = path.resolve(process.cwd(), env.firebase.serviceAccountPath);
      if (fs.existsSync(resolvedPath)) {
        credentialObj = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
      }
    } else if (
      env.firebase.projectId &&
      env.firebase.clientEmail &&
      env.firebase.privateKey
    ) {
      credentialObj = {
        projectId: env.firebase.projectId,
        clientEmail: env.firebase.clientEmail,
        privateKey: env.firebase.privateKey,
      };
    }

    if (!credentialObj) {
      return null;
    }

    const app =
      getApps().length === 0
        ? initializeApp({
            credential: cert(credentialObj),
          })
        : getApps()[0];

    firebaseAuth = getAuth(app);
    firebaseMessaging = getMessaging(app);
    logger.info('Firebase Admin initialized');
    return firebaseAuth;
  } catch (err) {
    logger.error(`Failed to initialize Firebase Admin: ${err.message}`);
    return null;
  }
}

initFirebase();

module.exports = {
  getFirebaseAuth: () => firebaseAuth,
  getFirebaseMessaging: () => firebaseMessaging,
  isFirebaseConfigured: () => Boolean(firebaseAuth),
};
