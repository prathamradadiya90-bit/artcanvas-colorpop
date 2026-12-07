const dotenv = require('dotenv');
dotenv.config();

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.APP_URL || `http://localhost:${Number(process.env.PORT) || 5000}`,
  db: {
    mode: process.env.DB_MODE || 'postgres',
    fallback: process.env.DB_FALLBACK !== 'false',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'colorpop',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    connectionString: process.env.DATABASE_URL || null,
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'colorpop-dev-secret-key',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  firebase: {
    serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '',
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .replace(/\\n/g, '\n'),
  },
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    bucket: process.env.AWS_S3_BUCKET || process.env.AWS_S3_BUCKET_NAME || 'colorpop-assets',
    publicUrl: process.env.S3_PUBLIC_URL || '',
  },
};
