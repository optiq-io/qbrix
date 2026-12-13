"use client";

import { useSearchParams } from "next/navigation";
import { ConsoleRoot } from "@qbrix/ui/components/root";
import { AuthGuard } from "@/lib/auth/guard";
import { Approval } from "./approval";
import { AuthorizeExpired, AuthorizeLoading } from "./frame";

export function Authorize() {
  const requestId = useSearchParams().get("request");

  return (
    <ConsoleRoot>
      <AuthGuard fallback={<AuthorizeLoading />}>
        {requestId ? <Approval requestId={requestId} /> : <AuthorizeExpired />}
      </AuthGuard>
    </ConsoleRoot>
  );
}
