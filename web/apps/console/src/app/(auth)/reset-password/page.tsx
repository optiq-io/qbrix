import { Suspense } from "react";
import { AuthPage } from "@/components/auth/page";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export default function ResetPasswordPage() {
  return (
    <AuthPage>
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </AuthPage>
  );
}
