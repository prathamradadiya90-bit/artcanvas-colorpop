const logger = require('../utils/logger');
const { error } = require('../utils/response');

function notFound(req, res) {
  return error(res, `Route not found: ${req.method} ${req.originalUrl}`, 404);
}

function errorHandler(err, _req, res, _next) {
  logger.error(err);
  const status = err.statusCode || (err.name === 'MulterError' ? 400 : 500);
  const isProd = process.env.NODE_ENV === 'production';
  const message = status >= 500 && isProd ? 'Internal server error' : err.message || 'Internal server error';
  return error(res, message, status);
}

module.exports = { notFound, errorHandler };
