import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@qbrix/ui/lib/utils";
import { routes } from "@/config/routes";

export function PhoneFrame({
  title,
  className,
  children,
}: {
  /** absent on a page reached from the inbox, which leads back to it */
  title?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-1 flex-col bg-n-surface">
      {title ? (
        <h1 className="px-4 pb-2 pt-3 text-[24px] font-semibold leading-[1.3] text-n-text-1">{title}</h1>
      ) : (
        <Link href={routes.next.inbox} className="flex w-fit items-center gap-1 px-3 pb-2 pt-3 text-[15px] text-n-text-2">
          <ChevronLeft size={18} />
          Inbox
        </Link>
      )}
      <div className={cn("flex flex-1 flex-col", className)}>{children}</div>
    </div>
  );
}
