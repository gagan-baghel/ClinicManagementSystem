"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { useAuth } from "@/contexts/AuthContext";

export default function AdminLoginPage() {
  const { user, loginWithCredentials } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user) {
      router.push("/dashboard");
    }
  }, [user, router]);

  if (user) {
    return null;
  }

  const handleLogin = async (email: string, password: string) => {
    await loginWithCredentials(email, password, "admin");
  };

  return (
    <LoginForm
      onLogin={handleLogin}
      mode="admin"
      title="Admin Login"
      description="Bootstrap the first admin here, then use the admin workspace to create doctor and front-desk accounts."
      footerLink={{
        href: "/makeadmin",
        label: "Create admin",
        prefix: "Need to bootstrap the first admin?",
      }}
    />
  );
}
