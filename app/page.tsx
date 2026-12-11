'use client';

import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { homeFor, useSession } from '@/components/session-provider';

export default function HomePage() {
  const { user, loading } = useSession();

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-3xl font-semibold">WePay</h1>
        <p className="mt-2 text-muted-foreground">
          Accept bKash, Nagad and Rocket payments, matched automatically from your phone&apos;s SMS.
        </p>
      </div>

      {!loading && (
        <div className="flex gap-2">
          {user ? (
            <Link href={homeFor(user.role)} className={buttonVariants()}>Go to your dashboard</Link>
          ) : (
            <>
              <Link href="/register" className={buttonVariants()}>Create account</Link>
              <Link href="/login" className={buttonVariants({ variant: 'outline' })}>Log in</Link>
            </>
          )}
        </div>
      )}
    </main>
  );
}