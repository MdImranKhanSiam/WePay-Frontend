'use client';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RequireRole } from '@/components/require-role';
import { useSession } from '@/components/session-provider';

export default function DashboardPage() {
  return (
    <RequireRole roles={['MERCHANT']}>
      <MerchantOverview />
    </RequireRole>
  );
}

function MerchantOverview() {
  const { user, connected } = useSession();
  if (!user) return null;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Welcome, {user.fullName}</h1>

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>{user.email}</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Role</span>
          <Badge variant="secondary">{user.role}</Badge>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Live updates</CardTitle>
          <CardDescription>Payments and device status will appear here in real time.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-sm">
          <Badge variant={connected ? 'default' : 'destructive'}>{connected ? 'Connected' : 'Not connected'}</Badge>
        </CardContent>
      </Card>
    </div>
  );
}