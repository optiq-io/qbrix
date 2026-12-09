"use client";

import { useSearchParams } from "next/navigation";
import { NextRoot } from "@qbrix/ui/next/root";
import { AuthGuard } from "@/lib/auth/guard";
import { Approval } from "./approval";
import { AuthorizeExpired, AuthorizeLoading } from "./frame";

export function Authorize() {
  const requestId = useSearchParams().get("request");

  return (
    <NextRoot>
      <AuthGuard fallback={<AuthorizeLoading />}>
        {requestId ? <Approval requestId={requestId} /> : <AuthorizeExpired />}
      </AuthGuard>
    </NextRoot>
  );
}
