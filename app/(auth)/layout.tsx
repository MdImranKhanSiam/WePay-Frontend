'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { homeFor, useSession } from '@/components/session-provider';

// login and register are only for people who aren't logged in
export default function AuthLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace(homeFor(user.role));
    }
  }, [loading, user, router]);

  return <main className="mx-auto flex w-full max-w-sm flex-1 items-center p-6">{children}</main>;
}