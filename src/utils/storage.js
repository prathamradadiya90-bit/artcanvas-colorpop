const fs = require('fs');
const path = require('path');
const { Upload } = require('@aws-sdk/lib-storage');
const { v4: uuidv4 } = require('uuid');
const env = require('../config/env');
const { s3Client, isS3Configured, bucket, region, publicUrl } = require('../config/s3');

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

/**
 * Uploads a multer file buffer to AWS S3 when configured,
 * or saves it locally under /uploads/<folder> for local development.
 */
async function uploadFile(file, folder = 'general') {
  if (!file) return null;

  const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
  const filename = `${uuidv4()}${ext}`;
  const key = `${folder}/${filename}`;

  if (isS3Configured && s3Client) {
    const upload = new Upload({
      client: s3Client,
      params: {
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype || 'image/png',
      },
    });
    await upload.done();

    if (publicUrl) {
      return `${publicUrl.replace(/\/$/, '')}/${key}`;
    }
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  }

  const targetDir = path.join(UPLOADS_ROOT, folder);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, filename), file.buffer);
  return `${env.appUrl}/uploads/${key}`;
}

module.exports = { uploadFile, UPLOADS_ROOT };
