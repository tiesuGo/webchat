'use strict';

const MESSAGE_HISTORY_LIMIT = parseInt(process.env.MESSAGE_HISTORY_LIMIT || '100', 10);
const MAX_USERNAME_LEN = 32;
const MAX_ROOM_LEN = 48;
const MAX_MESSAGE_LEN = 1000;

const rooms = new Map();

function clean(str, max) {
  if (str === undefined || str === null) return '';
  const s = String(str).trim();
  if (s.length <= max) return s;
  return s.slice(0, max);
}

function getRoom(name) {
  let room = rooms.get(name);
  if (!room) {
    room = { users: new Map(), history: [] };
    rooms.set(name, room);
  }
  return room;
}

function usersOf(room) {
  return Array.from(room.users.values());
}

function attachChat(io) {
  io.on('connection', (socket) => {
    socket.on('chat:join', (payload) => {
      const raw = payload || {};
      // Username is set by the Clerk socket auth middleware in server/auth.js
      // from the verified session. We deliberately ignore payload.username so
      // clients cannot spoof identities over the WebSocket.
      const username = clean(socket.data.username, MAX_USERNAME_LEN);
      const roomName = clean(raw.room, MAX_ROOM_LEN);
      if (!username || !roomName) return;

      socket.data.room = roomName;
      socket.join(roomName);

      const room = getRoom(roomName);
      room.users.set(socket.id, username);

      socket.emit('chat:history', room.history);
      io.to(roomName).emit('chat:system', {
        text: `${username} joined`,
        ts: Date.now(),
      });
      io.to(roomName).emit('chat:users', usersOf(room));
    });

    socket.on('chat:message', (payload) => {
      const roomName = socket.data.room;
      if (!roomName) return;
      const text = clean(payload && payload.text, MAX_MESSAGE_LEN);
      if (!text) return;
      const room = getRoom(roomName);
      const msg = {
        user: socket.data.username,
        text,
        ts: Date.now(),
      };
      room.history.push(msg);
      if (room.history.length > MESSAGE_HISTORY_LIMIT) {
        room.history.splice(0, room.history.length - MESSAGE_HISTORY_LIMIT);
      }
      io.to(roomName).emit('chat:message', msg);
    });

    socket.on('chat:typing', (payload) => {
      const roomName = socket.data.room;
      if (!roomName) return;
      const isTyping = !!(payload && payload.isTyping);
      socket.to(roomName).emit('chat:typing', {
        user: socket.data.username,
        isTyping,
      });
    });

    socket.on('disconnect', () => {
      const roomName = socket.data.room;
      const username = socket.data.username;
      if (!roomName) return;
      const room = rooms.get(roomName);
      if (!room) return;
      room.users.delete(socket.id);
      io.to(roomName).emit('chat:system', {
        text: `${username} left`,
        ts: Date.now(),
      });
      io.to(roomName).emit('chat:users', usersOf(room));
      if (room.users.size === 0) {
        rooms.delete(roomName);
      }
    });
  });
}

module.exports = {
  attachChat,
  MESSAGE_HISTORY_LIMIT,
  MAX_USERNAME_LEN,
  MAX_ROOM_LEN,
  MAX_MESSAGE_LEN,
};
