/**
 * Standardize API JSON responses across all endpoints.
 */
function success(res, data = null, message = 'Success', statusCode = 200) {
  const payload = {
    success: true,
    message,
  };
  if (data !== null) {
    payload.data = data;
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
