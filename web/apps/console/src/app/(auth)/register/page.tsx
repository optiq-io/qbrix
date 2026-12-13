import { Suspense } from "react";
import { Register } from "@/components/auth/register-form";

export default function RegisterPage() {
  return (
    <Suspense>
      <Register />
    </Suspense>
  );
}
