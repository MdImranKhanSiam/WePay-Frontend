import Link from 'next/link';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const routes = [
  { href: '/register', title: 'Register', description: 'Create a merchant account' },
  { href: '/login', title: 'Login', description: 'Log in and get the session cookie' },
  { href: '/dashboard', title: 'Dashboard', description: 'Who you are, live socket status, log out' },
  { href: '/admin/gateways', title: 'Payment gateways', description: 'Add, edit, enable and disable gateways (Owner/Admin)' },
  { href: '/android-simulator', title: 'Android simulator', description: 'Act as the phone: log in and send transactions' },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">WePay</h1>
      <p className="mt-1 text-sm text-muted-foreground">Test pages for the backend features built so far.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {routes.map((route) => (
          <Link key={route.href} href={route.href}>
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle>{route.title}</CardTitle>
                <CardDescription>{route.description}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </main>
  );
}