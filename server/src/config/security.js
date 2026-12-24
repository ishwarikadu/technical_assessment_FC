const PLACEHOLDER_JWT_SECRET = 'replace-this-with-a-long-random-secret';

function assertJwtSecret(secret) {
  if (
    typeof secret !== 'string' ||
    Buffer.byteLength(secret, 'utf8') < 32 ||
    secret === PLACEHOLDER_JWT_SECRET
  ) {
    throw new Error('JWT_SECRET must be a non-placeholder value of at least 32 bytes');
  }
}

module.exports = { assertJwtSecret };
