const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/auth');
const labRoutes = require('./routes/labs');
const slotRoutes = require('./routes/slots');
const meRoutes = require('./routes/me');
const { errorHandler } = require('./lib/errors');

function createApp() {
  const app = express();
  const origin = process.env.CLIENT_ORIGIN;
  app.use(cors(origin ? { origin } : undefined));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/labs', labRoutes);
  app.use('/api/v1/slots', slotRoutes);
  app.use('/api/v1/me', meRoutes);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
