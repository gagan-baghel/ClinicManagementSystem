"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle2, AlertCircle } from "lucide-react";

function ResetPasswordForm() {
    const router = useRouter();
    const token = useSearchParams().get("token") || "";

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault();
        setError(null);

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setSubmitting(true);
        try {
            const response = await fetch("/api/auth/password-reset/confirm", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, newPassword: password }),
            });
            const payload = await response.json();

            if (!response.ok) {
                const detail = payload?.details?.[0]?.message;
                setError(detail || payload?.error || "Could not reset password.");
                return;
            }

            setDone(true);
            setTimeout(() => router.push("/"), 2500);
        } catch {
            setError("Network error. Please try again.");
        } finally {
            setSubmitting(false);
        }
    }

    if (!token) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                    This link is missing its reset token. Ask an administrator for a new one.
                </AlertDescription>
            </Alert>
        );
    }

    if (done) {
        return (
            <Alert>
                <CheckCircle2 className="h-4 w-4" />
                <AlertDescription>
                    Password updated. Redirecting you to sign in…
                </AlertDescription>
            </Alert>
        );
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor="password">New password</Label>
                <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                />
                <p className="text-xs text-muted-foreground">
                    At least 8 characters, with an uppercase letter, a lowercase letter, and a number.
                </p>
            </div>

            <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm new password</Label>
                <Input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                />
            </div>

            {error && (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Updating…" : "Set new password"}
            </Button>
        </form>
    );
}

export default function ResetPasswordPage() {
    return (
        <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>Reset your password</CardTitle>
                    <CardDescription>
                        Choose a new password for your MediFlow account. The link works once and
                        expires an hour after it was issued.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
                        <ResetPasswordForm />
                    </Suspense>
                </CardContent>
            </Card>
        </main>
    );
}
