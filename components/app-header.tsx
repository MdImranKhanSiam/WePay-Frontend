'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useSession } from '@/components/session-provider';

type NavLink = { href: string; label: string };

export function AppHeader({ links }: { links: NavLink[] }) {
  const { user, connected, logout } = useSession();
  const pathname = usePathname();

  // nothing to show until we know who's logged in
  if (!user) return null;

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b px-6 py-3">
      <nav className="flex items-center gap-1">
        <Link href="/" className="mr-4 font-semibold">WePay</Link>
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={buttonVariants({ variant: pathname === link.href ? 'secondary' : 'ghost', size: 'sm' })}
          >
            {link.label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-3 text-sm">
        <Badge variant={connected ? 'default' : 'secondary'}>{connected ? 'Live' : 'Offline'}</Badge>
        <span className="text-muted-foreground">{user?.email}</span>
        <Button size="sm" variant="outline" onClick={logout}>Log out</Button>
      </div>
    </header>
  );
}