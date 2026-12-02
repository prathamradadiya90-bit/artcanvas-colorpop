const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const env = require('../../config/env');
const { getFirebaseAuth, isFirebaseConfigured } = require('../../config/firebase');
const userModel = require('../../models/userModel');
const { success, error } = require('../../utils/response');

const oauthClient = new OAuth2Client();

let customGoogleVerifier = null;

function setGoogleVerifier(fn) {
  customGoogleVerifier = fn;
}

async function verifyGoogleIdToken(idToken) {
  if (customGoogleVerifier) {
    return customGoogleVerifier(idToken);
  }
  if (isFirebaseConfigured()) {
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
  const verifyOptions = { idToken };
  if (env.google.clientIds.length > 0) {
    verifyOptions.audience = env.google.clientIds;
  }
  const ticket = await oauthClient.verifyIdToken(verifyOptions);
  return ticket.getPayload();
}

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
  });
}

async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;
    const existing = await userModel.findByEmail(email);
    if (existing) {
      return error(res, 'Email is already registered', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await userModel.create({
      name,
      email,
      passwordHash,
      authProvider: 'local',
      role: 'user',
    });
    const token = signToken(user);

    return success(
      res,
      { token, user: userModel.sanitizeUser(user) },
      'Account created successfully',
      201
    );
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await userModel.findByEmail(email);
    if (!user) {
      return error(res, 'Invalid email or password', 401);
    }

    if (!user.password_hash) {
      return error(res, 'This account uses Google Sign-In. Please continue with Google.', 401);
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return error(res, 'Invalid email or password', 401);
    }

    const token = signToken(user);
    return success(res, { token, user: userModel.sanitizeUser(user) }, 'Login successful');
  } catch (err) {
    return next(err);
  }
}

async function googleSignIn(req, res, next) {
  try {
    const { id_token } = req.body;
    let payload;
    try {
      payload = await verifyGoogleIdToken(id_token);
    } catch (_err) {
      return error(res, 'Invalid or expired Google ID token', 401);
    }

    const externalId = payload.sub || payload.uid;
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
        user = await userModel.update(existingByEmail.id, updates);
      } else {
        isNewUser = true;
        user = await userModel.create({
          name: payload.name || payload.email.split('@')[0],
          email: payload.email,
          passwordHash: null,
          googleId: externalId,
          authProvider: payload.provider || 'google',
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

module.exports = { register, login, googleSignIn, setGoogleVerifier };
