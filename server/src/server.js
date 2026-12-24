require('dotenv').config();
const http = require('http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const { createApp } = require('./app');
const User = require('./models/User');
const Lab = require('./models/Lab');
const { assertJwtSecret } = require('./config/security');
const MAX_LAB_SUBSCRIPTIONS = 10;

async function start() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI must be configured');
  assertJwtSecret(process.env.JWT_SECRET);
  await mongoose.connect(process.env.MONGODB_URI);
  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: process.env.CLIENT_ORIGIN ? { origin: process.env.CLIENT_ORIGIN } : undefined,
  });
  app.set('io', io);
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (typeof token !== 'string') return next(new Error('UNAUTHENTICATED'));
      const claims = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(claims.sub).select('_id role');
      if (!user || user.role !== claims.role) return next(new Error('UNAUTHENTICATED'));
      socket.data.userId = user.id;
      next();
    } catch (error) {
      next(new Error('UNAUTHENTICATED'));
    }
  });
  io.on('connection', (socket) => {
    socket.data.pendingLabSubscriptions = new Set();
    socket.on('lab:subscribe', (labId, acknowledge) => {
      const ack = typeof acknowledge === 'function' ? acknowledge : () => {};
      if (!mongoose.isValidObjectId(labId)) return ack({ error: 'INVALID_LAB_ID' });
      const normalizedLabId = new mongoose.Types.ObjectId(labId).toString();
      const roomName = `lab:${normalizedLabId}`;
      if (socket.rooms.has(roomName)) return ack({ ok: true });
      if (socket.data.pendingLabSubscriptions.has(roomName)) return ack({ error: 'SUBSCRIPTION_PENDING' });
      const subscriptionCount =
        [...socket.rooms].filter((room) => room.startsWith('lab:')).length +
        socket.data.pendingLabSubscriptions.size;
      if (subscriptionCount >= MAX_LAB_SUBSCRIPTIONS) return ack({ error: 'SUBSCRIPTION_LIMIT' });

      socket.data.pendingLabSubscriptions.add(roomName);
      Lab.exists({ _id: normalizedLabId, active: true })
        .then((lab) => {
          if (!lab) return ack({ error: 'LAB_NOT_FOUND' });
          if (!socket.data.pendingLabSubscriptions.has(roomName)) {
            return ack({ error: 'SUBSCRIPTION_CANCELLED' });
          }
          socket.join(roomName);
          return ack({ ok: true });
        })
        .catch((error) => {
          process.stderr.write(`Socket lab subscription failed: ${error.name}\n`);
          ack({ error: 'SUBSCRIPTION_FAILED' });
        })
        .finally(() => {
          socket.data.pendingLabSubscriptions.delete(roomName);
        });
    });
    socket.on('lab:unsubscribe', (labId) => {
      if (mongoose.isValidObjectId(labId)) {
        const roomName = `lab:${new mongoose.Types.ObjectId(labId).toString()}`;
        socket.data.pendingLabSubscriptions.delete(roomName);
        socket.leave(roomName);
      }
    });
    socket.on('disconnect', () => socket.data.pendingLabSubscriptions.clear());
  });

  const port = Number(process.env.PORT || 4000);
  server.listen(port, () => process.stdout.write(`API listening on ${port}\n`));
}

start().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
