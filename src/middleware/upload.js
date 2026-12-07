const multer = require('multer');

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
  'video/3gpp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error('Only PNG, JPEG, WEBP, or SVG images are allowed');
    err.statusCode = 400;
    return cb(err);
  },
});

const postMedia = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'timelapse_video') {
      if (ALLOWED_VIDEO_MIME_TYPES.has(file.mimetype)) {
        return cb(null, true);
      }
      const err = new Error('Only MP4, MOV, WEBM, M4V, or 3GP videos are allowed for timelapse_video');
      err.statusCode = 400;
      return cb(err);
    }
    if (ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error('Only PNG, JPEG, WEBP, or SVG images are allowed');
    err.statusCode = 400;
    return cb(err);
  },
});

upload.postMedia = postMedia;

module.exports = upload;
