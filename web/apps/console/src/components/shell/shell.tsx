"use client";

import { usePathname } from "next/navigation";
import { ConsoleRoot } from "@qbrix/ui/components/root";
import { cn } from "@qbrix/ui/lib/utils";
import { AuthGuard } from "@/lib/auth/guard";
import { LargerScreenPage } from "./larger-screen";
import { ShellKeys } from "./keys";
import { phoneAllowed } from "./nav";
import { Palette } from "./palette";
import { Reachability } from "./reachability";
import { Sidebar } from "./sidebar";

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const onPhone = phoneAllowed(pathname);

  return (
    <ConsoleRoot>
      <AuthGuard fallback={<ShellLoading />}>
        <Sidebar />
        <Palette />
        <ShellKeys />
        {!onPhone && <LargerScreenPage />}
        <main className={cn("min-h-screen min-w-0 flex-col lg:flex lg:pl-[232px]", onPhone ? "flex" : "hidden")}>
          <Reachability>{children}</Reachability>
        </main>
      </AuthGuard>
    </ConsoleRoot>
  );
}

function ShellLoading() {
  return (
    <div
      aria-hidden
      className="fixed inset-y-0 left-0 hidden w-[232px] border-r border-n-line-2 bg-n-bg lg:block"
    />
  );
}
