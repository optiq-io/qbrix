"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** the host this install is served on, as the person reached it; empty while rendering on the server */
export function useHost(): string {
  return useSyncExternalStore(
    never,
    () => window.location.host,
    () => "",
  );
}
