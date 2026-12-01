const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const userModel = require('../../models/userModel');
const { success, error } = require('../../utils/response');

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
    const user = await userModel.create({ name, email, passwordHash, role: 'user' });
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

module.exports = { register, login };
