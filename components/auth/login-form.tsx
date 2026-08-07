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
  onLogin: (email: string, password: string, expectedRole?: "admin" | "doctor" | "receptionist") => Promise<void>
  mode?: "staff" | "admin"
  title?: string
  description?: string
  footerLink?: {
    href: string
    label: string
    prefix?: string
  }
}

type StaffRole = "doctor" | "receptionist"
const STAFF_ROLE_COPY: Record<StaffRole, { label: string; summary: string; helper: string }> = {
  doctor: {
    label: "Doctor",
    summary: "History view, consultations, prescriptions, admitted patients, and clinical follow-up.",
    helper: "Use your assigned doctor email and password.",
  },
  receptionist: {
    label: "Front Desk",
    summary: "Patient intake, appointments, queue movement, admissions, and billing collection.",
    helper: "Use your front-desk account credentials.",
  },
}

/**
 * Development-only convenience.
 *
 * NODE_ENV is inlined at build time, so in a production build this is a literal
 * `false` and the bundler drops both the panel below and these credentials.
 * Without the guard the seeded passwords shipped in the public login page —
 * one-click admin access for anyone who loaded it.
 */
const SHOW_TEST_AUTOFILL = process.env.NODE_ENV !== "production"

// The credentials live *inside* the conditional, not merely behind a render
// guard. NODE_ENV is inlined at build time, so in production this is
// `false ? {...} : null` and the bundler drops the object entirely. Guarding
// only the JSX was not enough: the passwords still shipped in the JS bundle
// where anyone could read them from devtools.
const TEST_CREDENTIALS = SHOW_TEST_AUTOFILL
  ? ({
      admin: {
        email: "admin.e2e@mediflow.local",
        password: "AdminE2E123",
      },
      doctor: {
        email: "doctor.e2e@mediflow.local",
        password: "DoctorE2E123",
      },
      receptionist: {
        email: "reception.e2e@mediflow.local",
        password: "ReceptionE2E123",
      },
    } as const)
  : null

