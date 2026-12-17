require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');

const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { registerSocketHandlers } = require('./socket/socketHandler');

const PORT = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

async function startServer() {
  await connectDB();

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: CLIENT_URL,
      credentials: true,
    },
  });

  app.set('io', io);
  registerSocketHandlers(io);

  server.listen(PORT, () => {
    console.log(`[Server] MeetSpace backend running on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    console.log('[Server] Shutting down gracefully...');
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[Server] Startup failure:', err);
  process.exit(1);
});
