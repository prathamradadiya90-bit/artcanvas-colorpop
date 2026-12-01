const logger = require('../utils/logger');
const { error } = require('../utils/response');

function notFound(req, res) {
  return error(res, `Route not found: ${req.method} ${req.originalUrl}`, 404);
}

function errorHandler(err, _req, res, _next) {
  logger.error(err);
  const status = err.statusCode || (err.name === 'MulterError' ? 400 : 500);
  return error(res, err.message || 'Internal server error', status);
}

module.exports = { notFound, errorHandler };
