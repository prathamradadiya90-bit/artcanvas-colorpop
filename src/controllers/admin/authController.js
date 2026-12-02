const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const userModel = require('../../models/userModel');
const { success, error } = require('../../utils/response');

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await userModel.findByEmail(email);
    if (!user || user.role !== 'admin' || !user.password_hash) {
      return error(res, 'Invalid admin credentials', 401);
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return error(res, 'Invalid admin credentials', 401);
    }

    const token = jwt.sign({ id: user.id, role: user.role }, env.jwt.secret, {
      expiresIn: env.jwt.expiresIn,
    });

    return success(res, { token, admin: userModel.sanitizeUser(user) }, 'Admin login successful');
  } catch (err) {
    return next(err);
  }
}

module.exports = { login };
