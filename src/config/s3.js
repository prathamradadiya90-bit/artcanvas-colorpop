const { S3Client } = require('@aws-sdk/client-s3');
const env = require('./env');

const isS3Configured = Boolean(
  env.aws.accessKeyId && env.aws.secretAccessKey && env.aws.bucket
);

const s3Client = isS3Configured
  ? new S3Client({
      region: env.aws.region,
      credentials: {
        accessKeyId: env.aws.accessKeyId,
        secretAccessKey: env.aws.secretAccessKey,
      },
    })
  : null;

module.exports = {
  s3Client,
  isS3Configured,
  bucket: env.aws.bucket,
  region: env.aws.region,
  publicUrl: env.aws.publicUrl,
};
