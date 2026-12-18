'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { enterPublicDemo, exitPublicDemo } from '@/app/actions/public-demo'
import { refreshState } from '@/services/bridge'
import { login, ROLE_HOME } from '@/services/auth-service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/shared/form-field'
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts'

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null
}

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [pendingDemoEmail, setPendingDemoEmail] = useState('')
  const emailVerified = params.get('verified') === '1'

  const authenticate = async (loginEmail: string, loginPassword: string) => {
    setPending(true)
    setPendingDemoEmail('')
    setError('')
    try {
      await exitPublicDemo()
      const user = await login(loginEmail, loginPassword)
      toast.success(`Welcome back, ${user.name.split(' ')[0]}!`)
      const next = safeNext(params.get('next'))
      router.replace(next ?? ROLE_HOME[user.role])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.')
      setPending(false)
      setPendingDemoEmail('')
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) {
      setError('Please enter your email and password.')
      return
    }
    await authenticate(email, password)
  }

  const startPublicDemo = async () => {
    setPending(true)
    setPendingDemoEmail('public-demo')
    setError('')
    try {
      await enterPublicDemo()
      await refreshState()
      router.replace(safeNext(params.get('next')) ?? ROLE_HOME.customer)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the public demo.')
      setPending(false)
      setPendingDemoEmail('')
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-3xl font-bold tracking-tight">Welcome back</h1>
        <p className="text-muted-foreground">Log in to rescue food and track your impact.</p>
      </div>
      {emailVerified && (
        <p role="status" className="rounded-xl bg-accent px-4 py-3 text-sm font-medium text-foreground">
          Email verified. You can now log in.
        </p>
      )}

      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormField label="Email">
          {(p) => (
            <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="h-11" />
          )}
        </FormField>
        <FormField label="Password">
          {(p) => (
            <div className="relative">
              <Input
                {...p}
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 pr-11"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
              >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          )}
        </FormField>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="h-11 rounded-full text-base">
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {pending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <section aria-labelledby="demo-accounts-title" className="flex flex-col gap-3 rounded-2xl border border-border bg-secondary/50 p-4">
        <div className="flex flex-col gap-1">
          <h2 id="demo-accounts-title" className="text-sm font-semibold">Demo accounts</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            All accounts use password <code className="rounded bg-background px-1.5 py-0.5 font-mono text-foreground">password123</code>. Click one to log in.
          </p>
        </div>
        <ul className="flex flex-col gap-2">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setEmail(account.email)
                  setPassword(account.password)
                  setPendingDemoEmail(account.email)
                  void authenticate(account.email, account.password).then(() => setPendingDemoEmail(''))
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2 text-left transition-colors hover:border-primary disabled:opacity-60"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold">{account.label}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">{account.email}</span>
                </span>
                {pending && pendingDemoEmail === account.email ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-secondary/50 p-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">Explore the public demo</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Browse sample customer data. Orders, payments, uploads and account changes are disabled.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={startPublicDemo} disabled={pending} className="h-11 rounded-full">
          {pending && pendingDemoEmail === 'public-demo' ? <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <ArrowRight data-icon="inline-start" aria-hidden="true" />}
          {pending && pendingDemoEmail === 'public-demo' ? 'Opening demo…' : 'Continue without an account'}
        </Button>
      </div>

      <p className="text-center text-sm text-muted-foreground">
        New to FoodCycle?{' '}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  )
}
