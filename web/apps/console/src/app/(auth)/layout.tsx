import { NextRoot } from "@qbrix/ui/next/root";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <NextRoot>{children}</NextRoot>;
}
