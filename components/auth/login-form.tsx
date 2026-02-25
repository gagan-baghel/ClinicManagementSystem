"use client"

import type React from "react"
import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AlertCircle, Eye, EyeOff } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import Link from "next/link"
import { BrandBadge } from "@/components/layout/brand-badge"
import { brandConfig } from "@/config/brand"

interface LoginFormProps {
  onLogin: (email: string, password: string) => Promise<void>
}

export function LoginForm({ onLogin }: LoginFormProps) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    if (!email.trim() || !password) {
      setError("Email and password are required.")
      return
    }
    setIsLoading(true)

    try {
      await onLogin(email, password)
    } catch (err: any) {
      setError(err.message || "Login failed. Please check your credentials.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute -left-28 top-20 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-10 h-72 w-72 rounded-full bg-sky-300/25 blur-3xl" />
      <div className="relative mx-auto grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="med-shell hidden p-8 lg:block">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <BrandBadge compact iconSize="sm" className="gap-0" />
            Unified Clinic Workspace
          </div>
          <h1 className="mt-5 text-4xl font-bold text-foreground">
            Clinical operations with reception, queue, consultation, and billing in one workflow.
          </h1>
          <p className="mt-4 max-w-xl text-sm text-muted-foreground">
            Built for day-to-day hospital and clinic teams with real-time status movement from front desk to doctor and
            discharge.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-primary/15 bg-primary/5 p-4 dark:border-blue-400/30 dark:bg-blue-500/10">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary dark:text-blue-200">Front Desk</p>
              <p className="mt-1 text-sm text-foreground">Patient intake, scheduling, queue handoff, billing collection.</p>
            </div>
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/85 p-4 dark:border-sky-400/35 dark:bg-sky-950/45">
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-200">Doctor Desk</p>
              <p className="mt-1 text-sm text-foreground">History view, diagnosis capture, prescriptions, completion flow.</p>
            </div>
          </div>
        </section>

        <Card className="med-shell border-white/65 dark:border-slate-700/70">
          <CardHeader className="text-center">
            <div className="mb-3 flex justify-center">
              <BrandBadge compact iconSize="lg" />
            </div>
            <CardTitle className="text-2xl font-bold">{brandConfig.portalTitle}</CardTitle>
            <CardDescription>Sign in to continue to your role dashboard</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  disabled={isLoading}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={isLoading}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? "Signing in..." : "Sign In"}
              </Button>
            </form>
            <div className="mt-6 border-t border-border/70 pt-6">
              <p className="text-xs text-center text-muted-foreground">
                No admin yet?{" "}
                <Link href="/makeadmin" className="underline underline-offset-4">
                  Create admin
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
