const userModel = require('../../models/userModel');
const { uploadFile } = require('../../utils/storage');
const { success, error } = require('../../utils/response');

const MAX_NAME_LENGTH = 60;
const MAX_BIO_LENGTH = 150;

async function getProfile(req, res, next) {
  try {
    const counts = await userModel.getProfileCounts(req.user.id);
    return success(res, { user: req.user, counts });
  } catch (err) {
    return next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const fields = {};
    if (req.body.name !== undefined) {
      const trimmedName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (!trimmedName) {
        return error(res, 'Name cannot be empty', 400);
      }
      if (trimmedName.length > MAX_NAME_LENGTH) {
        return error(res, `Name must be at most ${MAX_NAME_LENGTH} characters`, 400);
      }
      fields.name = trimmedName;
    }
    if (req.body.username !== undefined) {
      fields.username = req.body.username;
    }
    if (req.body.bio !== undefined) {
      if (req.body.bio === null || String(req.body.bio).trim() === '') {
        fields.bio = null;
      } else {
        const trimmedBio = String(req.body.bio).trim();
        if (trimmedBio.length > MAX_BIO_LENGTH) {
          return error(res, `Bio must be at most ${MAX_BIO_LENGTH} characters`, 400);
        }
        fields.bio = trimmedBio;
      }
    }
  if (req.body.is_private !== undefined) {
      fields.is_private = req.body.is_private === true || req.body.is_private === 'true';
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

async function checkUsername(req, res, next) {
  try {
    const result = await userModel.isUsernameAvailable(req.query.username, req.user.id);
    return success(res, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = { getProfile, updateProfile, checkUsername };
