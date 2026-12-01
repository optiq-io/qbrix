"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 1023.98px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** below Tailwind's `lg`, where the shell hides the sidebar; false on the server */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
