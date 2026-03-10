"use client";

import dynamic from "next/dynamic";
import { useAuth } from "@/contexts/AuthContext";
import { PageSkeleton } from "@/components/shared/loading-skeleton";

const AdmissionsWorkspace = dynamic(
  () => import("@/components/admissions/admissions-workspace").then((mod) => mod.AdmissionsWorkspace),
  {
    loading: () => <PageSkeleton />,
  },
);

export default function AdmissionsPage() {
  const { user } = useAuth();

  if (!user) {
    return <div>Loading...</div>;
  }

  return <AdmissionsWorkspace user={user} />;
}
