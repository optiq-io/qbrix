"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { auth } from "@/lib/api/auth";
import { queryKeys } from "@/lib/api/query-keys";
import type { Invite, User } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";

const PAGE = 100;

/** the api has no filter, search or total, so the console reads every page */
async function allPages<T>(read: (offset: number) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await read(offset);
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

const everyone = () =>
  allPages<User>((offset) => auth.listMembers({ limit: PAGE, offset }).then((page) => page.users));

const pending = () =>
  allPages<Invite>((offset) =>
    auth.listInvites({ invite_status: "pending", limit: PAGE, offset }).then((page) => page.invites),
  );

export function useRoster() {
  const { user } = useAuth();
  return useQuery({ queryKey: queryKeys.workspace.roster, queryFn: everyone, enabled: !!user, staleTime: 0 });
}

export function usePendingInvites(admin: boolean) {
  return useQuery({
    queryKey: queryKeys.workspace.invites({ invite_status: "pending" }),
    queryFn: pending,
    enabled: admin,
    staleTime: 0,
  });
}

export function useRefreshMembers() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.workspace.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all }),
    ]);
}
