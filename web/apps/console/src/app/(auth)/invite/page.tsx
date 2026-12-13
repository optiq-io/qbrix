import { Suspense } from "react";
import { AuthPage } from "@/components/auth/page";
import { Invite } from "@/components/auth/invite";

export default function InvitePage() {
  return (
    <AuthPage>
      <Suspense>
        <Invite />
      </Suspense>
    </AuthPage>
  );
}
