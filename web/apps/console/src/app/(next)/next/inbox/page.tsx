import { Suspense } from "react";
import { InboxPage } from "@/components/next/inbox/inbox-page";
import { InboxLoading } from "@/components/next/inbox/loading";

export default function Inbox() {
  return (
    <Suspense fallback={<InboxLoading />}>
      <InboxPage />
    </Suspense>
  );
}
