import { Suspense } from "react";
import { AuthPage } from "@/components/auth/page";
import { VerifyEmail } from "@/components/auth/verify-email";

export default function VerifyEmailPage() {
  return (
    <AuthPage>
      <Suspense>
        <VerifyEmail />
      </Suspense>
    </AuthPage>
  );
}
