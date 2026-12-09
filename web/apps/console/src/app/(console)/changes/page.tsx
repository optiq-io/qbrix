import { Suspense } from "react";
import { ChangesPage } from "@/components/change/changes-page";
import { ChangesLoading } from "@/components/change/loading";

export default function Changes() {
  return (
    <Suspense fallback={<ChangesLoading />}>
      <ChangesPage />
    </Suspense>
  );
}
