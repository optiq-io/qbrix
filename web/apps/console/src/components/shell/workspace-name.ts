"use client";

import { useQuery } from "@tanstack/react-query";
import { auth } from "@/lib/api/auth";
import { queryKeys } from "@/lib/api/query-keys";
import { useAuth } from "@/lib/auth/context";

export function useWorkspaceName(): string | null {
  const { user } = useAuth();
  const { data, isError } = useQuery({
    queryKey: queryKeys.workspace.current,
    queryFn: () => auth.getWorkspace(),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  if (data) return data.name || data.slug;
  if (isError && user) return user.email.split("@")[0];
  return null;
}
