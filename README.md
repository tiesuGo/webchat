# webchat

A minimal real-time web chat built on Next.js 14 and Socket.IO, with [Clerk](https://clerk.com) for sign in / sign up. Deploys to [Render](https://render.com) as a single web service.

## Features

- Clerk-powered sign in / sign up; the chat is gated so only authenticated users can join a room.
- Real-time messaging over WebSockets (Socket.IO).
- Multiple rooms: anyone who picks the same room name shares a channel.
- Online-users sidebar, live updated as people join and leave.
- Typing indicator ("alice is typing...").
- Join / leave system notices.
- Per-room bounded message history so new joiners see recent context.
- Responsive UI that works on mobile (single-column) and desktop (sidebar layout).
- Usernames are derived from the authenticated Clerk identity server-side on the WebSocket handshake, not from client-supplied payloads, so users cannot impersonate each other even with a hand-rolled Socket.IO client.
- Single process, single port: one Node service handles both the Next.js UI and the WebSocket layer.
- Health endpoint at `/healthz` for Render health checks.

## Tech stack

- **Next.js 14** (App Router) + **TypeScript** + **React 18** for the UI.
- **Clerk** (`@clerk/nextjs`) for auth. `ClerkProvider` wraps the tree in `app/layout.tsx`; the chat page is an async server component that gates on `auth()` from `@clerk/nextjs/server`, and the Socket.IO handshake is authenticated against the Clerk session server-side so usernames cannot be spoofed.
- **Socket.IO 4** for the realtime layer.
- **Custom Node server** (`server.js`) that boots Next.js via `next({ dev }).prepare()` and attaches Socket.IO to the same `http.Server`. This single-server wrapper is required because Next.js does not ship a built-in WebSocket entrypoint; attaching `io` to Next's HTTP server is the simplest way to keep both the app and the Socket.IO endpoint on one port and one origin (no CORS, no second service on Render).

## Quick start (local dev)

Prerequisites: Node.js 18.18 or newer.

```bash
git clone <your-fork-url> webchat
cd webchat
npm install
```

Create a `.env.local` file in the project root with your Clerk keys (get them from the [Clerk dashboard](https://dashboard.clerk.com/)):

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

Start the dev server and open the app:

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). Click **Sign up** in the header to create your first test user, then sign in and pick a room to join.

Environment overrides:

```bash
PORT=4000 MESSAGE_HISTORY_LIMIT=50 npm run dev
```

## Deploy to Render

The recommended path uses `render.yaml` as a Render Blueprint.

### Blueprint (recommended)

1. Push this repository to GitHub (or GitLab / Bitbucket).
2. In the Render dashboard, click **New** -> **Blueprint**.
3. Connect the repository. Render reads `render.yaml` from the repo root and provisions a single free-plan Node web service named `webchat` with build command `npm install && npm run build` and start command `npm start`.
4. On the first deploy, Render prompts you for the values of any environment variables marked `sync: false`. You will be prompted for:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`

   Grab both from the [Clerk dashboard](https://dashboard.clerk.com/) (your application's **API Keys** page) and paste them in.
5. Approve. Render builds, deploys, and gives you a public `*.onrender.com` URL.

Subsequent pushes to the default branch redeploy automatically (`autoDeploy: true`).

### Manual web service (no Blueprint)

If you prefer to click through the UI yourself:

1. Render dashboard -> **New** -> **Web Service**.
2. Connect the repository.
3. Set:
   - **Runtime:** Node
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/healthz`
   - **Plan:** Free (or higher if you want it to stay awake)
4. Under **Environment**, add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and (optionally) `MESSAGE_HISTORY_LIMIT`.
5. Create the service. Render gives you a `*.onrender.com` URL once the first deploy finishes.

## Next steps after deploy

1. Add your Clerk keys to `.env.local` (for local dev) or to the Render service environment (for production):

   ```bash
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   ```

2. Start the dev server:

   ```bash
   npm run dev
   ```

3. Sign up as the first test user by clicking **Sign up** in the header nav.
4. Verify that sign-up succeeds and the `<UserButton />` profile icon now appears on the right side of the header.

### Helpful resources

- Organizations: [clerk.com/docs/guides/organizations/overview](https://clerk.com/docs/guides/organizations/overview)
- Components: [clerk.com/docs/reference/components/overview](https://clerk.com/docs/reference/components/overview)
- Dashboard: [dashboard.clerk.com](https://dashboard.clerk.com/)

## Architecture

- **Next.js renders the UI.** `app/layout.tsx` is the root layout; it places `<ClerkProvider>` inside `<body>` and renders the auth header (Sign in / Sign up / UserButton). `app/page.tsx` is an async server component that calls `auth()` from `@clerk/nextjs/server` and returns either a landing section for signed-out visitors or the `<Chat />` client component for signed-in ones, so unauthenticated users do not receive the chat JavaScript at all. The chat itself lives in `app/chat-client.tsx` (a `'use client'` component) and reads the display name from Clerk's `useUser()` hook for self-bubble styling only (the authoritative username is the one the server attaches to the socket).
- **`server.js`** is a custom Node entrypoint. It boots Next via `next({ dev }).prepare()`, creates an `http.Server` that delegates all HTTP requests to Next's request handler, and attaches Socket.IO to the same server so WebSocket upgrades and page loads share one port. Before any chat handlers run it installs an `io.use()` middleware from `server/auth.js` that authenticates each handshake against Clerk, because WebSocket upgrades bypass Next.js's middleware pipeline and therefore `clerkMiddleware()` does not run on them.
- **`server/auth.js`** converts the incoming upgrade request's headers into a Fetch-style `Request` and calls `clerkClient().authenticateRequest()`. If the request is signed in, the resolved `userId` and display name are attached to `socket.data`; if not, the socket is rejected with an `unauthorized` error. `server/chat.js` then trusts only `socket.data.username` for outbound messages, so `chat:join` payloads from the client cannot spoof identities.
- **`proxy.ts`** holds `clerkMiddleware()` (the filename `proxy.ts` is required by the Clerk-Next.js steering). **`middleware.ts`** re-exports the default from `./proxy` so Next.js auto-registers the middleware, and declares the `matcher` config as a literal object locally so Next's build-time static middleware-config extraction sees it directly.
- **`server/chat.js`** owns the Socket.IO event handlers and in-memory room state.

### File layout

```
webchat/
  package.json            # next, react, socket.io, @clerk/nextjs. engines.node >=18.18.
  render.yaml             # Render Blueprint (service + envVars).
  next.config.mjs         # Next.js config.
  tsconfig.json
  proxy.ts                # clerkMiddleware() (per Clerk-Next.js steering).
  middleware.ts           # re-exports default from ./proxy and declares the matcher config locally so Next.js picks them both up.
  server.js               # custom Node server: boots Next + attaches Socket.IO, installs Clerk socket-auth middleware.
  server/
    chat.js               # room state + Socket.IO event handlers (attachChat(io)).
    auth.js               # Clerk-based io.use() middleware: authenticates each WS handshake and attaches socket.data.username.
  app/
    layout.tsx            # ClerkProvider inside <body>; header with Show/SignIn/SignUp/UserButton.
    page.tsx              # server component: gates chat behind <Show when="signed-in">.
    chat-client.tsx       # 'use client' chat UI; username from useUser().
    globals.css
```

### Room state

State lives in process memory only. `rooms` is a `Map<roomName, { users: Map<socketId, username>, history: message[] }>`. Each room keeps the most recent `MESSAGE_HISTORY_LIMIT` messages. When the last user leaves a room, the room entry is deleted.

### Socket.IO event contract

Client -> server:

- `chat:join` `{ room }` -- join a room. The username is derived server-side from the authenticated Clerk session (any `username` field sent by the client is ignored). Server trims/caps the room name, joins the socket room, replies with `chat:history`, then broadcasts `chat:system` and `chat:users` to the room.
- `chat:message` `{ text }` -- send a message to the current room. Server stamps it with `user` and `ts`, appends to bounded history, and broadcasts `chat:message` to everyone in the room.
- `chat:typing` `{ isTyping }` -- relayed to everyone else in the room as `chat:typing` `{ user, isTyping }`.

Server -> client:

- `chat:history` `message[]` -- recent messages for the joining socket only.
- `chat:message` `{ user, text, ts }` -- new message in the room.
- `chat:system` `{ text, ts }` -- join/leave notices.
- `chat:users` `string[]` -- current list of usernames in the room.
- `chat:typing` `{ user, isTyping }` -- someone else is (or stopped) typing.

### HTTP endpoints

- `GET /` and all other non-Socket.IO paths are handled by Next.js.
- `GET /healthz` returns `200 { status: "ok", uptime }`. Render pings this.
- `GET /socket.io/*` is owned by Socket.IO for the WebSocket handshake and long-poll fallback.

## Configuration

All configuration is environment variables. Render sets `PORT` for you.

| Variable                              | Required | Default | Description                                                              |
| ------------------------------------- | -------- | ------- | ------------------------------------------------------------------------ |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`   | yes      | --      | Clerk publishable key (`pk_...`). Safe to expose to the browser.         |
| `CLERK_SECRET_KEY`                    | yes      | --      | Clerk secret key (`sk_...`). Server-only; never ship to the client.      |
| `PUBLIC_ORIGIN`                       | no       | --      | Public origin allowlist. Accepts a single origin (e.g. `https://webchat.onrender.com`) or a comma-separated list (e.g. `https://webchat.onrender.com,https://chat.example.com`). When set, the list is used both as Socket.IO's CORS allowlist and as Clerk's `authorizedParties` on the WebSocket handshake, and WS upgrades from an `Origin` header not in the list are rejected. Leave unset for same-origin-only (Socket.IO default). |
| `PORT`                                | no       | `3000`  | HTTP port. Render provides this; do not hardcode it.                     |
| `MESSAGE_HISTORY_LIMIT`               | no       | `100`   | Max messages retained per room in memory, and replayed to new joiners.   |
| `NODE_VERSION`                        | no       | `20`    | Read by Render from `render.yaml` to pin the Node runtime used at build. |

Input caps enforced by the server (not configurable): username <= 32 chars, room name <= 48 chars, message <= 1000 chars.

## Limitations

- **Free-tier sleep.** Render free web services spin down after roughly 15 minutes of inactivity and take a few seconds to wake on the next request. The first message after a sleep may feel slow while the dyno boots.
- **In-memory state is per-process.** Rooms, user lists, and message history live in the Node process and are wiped on restart or redeploy. Because state is not shared between instances, this service is intended to run as a single instance. Scaling horizontally would require a Socket.IO adapter (e.g. Redis) and a shared store for history, which is out of scope here.
- **No persistence.** Nothing is written to disk or any database. Close the tab, refresh after a redeploy, or idle past sleep, and old messages are gone.
- **Clerk free tier.** Clerk has its own free-tier limits (active users, orgs, etc.); see [Clerk pricing](https://clerk.com/pricing) if you expect to exceed them.
- **Authoring-environment note.** This project was authored in a network-restricted sandbox where external package registries were not reachable, so `npm install` was deliberately not run locally during authoring; the first real dependency install happens on Render's build (or on your machine when you run `npm install` locally). Syntax and config validation were performed with the tools that were available (`node --check`, JSON / YAML parse checks, identifier greps for `.tsx` files).

## License

MIT.
