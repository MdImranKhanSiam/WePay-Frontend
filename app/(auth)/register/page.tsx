'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSession } from '@/components/session-provider';
import { api } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');

    // same rules as the backend, so most mistakes are caught without a request
    if (!fullName.trim() || !email.includes('@') || password.length < 8) {
      setError('Enter your name, a valid email and a password of 8+ characters');
      return;
    }

    setLoading(true);
    const created = await api.register({ fullName: fullName.trim(), email: email.trim(), password });
    if (!created.ok) {
      setLoading(false);
      setError(created.message);
      return;
    }

    // log straight in, so a new merchant doesn't type the password twice
    const loggedIn = await api.login({ email: email.trim(), password });
        if (!loggedIn.ok) {
      router.push('/login');
      return;
    }
    await refresh();

    // Next.js keeps this page's state after you leave it, so reset the form
    // now, or it would come back after logout still filled in and showing "Creating…"
    setFullName('');
    setEmail('');
    setPassword('');
    setLoading(false);
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Create a merchant account</CardTitle>
        <CardDescription>Start accepting payments with WePay.</CardDescription>
      </CardHeader>

      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fullName">Full name</Label>
            <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>

        <CardFooter className="mt-4 flex flex-col gap-3">
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Creating…' : 'Create account'}
          </Button>
          <p className="text-sm text-muted-foreground">
            Already registered? <Link href="/login" className="underline">Log in</Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}