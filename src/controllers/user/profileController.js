const userModel = require('../../models/userModel');
const { uploadFile } = require('../../utils/storage');
const { success, error } = require('../../utils/response');

async function getProfile(req, res) {
  return success(res, { user: req.user });
}

async function updateProfile(req, res, next) {
  try {
    const fields = {};
    if (req.body.name) {
      fields.name = req.body.name.trim();
    }
    if (req.file) {
      fields.avatar_url = await uploadFile(req.file, `users/${req.user.id}/avatar`);
    }

    const updated = await userModel.update(req.user.id, fields);
    if (!updated) {
      return error(res, 'User not found', 404);
    }

    return success(res, { user: userModel.sanitizeUser(updated) }, 'Profile updated');
  } catch (err) {
    return next(err);
  }
}

module.exports = { getProfile, updateProfile };
