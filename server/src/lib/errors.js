function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function isDuplicateKey(error) {
  return error && error.code === 11000;
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (isDuplicateKey(error)) return res.status(409).json({ error: 'DUPLICATE_RESOURCE' });
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(422).json({ error: 'INVALID_INPUT' });
  }
  return res.status(500).json({ error: 'INTERNAL_ERROR' });
}

module.exports = { asyncRoute, errorHandler, isDuplicateKey };
