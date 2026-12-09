import type { Metadata } from "next";
import { Suspense } from "react";
import { Authorize } from "@/components/authorize/authorize";

export const metadata: Metadata = {
  title: "Connect a client · qbrix",
};

export default function AuthorizePage() {
  return (
    <Suspense>
      <Authorize />
    </Suspense>
  );
}
