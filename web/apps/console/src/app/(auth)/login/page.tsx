import { Suspense } from "react";
import { AuthPage } from "@/components/auth/page";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <AuthPage line>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthPage>
  );
}
