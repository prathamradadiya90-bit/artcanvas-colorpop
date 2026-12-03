const { getRequestBaseUrl, resolveResponseUrls } = require('./url');

/**
 * Standardize API JSON responses across all endpoints.
 */
function success(res, data = null, message = 'Success', statusCode = 200) {
  const payload = {
    success: true,
    message,
  };
  if (data !== null) {
    const baseUrl = getRequestBaseUrl(res.req);
    payload.data = resolveResponseUrls(data, baseUrl);
  }
  return res.status(statusCode).json(payload);
}

function error(res, message = 'Internal server error', statusCode = 500, errors = null) {
  const payload = {
    success: false,
    message,
  };
  if (errors) {
    payload.errors = errors;
  }
  return res.status(statusCode).json(payload);
}

module.exports = { success, error };
