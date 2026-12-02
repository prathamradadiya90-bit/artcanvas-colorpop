const admin = require('firebase-admin');
const env = require('./env');
const logger = require('../utils/logger');

let firebaseAuth = null;

function initFirebase() {
  if (firebaseAuth) return firebaseAuth;

  try {
    let credentialObj = null;

    if (env.firebase.serviceAccountJson) {
      credentialObj = JSON.parse(env.firebase.serviceAccountJson);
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

    if (admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(credentialObj),
      });
    }

    firebaseAuth = admin.auth();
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
  isFirebaseConfigured: () => Boolean(firebaseAuth),
};