export function LoginForm({
  onLogin,
  mode = "staff",
  title,
  description,
  footerLink,
}: LoginFormProps) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [selectedRole, setSelectedRole] = useState<StaffRole>("doctor")

  const selectRole = (role: StaffRole) => {
    setSelectedRole(role)
    setError("")
  }

  const autofillCredentials = (role: "admin" | StaffRole) => {
    if (!TEST_CREDENTIALS) return
    if (role !== "admin") {
      setSelectedRole(role)
    }
    setEmail(TEST_CREDENTIALS[role].email)
    setPassword(TEST_CREDENTIALS[role].password)
    setError("")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    if (!email.trim() || !password) {
      setError("Email and password are required.")
      return
    }
    setIsLoading(true)

    try {
      await onLogin(email, password, mode === "admin" ? "admin" : selectedRole)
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
            {mode === "admin" ? "Admin Access" : "Unified Clinic Workspace"}
          </div>
          <h1 className="mt-5 text-4xl font-bold text-foreground">
            {mode === "admin"
              ? "Administrative control for users, services, reporting, and system setup."
              : "Clinical operations with reception, queue, consultation, and billing in one workflow."}
          </h1>
          <p className="mt-4 max-w-xl text-sm text-muted-foreground">
            {mode === "admin"
              ? "Create the first admin here, then sign in as admin and create doctor and front-desk accounts from Users."
              : "Staff sign-in works only after an admin has created the doctor and front-desk accounts in the admin workspace."}
          </p>
          {mode === "staff" ? (
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {(["doctor", "receptionist"] as StaffRole[]).map((role) => {
                const active = selectedRole === role
                const account = STAFF_ROLE_COPY[role]
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => selectRole(role)}
                    className={`rounded-xl border p-4 text-left transition ${
                      active
                        ? "border-primary/40 bg-primary/10 shadow-sm dark:border-blue-300/40 dark:bg-blue-500/15"
                        : "border-border/60 bg-background/70 hover:border-primary/20 hover:bg-primary/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-primary dark:text-blue-200">
                        {account.label}
                      </p>
                      <span
                        className={`h-4 w-4 rounded-full border ${
                          active ? "border-primary bg-primary" : "border-muted-foreground/40"
                        }`}
                      />
                    </div>
                    <p className="mt-2 text-sm text-foreground">{account.summary}</p>
                    <p className="mt-3 text-xs text-muted-foreground">
                      {account.helper}
                    </p>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="mt-8 rounded-xl border border-primary/15 bg-primary/5 p-4 dark:border-blue-400/30 dark:bg-blue-500/10">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary dark:text-blue-200">Admin Route</p>
              <p className="mt-1 text-sm text-foreground">
                Use this route to bootstrap the first admin, sign in as admin, and then create doctor and front-desk accounts from the Users section.
              </p>
            </div>
          )}
        </section>

        <Card className="med-shell border-white/65 dark:border-slate-700/70">
          <CardHeader className="text-center">
            <div className="mb-3 flex justify-center">
              <BrandBadge compact iconSize="lg" />
            </div>
            <CardTitle className="text-2xl font-bold">{title || brandConfig.portalTitle}</CardTitle>
            <CardDescription>{description || "Sign in to continue to your role dashboard"}</CardDescription>
          </CardHeader>
          <CardContent>
            {mode === "staff" ? (
              <div className="mb-5 space-y-2 lg:hidden">
                <Label>Choose login</Label>
                <div className="grid grid-cols-2 gap-2">
                  {(["doctor", "receptionist"] as StaffRole[]).map((role) => {
                    const active = selectedRole === role
                    return (
                      <Button
                        key={role}
                        type="button"
                        variant={active ? "default" : "outline"}
                        onClick={() => selectRole(role)}
                      >
                        {STAFF_ROLE_COPY[role].label}
                      </Button>
                    )
                  })}
                </div>
                <p className="text-xs text-muted-foreground">{STAFF_ROLE_COPY[selectedRole].helper}</p>
                <div className="rounded-xl border border-border/60 bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
                  Admin creates staff accounts first. This screen is only for doctor and front-desk sign-in after setup.
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {SHOW_TEST_AUTOFILL ? (
                <div className="space-y-2">
                  <div className="rounded-xl border border-dashed border-primary/25 bg-primary/5 px-3 py-3 text-xs dark:border-blue-400/30 dark:bg-blue-500/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-primary dark:text-blue-100">Local test autofill</p>
                        <p className="mt-1 text-muted-foreground">
                          Use these buttons to fill the E2E credentials created in your local database.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {mode === "admin" ? (
                          <Button type="button" variant="outline" size="sm" onClick={() => autofillCredentials("admin")}>
                            Autofill admin
                          </Button>
                        ) : (
                          <>
                            <Button type="button" variant="outline" size="sm" onClick={() => autofillCredentials("doctor")}>
                              Autofill doctor
                            </Button>
                            <Button type="button" variant="outline" size="sm" onClick={() => autofillCredentials("receptionist")}>
                              Autofill front desk
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                {mode === "staff" ? (
                  <div className="rounded-xl border border-primary/15 bg-primary/5 px-3 py-2 text-xs text-primary dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-100">
                    Signing in as <span className="font-semibold">{STAFF_ROLE_COPY[selectedRole].label}</span>
                  </div>
                ) : (
                  <div className="rounded-xl border border-primary/15 bg-primary/5 px-3 py-2 text-xs text-primary dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-100">
                    Admin-only login route. Bootstrap the first admin here, then create staff accounts from Users.
                  </div>
                )}
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder={mode === "staff" ? `${STAFF_ROLE_COPY[selectedRole].label} email` : "Admin email"}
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
                {footerLink ? (
                  <>
                    {footerLink.prefix ? `${footerLink.prefix} ` : ""}
                    <Link href={footerLink.href} className="underline underline-offset-4">
                      {footerLink.label}
                    </Link>
                  </>
                ) : mode === "staff" ? (
                  <>
                    Need to create the first admin or manage staff?{" "}
                    <Link href="/admin/login" className="underline underline-offset-4">
                      Admin login
                    </Link>
                  </>
                ) : null}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
