class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function parsePositiveInt(value, fieldName = 'id') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `Invalid ${fieldName}: must be a positive integer`);
  }
  return num;
}

function parsePagination(query = {}, { defaultLimit = 30, maxLimit = 100 } = {}) {
  let limit = defaultLimit;
  if (query.limit !== undefined && query.limit !== '') {
    const parsed = Number(query.limit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new HttpError(400, 'Invalid limit: must be a positive integer');
    }
    limit = Math.min(parsed, maxLimit);
  }

  let offset = 0;
  if (query.offset !== undefined && query.offset !== '') {
    const parsed = Number(query.offset);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new HttpError(400, 'Invalid offset: must be a non-negative integer');
    }
    offset = parsed;
  }

  return { limit, offset };
}

module.exports = { HttpError, parsePositiveInt, parsePagination };
