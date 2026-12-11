import type { ReactNode } from 'react';
import { AppHeader } from '@/components/app-header';

const LINKS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/gateways', label: 'Gateways' },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader links={LINKS} />
      <main className="mx-auto w-full max-w-5xl flex-1 p-6">{children}</main>
    </>
  );
}