"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

// Connection state shown in the header.
type Status = "disconnected" | "connecting" | "connected";

// What a log entry is about. It sets the entry's colour and is used by the type filter.
type Kind = "sent" | "received" | "system" | "error";

// "auto" lets Socket.IO start with HTTP long-polling and upgrade to WebSocket.
// Picking one forces that transport, which helps when debugging proxies.
type Transport = "auto" | "websocket" | "polling";

interface LogEntry {
  id: number; // unique key for React's list rendering
  kind: Kind;
  event: string;
  data: string; // already formatted as text, so rendering stays cheap
  time: string; // short local time, shown in the list
  timestamp: string; // full ISO date, kept for the export
}

// One previously sent event, so it can be loaded back with one click.
interface HistoryItem {
  event: string;
  payload: string;
}

// Everything saved in the browser between visits.
// Auth is left out on purpose: it usually holds tokens, and tokens
// should not sit in localStorage where any script on the site can read them.
interface Settings {
  url: string;
  path: string;
  transport: Transport;
  query: string;
  eventName: string;
  payload: string;
  spread: boolean;
  useAck: boolean;
  ackTimeout: number;
  history: HistoryItem[];
}

// Result of checking the payload box, used for the hint under it and by send().
type PayloadInfo =
  | { kind: "empty" }
  | { kind: "json"; value: unknown }
  | { kind: "text" };

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

// The ":v1" suffix lets a future version change the saved shape without
// tripping over old data: bump it and old saves are simply ignored.
const STORAGE_KEY = "socket-test-client:v1";
const MAX_LOGS = 500; // older entries are dropped so the page stays fast
const MAX_HISTORY = 15;
const KINDS: Kind[] = ["sent", "received", "system", "error"];
const TRANSPORTS: Transport[] = ["auto", "websocket", "polling"];

const DEFAULTS: Settings = {
  url: "http://localhost:4000",
  path: "/socket.io",
  transport: "auto",
  query: "",
  eventName: "message",
  payload: '{\n  "text": "Hello"\n}',
  spread: false,
  useAck: false,
  ackTimeout: 5000,
  history: [],
};

// Tailwind classes per entry type: a coloured left border plus text colour.
const KIND_STYLES: Record<Kind, string> = {
  sent: "border-l-blue-500 text-blue-600 dark:text-blue-400",
  received: "border-l-emerald-500 text-emerald-600 dark:text-emerald-400",
  system: "border-l-muted-foreground/40 text-muted-foreground",
  error: "border-l-destructive text-destructive",
};

// The small dot next to the status. It pulses while connecting, unless the
// user has asked the OS for reduced motion.
const STATUS_DOT: Record<Status, string> = {
  disconnected: "bg-muted-foreground/50",
  connecting: "bg-amber-500 animate-pulse motion-reduce:animate-none",
  connected: "bg-emerald-500",
};

/* ------------------------------------------------------------------ */
/* Helpers (outside the component, so they are not recreated on       */
/* every render and React's hook rules don't apply to them)            */
/* ------------------------------------------------------------------ */

// Turns any event argument into readable text for the log.
function format(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  const text = JSON.stringify(
    value,
    // The "replacer" runs on every value inside the object and lets us
    // swap things JSON can't show well for a readable label.
    (_key, v) => {
      // The server asked for an acknowledgement: Socket.IO passes a callback.
      if (typeof v === "function") return "[ack requested]";
      // Binary data arrives as an ArrayBuffer (or a typed array view of one).
      if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
        return `[binary ${v.byteLength} bytes]`;
      }
      // JSON.stringify(new Error("x")) gives "{}", so keep the message instead.
      if (v instanceof Error) return v.message;
      return v;
    },
    2
  );
  // stringify can return undefined for odd inputs; fall back to String().
  return text ?? String(value);
}

// Parses the Auth / Query boxes. They must be a JSON object (or empty),
// because that is what Socket.IO expects for those options.
function parseObject(text: string, name: string): Record<string, unknown> {
  if (!text.trim()) return {};
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

// Checks what the payload box holds, so the UI can say how it will be sent.
function inspectPayload(text: string): PayloadInfo {
  if (!text.trim()) return { kind: "empty" };
  try {
    return { kind: "json", value: JSON.parse(text) as unknown };
  } catch {
    return { kind: "text" };
  }
}

// Reads saved settings. Everything is wrapped in try/catch because
// localStorage can throw (private mode, blocked storage) and the saved
// JSON could be broken. Any problem just means "use the defaults".
function loadSettings(): Settings {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "{}"
    ) as Partial<Settings> | null;
    // Spreading DEFAULTS first means any setting missing from the save
    // (for example one added in a later version) still gets a value.
    const merged: Settings = { ...DEFAULTS, ...saved };
    if (!TRANSPORTS.includes(merged.transport)) merged.transport = DEFAULTS.transport;
    if (!Array.isArray(merged.history)) merged.history = [];
    return merged;
  } catch {
    return DEFAULTS;
  }
}

