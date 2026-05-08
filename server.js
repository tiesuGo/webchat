'use strict';

const http = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');
const { attachChat } = require('./server/chat');
const { clerkSocketAuth } = require('./server/auth');

const dev = process.env.NODE_ENV !== 'production';
const port = parseInt(process.env.PORT || '3000', 10);

// Lock Socket.IO's CORS down to the public origin if one is configured.
// The browser client opens `io({ path: '/socket.io' })` against its own
// origin, so same-origin traffic does not need permissive CORS. Leaving
// PUBLIC_ORIGIN unset falls back to Socket.IO's default, which does not
// set Access-Control-Allow-Origin (effectively same-origin only).
function buildSocketOptions() {
  const publicOrigin = process.env.PUBLIC_ORIGIN;
  if (publicOrigin && publicOrigin.trim()) {
    return { cors: { origin: publicOrigin.trim(), credentials: true } };
  }
  return {};
}

const app = next({ dev });

app.prepare().then(() => {
  const handler = app.getRequestHandler();

  const server = http.createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handler(req, res, parsedUrl);
  });

  const io = new Server(server, buildSocketOptions());
  // Authenticate the WebSocket handshake against Clerk before any chat
  // event handlers run. Unauthenticated sockets are rejected here.
  io.use(clerkSocketAuth);
  attachChat(io);

  server.listen(port, () => {
    console.log('webchat ready on', port);
  });
});
