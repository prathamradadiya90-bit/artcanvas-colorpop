const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const userRoutes = require('./routes/user');
const adminRoutes = require('./routes/admin');
const { UPLOADS_ROOT } = require('./utils/storage');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const db = require('./config/db');
const { success } = require('./utils/response');

const app = express();

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

app.use(
  '/uploads',
  express.static(UPLOADS_ROOT, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', 'sandbox');
    },
  })
);

app.get('/health', (_req, res) => {
  return success(res, {
    status: 'ok',
    db_mode: db.getMode(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/v1/user', userRoutes);
app.use('/api/v1/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
