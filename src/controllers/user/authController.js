const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { getFirebaseAuth, isFirebaseConfigured } = require('../../config/firebase');
const userModel = require('../../models/userModel');
const { success, error } = require('../../utils/response');

let customGoogleVerifier = null;

function setGoogleVerifier(fn) {
  customGoogleVerifier = fn;
}

async function verifyFirebaseIdToken(idToken) {
  if (customGoogleVerifier) {
    return customGoogleVerifier(idToken);
  }
  const decoded = await getFirebaseAuth().verifyIdToken(idToken);
  return {
    sub: decoded.uid || decoded.sub,
    email: decoded.email,
    email_verified: decoded.email_verified,
    name: decoded.name,
    picture: decoded.picture,
    provider: 'firebase',
  };
}

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
  });
}

async function googleSignIn(req, res, next) {
  try {
    if (!customGoogleVerifier && !isFirebaseConfigured()) {
      return error(res, 'Firebase authentication is not configured', 503);
    }

    const { id_token } = req.body;
    let payload;
    try {
      payload = await verifyFirebaseIdToken(id_token);
    } catch (_err) {
      return error(res, 'Invalid or expired Firebase ID token', 401);
    }

    const externalId = payload && (payload.uid || payload.sub);
    if (!payload || !externalId || !payload.email) {
      return error(res, 'Google account email and ID are required', 401);
    }

    if (payload.email_verified === false) {
      return error(res, 'Google account email is not verified', 403);
    }

    let isNewUser = false;
    let user = await userModel.findByGoogleId(externalId);

    if (!user) {
      const existingByEmail = await userModel.findByEmail(payload.email);
      if (existingByEmail) {
        const updates = { google_id: externalId };
        if (!existingByEmail.avatar_url && payload.picture) {
          updates.avatar_url = payload.picture;
        }
        if (!existingByEmail.username) {
          updates.username = await userModel.generateUniqueUsername(
            existingByEmail.email.split('@')[0] || existingByEmail.name
          );
        }
        user = await userModel.update(existingByEmail.id, updates);
      } else {
        isNewUser = true;
        user = await userModel.create({
          name: payload.name || payload.email.split('@')[0],
          email: payload.email,
          passwordHash: null,
          googleId: externalId,
          authProvider: payload.provider || 'firebase',
          avatarUrl: payload.picture || null,
          role: 'user',
        });
      }
    }

    const token = signToken(user);
    return success(
      res,
      {
        token,
        is_new_user: isNewUser,
        user: userModel.sanitizeUser(user),
      },
      'Google sign-in successful'
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { googleSignIn, setGoogleVerifier };
