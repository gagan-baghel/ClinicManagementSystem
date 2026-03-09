"use client";

import { AdmissionsWorkspace } from "@/components/admissions/admissions-workspace";
import { useAuth } from "@/contexts/AuthContext";

export default function AdmissionsPage() {
  const { user } = useAuth();

  if (!user) {
    return <div>Loading...</div>;
  }

  return <AdmissionsWorkspace user={user} />;
}
