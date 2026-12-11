import type { ReactNode } from 'react';
import { AppHeader } from '@/components/app-header';

const LINKS = [{ href: '/dashboard', label: 'Overview' }];

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader links={LINKS} />
      <main className="mx-auto w-full max-w-5xl flex-1 p-6">{children}</main>
    </>
  );
}