// Fully shuts down a socket and clears the ref.
// It takes the ref object (not the socket) so the unmount cleanup can call it
// without reading ref.current inside the effect, which React's lint rule flags.
function closeSocket(ref: { current: Socket | null }) {
  const socket = ref.current;
  if (!socket) return;
  // Listeners are removed BEFORE disconnecting so our own "disconnect"
  // handler doesn't fire and log a second, confusing entry.
  socket.removeAllListeners();
  socket.offAny();
  socket.io.removeAllListeners();
  socket.disconnect();
  ref.current = null;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function SocketTestPage() {
  // The live socket. A ref (not state) because changing it should not
  // re-render the page, and event handlers always need the latest one.
  const socketRef = useRef<Socket | null>(null);
  // Counter for log ids. A ref so it survives renders without causing them.
  const nextId = useRef(0);
  // Timer that resets the "Copied" label on a log entry.
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // All saved settings live in one object, which makes saving them one line.
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  // True once saved settings have been read. Until then nothing is saved,
  // otherwise the defaults would overwrite the user's saved values.
  const [loaded, setLoaded] = useState(false);
  // Kept separate from settings so it is never written to storage.
  const [auth, setAuth] = useState("");

  const [status, setStatus] = useState<Status>("disconnected");
  const [socketId, setSocketId] = useState("");
  const [activeTransport, setActiveTransport] = useState("");

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState("");
  const [kindFilter, setKindFilter] = useState<Kind | "all">("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Changes one setting. The generic <K> ties the value's type to the key,
  // so update("spread", "yes") is a type error but update("spread", true) is fine.
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((prev) => ({ ...prev, [key]: value }));

  // Load saved settings once, after the first render. This can't happen in
  // useState(...) directly: Next.js renders this page on the server first,
  // where localStorage doesn't exist, and the HTML must match on the client.
  useEffect(() => {
    setSettings(loadSettings());
    setLoaded(true);
  }, []);

  // Save settings whenever they change (but only after loading finished).
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage full or blocked: the tool still works, it just won't remember.
    }
  }, [settings, loaded]);

  // Close the connection when leaving the page. The effect returns a
  // cleanup function, and React runs it when the component unmounts.
  useEffect(() => () => closeSocket(socketRef), []);

  // Adds one entry to the top of the log. It uses the functional form of
  // setLogs (prev => ...) so it is always correct, even when called from
  // socket handlers that were created during an older render.
  const addLog = (kind: Kind, event: string, data?: unknown) => {
    const now = new Date();
    const entry: LogEntry = {
      id: nextId.current++,
      kind,
      event,
      data: format(data),
      time: now.toLocaleTimeString(),
      timestamp: now.toISOString(),
    };
    setLogs((prev) => [entry, ...prev].slice(0, MAX_LOGS));
  };

  /* ---------------- Connection ---------------- */

  const connect = () => {
    closeSocket(socketRef); // never leave an old socket running
    const { url, path, transport, query } = settings;

    let socket: Socket;
    try {
      socket = io(url.trim(), {
        path: path.trim() || "/socket.io",
        auth: parseObject(auth, "Auth"),
        query: parseObject(query, "Query"),
        // Only pass `transports` when the user forced one; otherwise let
        // Socket.IO pick. `false && {...}` spreads to nothing.
        ...(transport !== "auto" && { transports: [transport] }),
        // A fresh connection every time, so old settings are never reused.
        forceNew: true,
      });
    } catch (e) {
      // parseObject throws on bad JSON in Auth or Query.
      addLog("error", "Invalid connection settings", (e as Error).message);
      return;
    }

    socketRef.current = socket;
    setStatus("connecting");
    addLog("system", "connecting", url);

    socket.on("connect", () => {
      setStatus("connected");
      setSocketId(socket.id ?? "");
      // Show which transport is in use, and update it if polling upgrades
      // to WebSocket a moment later.
      const engine = socket.io.engine;
      setActiveTransport(engine.transport.name);
      engine.once("upgrade", (t) => setActiveTransport(t.name));
      addLog("system", "connect", socket.id);
    });

    socket.on("disconnect", (reason) => {
      // socket.active is true when the client will retry by itself
      // (for example the server restarted), false when it won't
      // (for example the server called socket.disconnect()).
      setStatus(socket.active ? "connecting" : "disconnected");
      setSocketId("");
      setActiveTransport("");
      addLog("system", "disconnect", reason);
    });

    socket.on("connect_error", (error) => {
      setStatus(socket.active ? "connecting" : "disconnected");
      // When server middleware rejects a connection with next(err), anything
      // the server put on err.data arrives here. Showing it makes auth
      // problems much easier to understand.
      const details = (error as Error & { data?: unknown }).data;
      addLog(
        "error",
        "connect_error",
        details === undefined ? error.message : { message: error.message, data: details }
      );
    });

    // These events come from the Manager (socket.io), which owns the
    // underlying connection and handles reconnecting.
    socket.io.on("reconnect_attempt", (attempt) =>
      addLog("system", "reconnect_attempt", `Attempt ${attempt}`)
    );
    socket.io.on("reconnect", (attempt) =>
      addLog("system", "reconnect", `Reconnected after ${attempt} attempt(s)`)
    );
    // Only happens if a reconnection limit is set (the default is unlimited).
    socket.io.on("reconnect_failed", () => {
      setStatus("disconnected");
      addLog("error", "reconnect_failed", "Gave up trying to reconnect");
    });

    // Catches every event the server sends, whatever its name.
    socket.onAny((event: string, ...args: unknown[]) =>
      addLog("received", event, args.length > 1 ? args : args[0])
    );
  };

  const disconnect = () => {
    const wasConnecting = status === "connecting";
    closeSocket(socketRef);
    setStatus("disconnected");
    setSocketId("");
    setActiveTransport("");
    addLog("system", "disconnect", wasConnecting ? "Cancelled by you" : "Closed by you");
  };

  /* ---------------- Sending ---------------- */

  // Re-checked only when the payload text changes, not on every render.
  const payloadInfo = useMemo(() => inspectPayload(settings.payload), [settings.payload]);

  // Puts the event at the top of the Recent list, removing any identical
  // older copy so the list has no duplicates.
  const remember = (event: string, payload: string) =>
    setSettings((prev) => ({
      ...prev,
      history: [
        { event, payload },
        ...prev.history.filter((h) => h.event !== event || h.payload !== payload),
      ].slice(0, MAX_HISTORY),
    }));

  const send = () => {
    const socket = socketRef.current;
    const event = settings.eventName.trim();
    if (!socket?.connected || !event) return;

    const { payload, spread, useAck } = settings;
    // Valid JSON is sent parsed; anything else is sent as a plain string.
    const data = payloadInfo.kind === "json" ? payloadInfo.value : payload;
    // Empty box: no arguments. Array + "spread" on: each item becomes its
    // own argument, so the server handler receives (a, b, c) instead of ([a, b, c]).
    const args: unknown[] =
      payloadInfo.kind === "empty" ? [] : spread && Array.isArray(data) ? data : [data];
    // An empty or tiny number in the box would make every ack fail at once.
    const ackTimeout = Math.max(100, settings.ackTimeout || DEFAULTS.ackTimeout);

    try {
      if (useAck) {
        const started = performance.now();
        // .timeout() makes Socket.IO call the callback with an error if the
        // server doesn't answer in time (or the connection drops first).
        socket.timeout(ackTimeout).emit(event, ...args, (err: Error | null, ...res: unknown[]) => {
          const ms = Math.round(performance.now() - started);
          if (err) addLog("error", `${event}: no acknowledgement`, err.message);
          else addLog("received", `${event} ack (${ms} ms)`, res.length > 1 ? res : res[0]);
        });
      } else {
        socket.emit(event, ...args);
      }
      addLog("sent", event, payloadInfo.kind === "empty" ? undefined : data);
      remember(event, payload);
    } catch (e) {
      // emit() throws for reserved names such as "connect" or "disconnect".
      addLog("error", "Could not send", (e as Error).message);
    }
  };

  // Re-indents the payload when it is valid JSON.
  const formatPayload = () => {
    if (payloadInfo.kind === "json") {
      update("payload", JSON.stringify(payloadInfo.value, null, 2));
    }
  };

  /* ---------------- Log tools ---------------- */

  const exportLogs = () => {
    // Exported oldest first, so the file reads in the order things happened.
    const blob = new Blob([JSON.stringify([...logs].reverse(), null, 2)], {
      type: "application/json",
    });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `socket-log-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    link.click();
    // Freeing the URL right after click() can cancel the download in some
    // browsers, so wait until the current task has finished.
    setTimeout(() => URL.revokeObjectURL(href), 0);
  };

  const copyEntry = async (log: LogEntry) => {
    try {
      await navigator.clipboard.writeText(log.data || log.event);
      setCopiedId(log.id);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopiedId(null), 1500);
    } catch {
      addLog("error", "Copy failed", "The clipboard only works on https or localhost");
    }
  };

  /* ---------------- Values derived for rendering ---------------- */

  const idle = status === "disconnected";

  // Number of entries of each type, shown on the filter buttons.
  const counts = useMemo(() => {
    const result: Record<Kind, number> = { sent: 0, received: 0, system: 0, error: 0 };
    for (const log of logs) result[log.kind]++;
    return result;
  }, [logs]);

  const needle = filter.trim().toLowerCase();
  const visibleLogs = logs.filter(
    (log) =>
      (kindFilter === "all" || log.kind === kindFilter) &&
      (!needle || `${log.event} ${log.data}`.toLowerCase().includes(needle))
  );

  // The line under the payload box that says how it will be sent.
  const payloadHint =
    payloadInfo.kind === "empty"
      ? "Empty: the event is sent with no arguments."
      : payloadInfo.kind === "text"
        ? "Not valid JSON: it will be sent as a plain string."
        : settings.spread && Array.isArray(payloadInfo.value)
          ? `Valid JSON: sent as ${payloadInfo.value.length} separate arguments.`
          : "Valid JSON: sent as a parsed value.";

  return (
    <main className="flex min-h-screen flex-col bg-background text-foreground lg:h-screen">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h1 className="text-lg font-semibold">Socket.IO test client</h1>
        {/* aria-live makes screen readers announce status changes */}
        <div className="flex items-center gap-2 text-sm" aria-live="polite">
          <span className={`size-2.5 rounded-full ${STATUS_DOT[status]}`} aria-hidden />
          <span className="capitalize">{status}</span>
          {socketId && <Badge variant="secondary">{socketId}</Badge>}
          {activeTransport && <Badge variant="outline">{activeTransport}</Badge>}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[380px_1fr]">
        <aside className="space-y-6 overflow-y-auto border-b p-4 lg:border-b-0 lg:border-r">
          {/* A real <form>, so pressing Enter in the URL or Path box connects */}
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault(); // stop the browser from reloading the page
              if (idle) connect();
              else disconnect();
            }}
          >
            <h2 className="font-medium">Connection</h2>
            {/* A disabled fieldset locks every field inside it at once */}
            <fieldset disabled={!idle} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="url">Server URL (include namespace)</Label>
                <Input
                  id="url"
                  placeholder="http://localhost:4000/admin"
                  value={settings.url}
                  onChange={(e) => update("url", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="path">Path</Label>
                <Input
                  id="path"
                  value={settings.path}
                  onChange={(e) => update("path", e.target.value)}
                />
              </div>
              <div className="flex gap-2" role="group" aria-label="Transport">
                {TRANSPORTS.map((t) => (
                  <Button
                    key={t}
                    type="button" // inside a form, buttons submit unless told otherwise
                    size="sm"
                    variant={settings.transport === t ? "default" : "outline"}
                    aria-pressed={settings.transport === t}
                    className="flex-1 capitalize"
                    onClick={() => update("transport", t)}
                  >
                    {t}
                  </Button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth">Auth (JSON, not saved)</Label>
                <Textarea
                  id="auth"
                  rows={2}
                  className="font-mono text-xs"
                  placeholder='{ "token": "abc123" }'
                  value={auth}
                  onChange={(e) => setAuth(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="query">Query (JSON)</Label>
                <Textarea
                  id="query"
                  rows={2}
                  className="font-mono text-xs"
                  placeholder='{ "room": "lobby" }'
                  value={settings.query}
                  onChange={(e) => update("query", e.target.value)}
                />
              </div>
            </fieldset>
            <Button type="submit" className="w-full" variant={idle ? "default" : "destructive"}>
              {idle ? "Connect" : status === "connecting" ? "Cancel" : "Disconnect"}
            </Button>
          </form>

          <section
            className="space-y-3 border-t pt-4"
            // Ctrl+Enter (Cmd+Enter on Mac) anywhere in this section sends.
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault(); // don't also add a new line to the textarea
                send();
              }
            }}
          >
            <h2 className="font-medium">Send event</h2>
            <div className="space-y-1.5">
              <Label htmlFor="event">Event name</Label>
              <Input
                id="event"
                value={settings.eventName}
                onChange={(e) => update("eventName", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="payload">Payload (JSON or text)</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={formatPayload}
                  disabled={payloadInfo.kind !== "json"}
                >
                  Format JSON
                </Button>
              </div>
              <Textarea
                id="payload"
                rows={6}
                className="font-mono text-xs"
                spellCheck={false}
                aria-describedby="payload-hint"
                value={settings.payload}
                onChange={(e) => update("payload", e.target.value)}
              />
              <p id="payload-hint" className="text-xs text-muted-foreground">
                {payloadHint}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="spread"
                checked={settings.spread}
                onCheckedChange={(v) => update("spread", v)}
              />
              <Label htmlFor="spread">Send array items as separate arguments</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="ack"
                checked={settings.useAck}
                onCheckedChange={(v) => update("useAck", v)}
              />
              <Label htmlFor="ack">Wait for acknowledgement</Label>
              {settings.useAck && (
                <Input
                  type="number"
                  min={100}
                  step={100}
                  aria-label="Timeout in milliseconds"
                  className="ml-auto w-24"
                  value={settings.ackTimeout}
                  onChange={(e) => update("ackTimeout", Number(e.target.value))}
                />
              )}
            </div>
            <Button
              className="w-full"
              onClick={send}
              disabled={status !== "connected" || !settings.eventName.trim()}
            >
              Send (Ctrl/⌘ + Enter)
            </Button>
          </section>

          {settings.history.length > 0 && (
            <section className="space-y-2 border-t pt-4">
              <div className="flex items-center justify-between">
                <h2 className="font-medium">Recent</h2>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => update("history", [])}
                >
                  Clear
                </Button>
              </div>
              <ul className="space-y-1">
                {settings.history.map((item, i) => (
                  <li key={`${i}-${item.event}`}>
                    <button
                      type="button"
                      title="Load into the form"
                      className="w-full rounded-md border px-2 py-1.5 text-left text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          eventName: item.event,
                          payload: item.payload,
                        }))
                      }
                    >
                      <span className="font-medium">{item.event}</span>
                      <span className="block truncate font-mono text-muted-foreground">
                        {item.payload.replace(/\s+/g, " ").trim() || "(no payload)"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        <section className="flex min-h-[28rem] flex-col lg:min-h-0">
          <div className="space-y-2 border-b p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Filter log"
                placeholder="Filter by event or data"
                className="min-w-40 flex-1"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Button variant="outline" onClick={exportLogs} disabled={!logs.length}>
                Export
              </Button>
              <Button variant="outline" onClick={() => setLogs([])} disabled={!logs.length}>
                Clear
              </Button>
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Show entry types">
              {(["all", ...KINDS] as const).map((k) => (
                <Button
                  key={k}
                  size="sm"
                  variant={kindFilter === k ? "secondary" : "ghost"}
                  aria-pressed={kindFilter === k}
                  className="h-7 gap-1.5 px-2 text-xs capitalize"
                  onClick={() => setKindFilter(k)}
                >
                  {k}
                  <span className="tabular-nums text-muted-foreground">
                    {k === "all" ? logs.length : counts[k]}
                  </span>
                </Button>
              ))}
            </div>
          </div>

          <ul className="flex-1 space-y-2 overflow-y-auto p-3">
            {!visibleLogs.length && (
              <li className="py-12 text-center text-sm text-muted-foreground">
                {logs.length
                  ? "No entries match this filter."
                  : "Connect to a server to see events here."}
              </li>
            )}
            {visibleLogs.map((log) => (
              <li
                key={log.id}
                className={`rounded-md border border-l-4 p-3 ${KIND_STYLES[log.kind]}`}
              >
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="break-all font-medium">{log.event}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-xs text-muted-foreground">
                      {log.kind} at {log.time}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      aria-label={`Copy ${log.event} entry`}
                      onClick={() => copyEntry(log)}
                    >
                      {copiedId === log.id ? "Copied" : "Copy"}
                    </Button>
                  </div>
                </div>
                {log.data && (
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-foreground">
                    {log.data}
                  </pre>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}