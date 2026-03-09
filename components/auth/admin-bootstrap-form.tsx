"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

interface AdminBootstrapFormProps {
  backHref?: string;
  backLabel?: string;
}

export function AdminBootstrapForm({
  backHref = "/admin/login",
  backLabel = "Back to admin login",
}: AdminBootstrapFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bootstrapToken, setBootstrapToken] = useState("");
  const [clinicId, setClinicId] = useState("clinic_1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!name.trim() || !email.trim() || !password) {
      setError("Name, email, and password are required.");
      return;
    }
    setLoading(true);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch("/api/auth/makeadmin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, clinicId, bootstrapToken }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const contentType = res.headers.get("content-type") || "";
      const data = contentType.includes("application/json") ? await res.json() : {};

      if (!res.ok) {
        if (res.status === 429) {
          throw new Error(data?.error || "Too many requests. Please wait a minute and try again.");
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error(data?.error || "You are not authorized to create admin right now.");
        }
        const details = Array.isArray(data?.details)
          ? data.details.map((d: any) => `${d.field}: ${d.message}`).join(", ")
          : "";
        throw new Error([data?.error || "Failed to create admin", details].filter(Boolean).join(" - "));
      }

      setSuccess("Admin user created successfully. Next: sign in at /admin/login and create doctor and receptionist accounts from Users.");
      setName("");
      setEmail("");
      setPassword("");
      setBootstrapToken("");
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setError("Request timed out. Please try again.");
        return;
      }
      setError(err?.message || "Failed to create admin.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="w-full max-w-md border-border shadow-2xl">
        <CardHeader>
        <CardTitle>Create Admin</CardTitle>
        <CardDescription>
          Bootstrap the first admin account for this clinic. After login, create doctor and receptionist accounts from the Users page.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {success && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertDescription>{success}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Clinic Admin"
              autoComplete="name"
              disabled={loading}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@clinic.com"
              autoComplete="email"
              disabled={loading}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Strong password"
              autoComplete="new-password"
              disabled={loading}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinicId">Clinic ID</Label>
            <Input
              id="clinicId"
              value={clinicId}
              onChange={(e) => setClinicId(e.target.value)}
              placeholder="clinic_1"
              disabled={loading}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bootstrapToken">Bootstrap Token</Label>
            <Input
              id="bootstrapToken"
              type="password"
              value={bootstrapToken}
              onChange={(e) => setBootstrapToken(e.target.value)}
              placeholder="ADMIN_BOOTSTRAP_TOKEN from .env.local"
              autoComplete="off"
              disabled={loading}
            />
            <p className="text-xs text-muted-foreground">
              Required for first admin creation. Use the value of ADMIN_BOOTSTRAP_TOKEN.
            </p>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {loading ? "Creating..." : "Create Admin"}
          </Button>
        </form>

        <div className="mt-4 text-sm text-muted-foreground">
          <Link href={backHref} className="underline underline-offset-4">
            {backLabel}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
