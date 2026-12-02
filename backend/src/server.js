import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { recoverStaleRunsOnStartup } from './modules/agent/orchestrator.js';

const app = createApp();
const httpServer = http.createServer(app);

export const io = new SocketIOServer(httpServer, {
  cors: {
    origin: env.FRONTEND_URL,
    credentials: true,
  },
});

app.set('io', io);

io.on('connection', (socket) => {
  socket.on('join:tournament', (tournamentId) => {
    if (tournamentId !== undefined && tournamentId !== null && String(tournamentId).trim() !== '') {
      const room = `tournament_${tournamentId}`;
      socket.join(room);
    }
  });

  socket.on('leave:tournament', (tournamentId) => {
    if (tournamentId !== undefined && tournamentId !== null && String(tournamentId).trim() !== '') {
      socket.leave(`tournament_${tournamentId}`);
    }
  });

  socket.on('join:run', (runId) => {
    if (runId !== undefined && runId !== null && String(runId).trim() !== '') {
      const room = `run_${runId}`;
      socket.join(room);
    }
  });

  socket.on('leave:run', (runId) => {
    if (runId !== undefined && runId !== null && String(runId).trim() !== '') {
      socket.leave(`run_${runId}`);
    }
  });
});

httpServer.listen(env.PORT, () => {
  console.log(`🚀 OpsPulse Studio backend running on http://localhost:${env.PORT}`);
  console.log(`   CORS origin: ${env.FRONTEND_URL}`);
  recoverStaleRunsOnStartup()
    .then((res) => {
      if (res.recoveredCount > 0) {
        console.warn(`⚠️  Marked ${res.recoveredCount} interrupted RUNNING agent run(s) as FAILED on startup.`);
      }
    })
    .catch((err) => {
      console.error('Startup agent recovery check failed:', err.message);
    });
});
