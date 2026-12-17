const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');

const COOKIE_NAME = 'meetspace_token';

function getJwtSecret() {
  return process.env.JWT_SECRET || 'meetspace_dev_secret_key_2026';
}

function signToken(user) {
  return jwt.sign(
    {
      type: 'user',
      userId: user._id.toString(),
      email: user.email,
    },
    getJwtSecret(),
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
}

function signGuestToken({ name, email = '', meetingId, avatarColor = '#0ea5e9' }) {
  const guestId = `guest_${crypto.randomBytes(8).toString('hex')}`;
  const token = jwt.sign(
    {
      type: 'guest',
      guestId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      meetingId,
      avatarColor,
    },
    getJwtSecret(),
    { expiresIn: '24h' }
  );
  return {
    token,
    guest: {
      id: guestId,
      guestId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      avatarColor,
      isGuest: true,
      meetingId,
    },
  };
}

function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  if (req.headers['x-guest-token']) {
    return String(req.headers['x-guest-token']).trim();
  }
  return null;
}

async function resolvePrincipalFromToken(token) {
  if (!token) return null;
  const decoded = jwt.verify(token, getJwtSecret());

  if (decoded.type === 'guest') {
    return {
      isGuest: true,
      id: decoded.guestId,
      guestId: decoded.guestId,
      name: decoded.name,
      email: decoded.email || '',
      avatarColor: decoded.avatarColor || '#0ea5e9',
      meetingId: decoded.meetingId,
    };
  }

  const user = await User.findById(decoded.userId);
  if (!user) return null;

  return {
    isGuest: false,
    id: user._id.toString(),
    _id: user._id,
    name: user.name,
    email: user.email,
    avatarColor: user.avatarColor,
    roleTitle: user.roleTitle,
    userDoc: user,
  };
}

async function protect(req, res, next) {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({ message: 'Authentication required. Please log in.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.type === 'guest') {
      return res.status(401).json({ message: 'Full account login required for this action.' });
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(401).json({ message: 'User account no longer exists.' });
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired session. Please log in again.' });
  }
}

async function protectOrGuest(req, res, next) {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({ message: 'Please sign in or enter a guest name to continue.' });
    }

    const principal = await resolvePrincipalFromToken(token);
    if (!principal) {
      return res.status(401).json({ message: 'Invalid or expired session.' });
    }

    req.principal = principal;
    if (!principal.isGuest) {
      req.user = principal.userDoc;
    }
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired session.' });
  }
}

async function optionalAuth(req, res, next) {
  try {
    const token = extractTokenFromRequest(req);
    if (token) {
      const principal = await resolvePrincipalFromToken(token);
      if (principal) {
        req.principal = principal;
        if (!principal.isGuest) {
          req.user = principal.userDoc;
        }
      }
    }
  } catch {
    // Ignore invalid optional token
  }
  return next();
}

async function verifySocketToken(token) {
  if (!token) {
    throw new Error('Authentication token missing');
  }
  const principal = await resolvePrincipalFromToken(token);
  if (!principal) {
    throw new Error('User or guest session not found');
  }
  return principal;
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}

module.exports = {
  COOKIE_NAME,
  signToken,
  signGuestToken,
  protect,
  protectOrGuest,
  optionalAuth,
  verifySocketToken,
  setAuthCookie,
  clearAuthCookie,
};
