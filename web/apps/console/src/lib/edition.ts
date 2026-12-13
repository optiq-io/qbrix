"use client";

// the one module outside `src/ee` and `src/app/(ee)` allowed to reach the cloud
// plugin, and only through `@edition/*`. tsconfig resolves that to
// `src/ee/edition` when the plugin is present and to `src/lib/edition-core`
// when it was deleted, so the open-source tree builds the same console with the
// cloud-only parts inert. both sides export the same names.
//
// `scripts/check-edition-boundary.mjs` fails the build when anything else
// reaches across.
//
// the gate vocabulary is *not* here: `lib/entitlements.ts` owns it, because
// `src/ee` reads it too and this file must not be part of a cycle.

export { planLabel, takeCheckoutRedirect } from "@edition/index";
