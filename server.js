'use strict';

const http = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');
const { attachChat } = require('./server/chat');

const dev = process.env.NODE_ENV !== 'production';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev });

app.prepare().then(() => {
  const handler = app.getRequestHandler();

  const server = http.createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handler(req, res, parsedUrl);
  });

  const io = new Server(server, { cors: { origin: '*' } });
  attachChat(io);

  server.listen(port, () => {
    console.log('webchat ready on', port);
  });
});
