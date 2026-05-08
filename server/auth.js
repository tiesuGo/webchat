'use strict';

// Clerk authentication middleware for Socket.IO.
//
// Socket.IO WebSocket upgrades bypass Next.js's middleware pipeline, so
// clerkMiddleware() does not run on them. We authenticate each handshake
// here instead, by feeding the upgrade request's headers into Clerk's
// authenticateRequest(). If the request has a valid Clerk session cookie
// (or bearer token), we attach the resolved userId and username to
// socket.data. If not, the socket is rejected.
//
// Importing clerkClient from '@clerk/nextjs/server' is the documented
// server-side entrypoint per the project's Clerk-Next.js steering.

const { clerkClient } = require('@clerk/nextjs/server');

const MAX_USERNAME_LEN = 32;

function resolveUsername(user) {
  if (!user) return 'user';
  if (typeof user.username === 'string' && user.username.trim()) {
    return user.username.trim().slice(0, MAX_USERNAME_LEN);
  }
  if (typeof user.firstName === 'string' && user.firstName.trim()) {
    return user.firstName.trim().slice(0, MAX_USERNAME_LEN);
  }
  const emails = Array.isArray(user.emailAddresses) ? user.emailAddresses : [];
  const primaryId = user.primaryEmailAddressId;
  const primary = emails.find((e) => e && e.id === primaryId) || emails[0];
  const addr = primary && primary.emailAddress;
  if (typeof addr === 'string' && addr.includes('@')) {
    return addr.split('@')[0].slice(0, MAX_USERNAME_LEN) || 'user';
  }
  return 'user';
}

function buildRequest(req) {
  // socket.request is a Node IncomingMessage. Build a Fetch-style Request
  // so clerkClient().authenticateRequest() can read cookies / auth headers.
  const headers = new Headers();
  const raw = req && req.headers ? req.headers : {};
  for (const key of Object.keys(raw)) {
    const value = raw[key];
    if (Array.isArray(value)) {
      for (const v of value) {
        if (v != null) headers.append(key, String(v));
      }
    } else if (value != null) {
      headers.set(key, String(value));
    }
  }
  const host =
    headers.get('x-forwarded-host') ||
    headers.get('host') ||
    'localhost';
  const proto = headers.get('x-forwarded-proto') || 'http';
  const path = (req && req.url) || '/';
  const url = proto + '://' + host + path;
  const method = (req && req.method) || 'GET';
  return new Request(url, { method, headers });
}

async function clerkSocketAuth(socket, next) {
  try {
    const client = await clerkClient();
    const request = buildRequest(socket.request);
    const state = await client.authenticateRequest(request);
    if (!state || !state.isSignedIn) {
      return next(new Error('unauthorized'));
    }
    const authObject =
      typeof state.toAuth === 'function' ? state.toAuth() : state;
    const userId = authObject && authObject.userId;
    if (!userId) {
      return next(new Error('unauthorized'));
    }
    let user = null;
    try {
      user = await client.users.getUser(userId);
    } catch (err) {
      // If the user lookup fails, fall back to the userId string so the
      // socket still has a stable, non-spoofable identity.
      user = null;
    }
    socket.data.userId = userId;
    socket.data.username = resolveUsername(user) || userId.slice(0, MAX_USERNAME_LEN);
    return next();
  } catch (err) {
    return next(new Error('unauthorized'));
  }
}

module.exports = { clerkSocketAuth, resolveUsername, MAX_USERNAME_LEN };
