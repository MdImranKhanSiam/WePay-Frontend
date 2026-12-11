'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RequireRole } from '@/components/require-role';
import { useSession } from '@/components/session-provider';
import { api } from '@/lib/api';
import type { Gateway } from '@/lib/types';

export default function AdminPage() {
  return (
    <RequireRole roles={['OWNER', 'ADMIN']}>
      <AdminOverview />
    </RequireRole>
  );
}

function AdminOverview() {
  const { user } = useSession();
  const [gateways, setGateways] = useState<Gateway[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.listGateways().then((result) => {
      if (result.ok) setGateways(result.data.gateways);
      else setError(result.message);
    });
  }, []);

  if (!user) return null;
  const active = gateways?.filter((g) => g.status === 'ACTIVE').length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold">Admin overview</h1>
        <Badge variant="secondary">{user.role}</Badge>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Payment gateways</CardTitle>
          <CardDescription>Providers merchants can accept payments through.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-6 text-sm">
          <div>
            <p className="text-muted-foreground">Total</p>
            <p className="text-2xl font-semibold">{gateways ? gateways.length : '…'}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Active</p>
            <p className="text-2xl font-semibold">{gateways ? active : '…'}</p>
          </div>
          <Link href="/admin/gateways" className={buttonVariants({ variant: 'outline' })}>Manage gateways</Link>
        </CardContent>
      </Card>
    </div>
  );
}