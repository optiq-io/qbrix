"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "./context";

interface AuthGuardProps {
  children: React.ReactNode;
  requireAuth?: boolean;
  fallback: React.ReactNode;
}

export function AuthGuard({
  children,
  requireAuth = true,
  fallback,
}: AuthGuardProps) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && requireAuth && !user) {
      const currentPath = window.location.pathname + window.location.search;
      router.replace(`/login?redirect=${encodeURIComponent(currentPath)}`);
    }
  }, [user, loading, requireAuth, router]);

  if (loading) {
    return <>{fallback}</>;
  }

  if (requireAuth && !user) {
    return null;
  }

  return <>{children}</>;
}