"use client";

import { AdminBootstrapForm } from "@/components/auth/admin-bootstrap-form";

export default function MakeAdminPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <AdminBootstrapForm />
    </div>
  );
}
