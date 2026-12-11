'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { RequireRole } from '@/components/require-role';
import { api } from '@/lib/api';
import type { Gateway } from '@/lib/types';

export default function GatewaysPage() {
  return (
    <RequireRole roles={['OWNER', 'ADMIN']}>
      <GatewaysManager />
    </RequireRole>
  );
}

function GatewaysManager() {
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  // add form
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [currency, setCurrency] = useState('BDT');
  const [logoUrl, setLogoUrl] = useState('');
  const [adding, setAdding] = useState(false);

  // inline edit, one row at a time
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editLogo, setEditLogo] = useState('');

  useEffect(() => {
    api.listGateways().then((result) => {
      if (result.ok) setGateways(result.data.gateways);
      else setError(result.message);
      setLoading(false);
    });
  }, []);

  function replaceGateway(updated: Gateway) {
    setGateways((list) => list.map((g) => (g.id === updated.id ? updated : g)));
  }

  async function addGateway(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const cleanCode = code.trim().toLowerCase();
    if (!name.trim() || !/^[a-z0-9_]{2,40}$/.test(cleanCode)) {
      setError('Enter a name and a code of 2-40 lowercase letters, numbers or _');
      return;
    }

    setAdding(true);
    const result = await api.createGateway({
      name: name.trim(),
      code: cleanCode,
      currency: currency.trim().toUpperCase(),
      logoUrl: logoUrl.trim() || null,
    });
    setAdding(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    const created = result.data.gateway;
    setGateways((list) => [...list, created]);
    setName('');
    setCode('');
    setCurrency('BDT');
    setLogoUrl('');
  }

  async function toggleStatus(gateway: Gateway) {
    setError('');
    setBusyId(gateway.id);
    const result = await api.updateGateway(gateway.id, {
      status: gateway.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
    });
    setBusyId(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    replaceGateway(result.data.gateway);
  }

  function startEdit(gateway: Gateway) {
    setEditId(gateway.id);
    setEditName(gateway.name);
    setEditLogo(gateway.logoUrl ?? '');
  }

  async function saveEdit(gateway: Gateway) {
    setError('');
    if (!editName.trim()) {
      setError('Name is required');
      return;
    }

    setBusyId(gateway.id);
    const result = await api.updateGateway(gateway.id, {
      name: editName.trim(),
      logoUrl: editLogo.trim() || null,
    });
    setBusyId(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    replaceGateway(result.data.gateway);
    setEditId(null);
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading gateways…</p>;
  }

  const sorted = [...gateways].sort((a, b) => a.id - b.id);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Payment gateways</h1>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Add gateway</CardTitle>
          <CardDescription>New gateways start disabled. Turn one on once the Android app supports it.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={addGateway} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="bKash" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code">Code (can&apos;t be changed later)</Label>
              <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="bkash" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">Currency</Label>
              <Input id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={3} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="logoUrl">Logo URL (optional)</Label>
              <Input id="logoUrl" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={adding}>{adding ? 'Adding…' : 'Add gateway'}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gateways</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    No gateways yet. Add bKash above to start.
                  </TableCell>
                </TableRow>
              )}

              {sorted.map((gateway) => {
                const editing = editId === gateway.id;
                const busy = busyId === gateway.id;
                return (
                  <TableRow key={gateway.id}>
                    <TableCell>
                      {editing ? (
                        <div className="space-y-2">
                          <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                          <Input value={editLogo} onChange={(e) => setEditLogo(e.target.value)} placeholder="Logo URL" />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          {gateway.logoUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={gateway.logoUrl} alt="" className="h-6 w-6 rounded object-contain" />
                          )}
                          <span className="font-medium">{gateway.name}</span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{gateway.code}</TableCell>
                    <TableCell>{gateway.currency}</TableCell>
                    <TableCell>
                      <Badge variant={gateway.status === 'ACTIVE' ? 'default' : 'secondary'}>{gateway.status}</Badge>
                    </TableCell>
                    <TableCell className="space-x-2 text-right">
                      {editing ? (
                        <>
                          <Button size="sm" onClick={() => saveEdit(gateway)} disabled={busy}>Save</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditId(null)}>Cancel</Button>
                        </>
                      ) : (
                        <>
                          <Button size="sm" variant="outline" onClick={() => startEdit(gateway)}>Edit</Button>
                          <Button size="sm" variant="secondary" onClick={() => toggleStatus(gateway)} disabled={busy}>
                            {gateway.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}