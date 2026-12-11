'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { homeFor, useSession } from '@/components/session-provider';
import type { Role } from '@/lib/types';

// Shows children only to logged-in users with one of the given roles.
// Everyone else is sent to /login, or to their own home page.
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useSession();
  const router = useRouter();
  const allowed = !!user && roles.includes(user.role);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (!roles.includes(user.role)) {
      router.replace(homeFor(user.role));
    }
  }, [loading, user, roles, router]);

  if (!allowed) {
    return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  }
  return children;
}