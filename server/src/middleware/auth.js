const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function loadAuthenticatedUser(req, res, next, optional) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    if (optional) return next();
    return res.status(401).json({ error: 'UNAUTHENTICATED' });
  }

  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(claims.sub).select('_id role name email');
    if (!user || user.role !== claims.role) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    req.user = user;
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'UNAUTHENTICATED' });
    }
    return next(error);
  }
}

function authenticate(req, res, next) {
  return loadAuthenticatedUser(req, res, next, false);
}

function optionalAuthenticate(req, res, next) {
  return loadAuthenticatedUser(req, res, next, true);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'FORBIDDEN' });
    return next();
  };
}

module.exports = { authenticate, optionalAuthenticate, requireRole };
