const jwt = require('jsonwebtoken');
const env = require('../config/env');
const userModel = require('../models/userModel');
const { error } = require('../utils/response');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return error(res, 'Authentication token required', 401);
    }

    const decoded = jwt.verify(token, env.jwt.secret);
    const user = await userModel.findById(decoded.id);
    if (!user) {
      return error(res, 'User not found', 401);
    }

    req.user = userModel.sanitizeUser(user);
    return next();
  } catch (err) {
    return error(res, 'Invalid or expired token', 401);
  }
}

async function optionalAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (token) {
      const decoded = jwt.verify(token, env.jwt.secret);
      const user = await userModel.findById(decoded.id);
      if (user) {
        req.user = userModel.sanitizeUser(user);
      }
    }
  } catch (_err) {
    // Ignore invalid optional token
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return error(res, 'Admin access required', 403);
  }
  return next();
}

module.exports = { authenticate, optionalAuth, requireAdmin };
