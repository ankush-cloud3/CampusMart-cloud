import { WebSocketServer, WebSocket } from 'ws';
import { sessionUser, COOKIE } from './auth.js';
import { config } from './config.js';

export function attachChat(server, app) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 256 });
  app.locals.publishChat = (...participants) => {
    for (const client of hub.clients) {
      if (participants.includes(client.userId) && client.readyState === WebSocket.OPEN) client.send('chat_changed');
    }
  };
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const origin = req.headers.origin;
    const localOrigin = `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`;
    if (req.url !== '/api/chat/live' || !(origin === localOrigin || config.clientOrigins.includes(origin))) {
      socket.destroy();
      return;
    }
    const cookie = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(COOKIE + '='));
    const token = cookie?.slice(COOKIE.length + 1);
    try {
      const user = await sessionUser(token);
      if (socket.destroyed) return;
      hub.handleUpgrade(req, socket, head, client => {
        client.userId = user.user_id;
        client.on('error', () => client.terminate());
        client.on('message', () => client.close(1008));
        client.send('ready');
        let alive = true;
        client.on('pong', () => { alive = true; });
        const heartbeat = setInterval(async () => {
          if (!alive) return client.terminate();
          alive = false;
          try {
            await sessionUser(token);
            if (client.readyState === WebSocket.OPEN) client.ping();
          } catch { client.close(1008); }
        }, 30000);
        client.on('close', () => clearInterval(heartbeat));
      });
    } catch { socket.destroy(); }
  });
  server.on('close', () => hub.close());
}
