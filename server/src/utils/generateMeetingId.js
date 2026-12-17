const crypto = require('crypto');

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomChunk(length) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

/**
 * Generates a clean, readable MeetSpace meeting ID like "abc-defg-hij".
 */
function generateMeetingId() {
  return `${randomChunk(3)}-${randomChunk(4)}-${randomChunk(3)}`;
}

/**
 * Extracts a normalized meeting ID from either a raw ID or a full URL.
 */
function normalizeMeetingId(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return '';
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const segments = url.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1] || '';
      return last.toLowerCase();
    }
  } catch {
    // Fall through to path parsing
  }

  const parts = trimmed.split('/').filter(Boolean);
  return (parts[parts.length - 1] || '').toLowerCase();
}

module.exports = { generateMeetingId, normalizeMeetingId };
