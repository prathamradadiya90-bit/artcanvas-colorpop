const env = require('./config/env');
const db = require('./config/db');
const logger = require('./utils/logger');
const app = require('./app');

async function start() {
  try {
    await db.initConnection();
    app.listen(env.port, () => {
      logger.info(`ART Canvas Draw Paint Color API server running on http://localhost:${env.port}`);
    });
  } catch (err) {
    logger.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
