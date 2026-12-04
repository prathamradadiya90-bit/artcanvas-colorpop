const USERNAME_REGEX = /^[a-z0-9._]{3,30}$/;

function normalizeUsername(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

function validateUsername(raw) {
  const normalized = normalizeUsername(raw);
  if (!normalized) {
    return { valid: false, username: normalized, reason: 'Username is required' };
  }
  if (normalized.length < 3 || normalized.length > 30) {
    return { valid: false, username: normalized, reason: 'Username must be between 3 and 30 characters' };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      username: normalized,
      reason: 'Username can only contain lowercase letters, numbers, periods, and underscores',
    };
  }
  if (normalized.startsWith('.') || normalized.endsWith('.') || normalized.includes('..')) {
    return {
      valid: false,
      username: normalized,
      reason: 'Username cannot start or end with a period or contain consecutive periods',
    };
  }
  return { valid: true, username: normalized, reason: null };
}

function toBaseUsername(seed) {
  const raw = typeof seed === 'string' ? seed.toLowerCase() : '';
  let cleaned = raw
    .replace(/[^a-z0-9._]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._]+|[._]+$/g, '');

  if (cleaned.length < 3) {
    cleaned = `${cleaned || 'artist'}_user`.slice(0, 20);
  }
  if (cleaned.length > 24) {
    cleaned = cleaned.slice(0, 24).replace(/[._]+$/g, '');
  }
  if (cleaned.length < 3) {
    cleaned = 'artist_user';
  }
  return cleaned;
}

module.exports = {
  normalizeUsername,
  validateUsername,
  toBaseUsername,
};
