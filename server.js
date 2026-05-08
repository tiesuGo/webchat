'use strict';

const http = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');
const { attachChat } = require('./server/chat');
const { clerkSocketAuth, parseAllowedOrigins } = require('./server/auth');

const dev = process.env.NODE_ENV !== 'production';
const port = parseInt(process.env.PORT || '3000', 10);

// Lock Socket.IO's CORS down to the public origin(s) if any are configured.
// The browser client opens `io({ path: '/socket.io' })` against its own
// origin, so same-origin traffic does not need permissive CORS. PUBLIC_ORIGIN
// accepts either a single origin or a comma-separated allowlist (e.g. a
// Render default URL plus a custom domain). If the list is empty, no cors
// option is set and Socket.IO falls back to its default (no
// Access-Control-Allow-Origin, effectively same-origin only).
function buildSocketOptions() {
  const origins = parseAllowedOrigins(process.env.PUBLIC_ORIGIN);
  if (origins.length === 0) return {};
  if (origins.length === 1) {
    return { cors: { origin: origins[0], credentials: true } };
  }
  return { cors: { origin: origins, credentials: true } };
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
