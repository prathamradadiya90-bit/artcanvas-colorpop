const env = require('../config/env');

/**
 * Derive the public base URL (protocol + host) from an Express request,
 * falling back to APP_URL when no request host is available.
 */
function getRequestBaseUrl(req) {
  if (req && typeof req.get === 'function') {
    const forwardedHost = req.get('x-forwarded-host');
    const host = (forwardedHost ? forwardedHost.split(',')[0].trim() : '') || req.get('host');
    if (host) {
      const forwardedProto = req.get('x-forwarded-proto');
      const proto = (forwardedProto ? forwardedProto.split(',')[0].trim() : '') || req.protocol || 'http';
      return `${proto}://${host}`;
    }
  }
  return (env.appUrl || '').replace(/\/$/, '');
}

/**
 * Strip the base URL when storing local/app asset paths so the database
 * persists relative paths (e.g. "/uploads/...") rather than host-bound URLs.
 */
function stripBaseUrl(value, req) {
  if (!value || typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed.startsWith('/')) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const reqOrigin = req ? getRequestBaseUrl(req) : null;
    const appOrigin = env.appUrl ? new URL(env.appUrl).origin : null;

    if (
      parsed.pathname.startsWith('/uploads/') ||
      parsed.pathname.startsWith('/assets/') ||
      (reqOrigin && parsed.origin === reqOrigin) ||
      (appOrigin && parsed.origin === appOrigin)
    ) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch (_err) {
    // Non-URL string; return as-is
  }

  return trimmed;
}

/**
 * Prepend the active request base URL to relative asset paths ("/...").
 */
function resolveUrl(value, baseUrl) {
  if (typeof value === 'string' && baseUrl && value.startsWith('/') && !value.startsWith('//')) {
    return `${baseUrl}${value}`;
  }
  return value;
}

/**
 * Recursively resolve any `*_url` fields in response payloads with `baseUrl`.
 */
function resolveResponseUrls(data, baseUrl) {
  if (!baseUrl || data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.map((item) => resolveResponseUrls(item, baseUrl));
  }
  if (typeof data === 'object' && !(data instanceof Date)) {
    const out = {};
    for (const [key, val] of Object.entries(data)) {
      if (key.endsWith('_url') && typeof val === 'string') {
        out[key] = resolveUrl(val, baseUrl);
      } else {
        out[key] = resolveResponseUrls(val, baseUrl);
      }
    }
    return out;
  }
  return data;
}

module.exports = {
  getRequestBaseUrl,
  stripBaseUrl,
  resolveUrl,
  resolveResponseUrls,
};
