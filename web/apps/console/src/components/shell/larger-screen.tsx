"use client";

import { usePathname } from "next/navigation";
import { LargerScreen } from "@qbrix/ui/components/larger-screen";
import { largerScreenTitle } from "./nav";
import { PhoneFrame } from "./phone-frame";

export function LargerScreenPage() {
  const pathname = usePathname();

  return (
    <div className="flex lg:hidden">
      <PhoneFrame className="justify-end p-4">
        <LargerScreen title={largerScreenTitle(pathname)} />
      </PhoneFrame>
    </div>
  );
}
