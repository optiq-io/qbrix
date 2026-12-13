import { Timer } from "lucide-react";
import { Notice } from "@qbrix/ui/components/notice";

/** the pre-auth limiter's 429; the countdown is on the page's button */
export function TooManyTries() {
  return (
    <Notice tone="no" icon={Timer} title="Too many tries from here.">
      Wait a moment, then try again. Your details are kept.
    </Notice>
  );
}
