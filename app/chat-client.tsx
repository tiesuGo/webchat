'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useUser } from '@clerk/nextjs';

const TYPING_TIMEOUT_MS = 1500;

type ChatMessage = {
  user: string;
  text: string;
  ts: number;
};

type RenderedMessage = ChatMessage & { self: boolean };

type SystemEntry = {
  kind: 'system';
  text: string;
  id: number;
};

type MessageEntry = {
  kind: 'message';
  data: RenderedMessage;
  id: number;
};

type FeedEntry = MessageEntry | SystemEntry;

function formatTime(ts: number | undefined): string {
  const d = ts ? new Date(ts) : new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

export default function Chat() {
  const { user, isLoaded } = useUser();

  const username =
    user?.username ||
    user?.firstName ||
    user?.primaryEmailAddress?.emailAddress?.split('@')[0] ||
    'user';

  const [joined, setJoined] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [room, setRoom] = useState('');

  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [users, setUsers] = useState<string[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [messageText, setMessageText] = useState('');
  const [banner, setBanner] = useState<string>('');

  const socketRef = useRef<Socket | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const feedIdRef = useRef<number>(0);
  const usernameRef = useRef<string>('');

  const nextId = () => {
    feedIdRef.current += 1;
    return feedIdRef.current;
  };

  // Keep a ref to the current username so event handlers see fresh values
  // without needing to re-subscribe.
  useEffect(() => {
    usernameRef.current = username;
  }, [username]);

  // Auto-scroll to the bottom on new feed items.
  useEffect(() => {
    const el = messagesEndRef.current;
    if (el) el.scrollIntoView({ block: 'end' });
  }, [feed]);

  // Subscribe after joining.
  useEffect(() => {
    if (!joined) return;

    const socket: Socket = io({ path: '/socket.io' });
    socketRef.current = socket;

    socket.on('connect', () => {
      setBanner('');
    });

    socket.on('connect_error', (err: Error) => {
      setBanner(
        'Connection error: ' +
          (err && err.message ? err.message : 'unable to reach server')
      );
    });

    socket.on('disconnect', (reason: string) => {
      setBanner('Disconnected: ' + (reason || 'connection lost'));
    });

    socket.on('chat:history', (items: ChatMessage[]) => {
      const arr = Array.isArray(items) ? items : [];
      setFeed((prev) => [
        ...prev,
        ...arr.map<MessageEntry>((m) => ({
          kind: 'message',
          id: nextId(),
          data: {
            user: m && m.user,
            text: m && m.text,
            ts: m && m.ts,
            self: !!m && m.user === usernameRef.current,
          },
        })),
      ]);
    });

    socket.on('chat:message', (m: ChatMessage) => {
      if (!m) return;
      setFeed((prev) => [
        ...prev,
        {
          kind: 'message',
          id: nextId(),
          data: {
            user: m.user,
            text: m.text,
            ts: m.ts,
            self: m.user === usernameRef.current,
          },
        },
      ]);
    });

    socket.on('chat:system', (payload: { text?: string }) => {
      if (!payload) return;
      setFeed((prev) => [
        ...prev,
        { kind: 'system', id: nextId(), text: payload.text || '' },
      ]);
    });

    socket.on('chat:users', (list: string[]) => {
      setUsers(Array.isArray(list) ? list : []);
    });

    socket.on(
      'chat:typing',
      (payload: { user?: string; isTyping?: boolean }) => {
        if (!payload || !payload.user) return;
        setTypingUsers((prev) => {
          const has = prev.indexOf(payload.user as string) !== -1;
          if (payload.isTyping) {
            if (has) return prev;
            return [...prev, payload.user as string];
          }
          if (!has) return prev;
          return prev.filter((u) => u !== payload.user);
        });
      }
    );

    socket.emit('chat:join', { room });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
    // `username` is intentionally excluded from the dep array: the server
    // derives the authenticated username from the Clerk session on the
    // handshake, and the client only needs a stable value for self-bubble
    // styling, which it reads from usernameRef.current in handlers. Including
    // `username` here would tear down and rebuild the socket whenever Clerk's
    // useUser() returns a new user-object identity (token refresh, profile
    // edit), causing a disconnect / rejoin flicker mid-conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, room]);

  const sendTyping = (isTyping: boolean) => {
    const socket = socketRef.current;
    if (!socket) return;
    if (lastTypingSentRef.current === isTyping) return;
    lastTypingSentRef.current = isTyping;
    socket.emit('chat:typing', { isTyping: !!isTyping });
  };

  const scheduleTypingStop = () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      sendTyping(false);
    }, TYPING_TIMEOUT_MS);
  };

  const handleJoinSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rawRoom = roomInput.trim();
    setRoom((rawRoom || 'lobby').slice(0, 48));
    setJoined(true);
  };

  const handleMessageSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const socket = socketRef.current;
    if (!socket) return;
    const text = messageText;
    if (!text || !text.trim()) return;
    socket.emit('chat:message', { text });
    setMessageText('');
    sendTyping(false);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  };

  const handleMessageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setMessageText(value);
    if (value && value.length > 0) {
      sendTyping(true);
      scheduleTypingStop();
    } else {
      sendTyping(false);
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    }
  };

  const handleLeave = () => {
    const socket = socketRef.current;
    if (socket) {
      try {
        socket.disconnect();
      } catch {
        // ignore
      }
    }
    socketRef.current = null;
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    lastTypingSentRef.current = false;
    setJoined(false);
    setFeed([]);
    setUsers([]);
    setTypingUsers([]);
    setMessageText('');
    setBanner('');
  };

  const typingText = useMemo(() => {
    const others = typingUsers.filter((u) => u && u !== username);
    if (others.length === 0) return '';
    if (others.length === 1) return others[0] + ' is typing...';
    if (others.length === 2) {
      return others[0] + ' and ' + others[1] + ' are typing...';
    }
    return (
      others.slice(0, -1).join(', ') +
      ', and ' +
      others[others.length - 1] +
      ' are typing...'
    );
  }, [typingUsers, username]);

  if (!isLoaded) {
    return null;
  }

  if (!joined) {
    return (
      <>
        {banner ? <div className="connection-banner">{banner}</div> : null}
        <section className="login-view">
          <div className="login-card">
            <h1>webchat</h1>
            <p className="tagline">
              Signed in as <strong>{username}</strong>. Pick a room to join.
            </p>
            <form onSubmit={handleJoinSubmit} autoComplete="off">
              <label htmlFor="room">Room</label>
              <input
                id="room"
                name="room"
                type="text"
                maxLength={48}
                placeholder="lobby"
                autoComplete="off"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
              />

              <button type="submit">Join</button>
            </form>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      {banner ? <div className="connection-banner">{banner}</div> : null}
      <section className="chat-shell">
        <header className="chat-header">
          <div className="chat-meta">
            <span className="label">Room</span>
            <strong>{room}</strong>
            <span className="sep">&middot;</span>
            <span className="label">You</span>
            <strong>{username}</strong>
          </div>
          <button
            type="button"
            className="leave-btn"
            onClick={handleLeave}
          >
            Leave
          </button>
        </header>

        <aside className="users-panel">
          <h2>Online</h2>
          <ul>
            {users.map((u, i) => (
              <li key={u + ':' + i}>{u}</li>
            ))}
          </ul>
        </aside>

        <main className="messages" aria-live="polite">
          {feed.map((entry) =>
            entry.kind === 'system' ? (
              <div key={entry.id} className="msg system">
                {entry.text}
              </div>
            ) : (
              <div
                key={entry.id}
                className={'msg' + (entry.data.self ? ' self' : '')}
              >
                <span className="user">{entry.data.user}</span>
                <span className="text">{entry.data.text}</span>
                <span className="ts">{formatTime(entry.data.ts)}</span>
              </div>
            )
          )}
          <div ref={messagesEndRef} />
        </main>

        <div className="typing-indicator" aria-live="polite">
          {typingText}
        </div>

        <footer className="composer">
          <form onSubmit={handleMessageSubmit} autoComplete="off">
            <input
              id="message-input"
              name="message"
              type="text"
              maxLength={1000}
              autoComplete="off"
              placeholder="Write a message..."
              value={messageText}
              onChange={handleMessageChange}
            />
            <button type="submit">Send</button>
          </form>
        </footer>
      </section>
    </>
  );
}
