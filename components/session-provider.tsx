'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, API_URL } from '@/lib/api';
import type { Role, User } from '@/lib/types';

type Session = {
  user: User | null; // null = not logged in
  loading: boolean; // true until the first /auth/me answer arrives
  socket: Socket | null; // live connection, only while logged in
  connected: boolean;
  refresh: () => Promise<User | null>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

// where each role lands after logging in
export function homeFor(role: Role) {
  return role === 'MERCHANT' ? '/dashboard' : '/admin';
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);

  // asks the backend who the session cookie belongs to
  const refresh = useCallback(async () => {
    const result = await api.me();
    const current = result.ok ? result.data.user : null;
    setUser(current);
    setLoading(false);
    return current;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  // ask once when the app opens
  useEffect(() => {
    refresh();
  }, [refresh]);

  // one socket per logged-in user; none when logged out
  const userId = user?.id;
  const socket = useMemo(
    () => (userId ? io(API_URL, { withCredentials: true, transports: ['websocket'], autoConnect: false }) : null),
    [userId],
  );

  useEffect(() => {
    if (!socket) return;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      setConnected(false);
    };
  }, [socket]);

  return (
    <SessionContext value={{ user, loading, socket, connected, refresh, logout }}>
      {children}
    </SessionContext>
  );
}

// use inside any client component: const { user, logout } = useSession();
export function useSession() {
  const session = useContext(SessionContext);
  if (!session) {
    throw new Error('useSession must be used inside <SessionProvider>');
  }
  return session;
}