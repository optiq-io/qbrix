import { Suspense } from "react";
import { InboxPage } from "@/components/inbox/inbox-page";
import { InboxLoading } from "@/components/inbox/loading";

export default function Inbox() {
  return (
    <Suspense fallback={<InboxLoading />}>
      <InboxPage />
    </Suspense>
  );
}
