const jwt = require('jsonwebtoken');

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '12h' });
}

module.exports = { signToken };
