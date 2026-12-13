"use client";

import { usePathname } from "next/navigation";
import { NoPage } from "@qbrix/ui/components/page-error";
import { ConsoleRoot } from "@qbrix/ui/components/root";
import { routes } from "@/config/routes";

export default function NotFound() {
  return (
    <ConsoleRoot className="flex flex-col">
      <NoPage path={usePathname()} home={{ href: routes.home, label: "Go to loops" }} />
    </ConsoleRoot>
  );
}
