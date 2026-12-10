'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

type User = { id: number; email: string; fullName: string; role: 'OWNER' | 'ADMIN' | 'MERCHANT' };
type SocketStatus = 'connecting' | 'connected' | 'refused' | 'disconnected';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [socketNote, setSocketNote] = useState('');
  const socketRef = useRef<Socket | null>(null);

  // who is logged in? the browser sends the session cookie because of credentials: 'include'
  useEffect(() => {
    fetch(`${API}/auth/me`, { credentials: 'include' })
      .then(async (res) => (res.ok ? ((await res.json()).user as User) : null))
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // open the live socket only once we know the user is logged in
  useEffect(() => {
    if (!user) return;

    const socket = io(API, { withCredentials: true, transports: ['websocket'] });
    socketRef.current = socket;
    setSocketStatus('connecting');

    socket.on('connect', () => {
      setSocketStatus('connected');
      setSocketNote('');
    });
    socket.on('connect_error', (err) => {
      setSocketStatus('refused');
      setSocketNote(err.message);
    });
    socket.on('disconnect', (reason) => {
      setSocketStatus('disconnected');
      setSocketNote(reason);
    });

    // leaving the page closes the socket
    return () => {
      socket.disconnect();
    };
  }, [user]);

  async function logout() {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    // the backend's logout doesn't close sockets yet, so close ours here
    socketRef.current?.disconnect();
    router.push('/login');
  }

  if (loading) {
    return <main className="p-6 text-sm text-muted-foreground">Loading…</main>;
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-md p-6">
        <Card>
          <CardHeader>
            <CardTitle>You're not logged in</CardTitle>
            <CardDescription>Your session is missing or has expired.</CardDescription>
          </CardHeader>
            <CardContent>
            <Link href="/login" className={buttonVariants()}>Go to login</Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const statusVariant = socketStatus === 'connected' ? 'default' : socketStatus === 'connecting' ? 'secondary' : 'destructive';

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <Button variant="outline" onClick={logout}>Log out</Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{user.fullName}</CardTitle>
          <CardDescription>{user.email}</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Role</span>
          <Badge variant="secondary">{user.role}</Badge>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Live connection</CardTitle>
          <CardDescription>Socket.IO, logged in with the same session cookie.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-3 text-sm">
          <Badge variant={statusVariant}>{socketStatus}</Badge>
          {socketNote && <span className="text-muted-foreground">{socketNote}</span>}
        </CardContent>
      </Card>

        <div className="flex flex-wrap gap-2">
        {(user.role === 'OWNER' || user.role === 'ADMIN') && (
          <Link href="/admin/gateways" className={buttonVariants({ variant: 'secondary' })}>Payment gateways</Link>
        )}
        <Link href="/android-simulator" className={buttonVariants({ variant: 'secondary' })}>Android simulator</Link>
        <Link href="/" className={buttonVariants({ variant: 'ghost' })}>All pages</Link>
      </div>
    </main>
  );
}