export const routes = {
  home: "/",
  inbox: "/inbox",
  metrics: "/metrics",
  changes: "/changes",
  newLoop: "/loops/new",
  loop: (key: string) => `/loops/${key}`,
  loopBrief: (key: string) => `/loops/${key}/brief`,
  loopDelivery: (key: string) => `/loops/${key}/delivery`,
  loopCycles: (key: string) => `/loops/${key}/cycles`,
  loopHistory: (key: string) => `/loops/${key}/history`,
  metric: (name: string) => `/metrics/${name}`,
  change: (id: string) => `/changes/${id}`,
  yourSettings: (section: string) => `/settings/you/${section}`,
  workspaceSettings: (section: string) => `/settings/workspace/${section}`,

  login: "/login",

  // cloud edition: the plan selector, the only page comparing the tiers
  onboardingBilling: "/onboarding/billing",
  checkout: (plan?: string) => (plan ? `/checkout?plan=${plan}` : "/checkout"),
} as const;

// docs live on the marketing site, so a console link-out has to be absolute —
// `/docs/…` resolves against the console's origin and 404s.
//
// slugs are the filenames in /docs at the repo root. only link to one that
// exists — a dead link on an empty state is worse than no link at all.
export function docsUrl(slug: string): string {
  return `https://qbrix.io/docs/${slug}`;
}
