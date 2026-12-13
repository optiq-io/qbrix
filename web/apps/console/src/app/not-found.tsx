"use client";

import { usePathname } from "next/navigation";
import { NoPage } from "@qbrix/ui/next/page-error";
import { NextRoot } from "@qbrix/ui/next/root";
import { routes } from "@/config/routes";

export default function NotFound() {
  return (
    <NextRoot className="flex flex-col">
      <NoPage path={usePathname()} home={{ href: routes.home, label: "Go to loops" }} />
    </NextRoot>
  );
}
