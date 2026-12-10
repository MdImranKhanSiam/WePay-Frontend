'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { io, type Socket } from 'socket.io-client';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

type Reply = { ok?: boolean; token?: string; user?: { email: string }; error?: string; [key: string]: unknown };
type LogEntry = { id: number; time: string; event: string; sent: unknown; reply: unknown };

// current Bangladesh time as "YYYY-MM-DD HH:mm"
function bdNow() {
  return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

// "1018.50" -> 101850 without float maths; null if it isn't a valid amount
function toPaisa(text: string) {
  const clean = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [taka, paisa = ''] = clean.split('.');
  return Number(taka) * 100 + Number(paisa.padEnd(2, '0'));
}

function randomTrxId() {
  return Math.random().toString(36).slice(2, 12).toUpperCase();
}

// hide secrets before showing anything in the log
function hideSecrets(value: unknown) {
  if (!value || typeof value !== 'object') return value;
  const copy: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  if ('token' in copy) copy.token = '•••';
  if ('password' in copy) copy.password = '•••';
  return copy;
}

export default function AndroidSimulatorPage() {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [log, setLog] = useState<LogEntry[]>([]);

  // login
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [loggedInAs, setLoggedInAs] = useState('');

  // transaction
  const [gateway, setGateway] = useState('bkash');
  const [trxId, setTrxId] = useState('');
  const [amount, setAmount] = useState('1018.50');
  const [senderNumber, setSenderNumber] = useState('01712345678');
  const [receiverNumber, setReceiverNumber] = useState('01811111111');
  const [reference, setReference] = useState('AJI100001');
  const [timestamp, setTimestamp] = useState('');

  // random/time values are set after the first render, so server and browser render the same HTML
  useEffect(() => {
    setTrxId(randomTrxId());
    setTimestamp(bdNow());
  }, []);

  useEffect(() => {
    const socket = io(`${API}/android`, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setNote('');
    });
    socket.on('connect_error', (err) => {
      setConnected(false);
      setNote(err.message);
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      setNote(reason);
      // closed on purpose by the server: another phone logged in, or too many wrong passwords
      if (reason === 'io server disconnect') {
        setToken('');
        setLoggedInAs('');
      }
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // send one event, wait up to 10s for the ack, and log both sides
  async function send(event: string, payload: Record<string, unknown>): Promise<Reply | null> {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setError('Socket is not connected');
      return null;
    }

    let reply: Reply;
    try {
      reply = await socket.timeout(10_000).emitWithAck(event, payload);
    } catch {
      reply = { error: 'No answer within 10 seconds' };
    }

    setLog((list) =>
      [{ id: Date.now(), time: new Date().toLocaleTimeString(), event, sent: hideSecrets(payload), reply: hideSecrets(reply) }, ...list].slice(0, 20),
    );
    return reply;
  }

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    if (!email || !password) return setError('Enter email and password');
    const reply = await send('login', { email, password });
    if (reply?.ok && reply.token) {
      setToken(reply.token);
      setLoggedInAs(reply.user?.email ?? email);
      setPassword('');
    }
  }

  async function logout() {
    setError('');
    const reply = await send('logout', { token });
    if (reply?.ok) {
      setToken('');
      setLoggedInAs('');
    }
  }

  async function sendTransaction(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const amountPaisa = toPaisa(amount);
    if (amountPaisa === null) return setError('Amount must look like 1018.50');

    // everything else goes as typed, so you can test the backend's own validation
    await send('transaction:ingest', {
      token,
      gateway: gateway.trim(),
      trxId: trxId.trim(),
      amountPaisa,
      senderNumber: senderNumber.trim(),
      receiverNumber: receiverNumber.trim() || null,
      reference: reference.trim() || null,
      timestamp: timestamp.trim(),
    });
  }

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Android simulator</h1>
        <Link href="/" className={buttonVariants({ variant: 'ghost' })}>All pages</Link>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Connection</CardTitle>
              <CardDescription>The /android namespace, same as the phone.</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-3 text-sm">
              <Badge variant={connected ? 'default' : 'destructive'}>{connected ? 'connected' : 'disconnected'}</Badge>
              {note && <span className="text-muted-foreground">{note}</span>}
              {!connected && (
                <Button size="sm" variant="outline" onClick={() => socketRef.current?.connect()}>
                  Reconnect
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Merchant login</CardTitle>
              <CardDescription>
                {loggedInAs ? `Logged in as ${loggedInAs}. The token is sent with every event.` : 'Only merchant accounts can log in here.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loggedInAs ? (
                <Button variant="outline" onClick={logout}>Log out</Button>
              ) : (
                <form onSubmit={login} className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">Password</Label>
                    <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
                  </div>
                  <Button type="submit">Log in</Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Send transaction</CardTitle>
            <CardDescription>Leave receiver or reference empty to send null.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={sendTransaction} className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="gateway">Gateway code</Label>
                <Input id="gateway" value={gateway} onChange={(e) => setGateway(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="trxId">Transaction ID</Label>
                <div className="flex gap-2">
                  <Input id="trxId" value={trxId} onChange={(e) => setTrxId(e.target.value)} />
                  <Button type="button" variant="outline" onClick={() => setTrxId(randomTrxId())}>New</Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="amount">Amount (Tk)</Label>
                <Input id="amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sender">Sender number</Label>
                <Input id="sender" value={senderNumber} onChange={(e) => setSenderNumber(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="receiver">Receiver number</Label>
                <Input id="receiver" value={receiverNumber} onChange={(e) => setReceiverNumber(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reference">Reference</Label>
                <Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="timestamp">SMS time (Bangladesh)</Label>
                <div className="flex gap-2">
                  <Input id="timestamp" value={timestamp} onChange={(e) => setTimestamp(e.target.value)} placeholder="2026-12-10 11:20" />
                  <Button type="button" variant="outline" onClick={() => setTimestamp(bdNow())}>Now</Button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit">Send transaction:ingest</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Event log</CardTitle>
          <CardDescription>Newest first. Tokens and passwords are hidden.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {log.length === 0 && <p className="text-sm text-muted-foreground">Nothing sent yet.</p>}
          {log.map((entry) => (
            <div key={entry.id} className="rounded-md border p-3 text-xs">
              <div className="mb-2 flex items-center gap-2">
                <Badge variant="secondary">{entry.event}</Badge>
                <span className="text-muted-foreground">{entry.time}</span>
              </div>
              <div className="grid gap-2 md:grid-cols-2">
                <pre className="overflow-x-auto rounded bg-muted p-2">{JSON.stringify(entry.sent, null, 2)}</pre>
                <pre className="overflow-x-auto rounded bg-muted p-2">{JSON.stringify(entry.reply, null, 2)}</pre>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}