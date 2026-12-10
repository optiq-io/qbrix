// typed query-key factory for @tanstack/react-query. each domain owns its own
// namespace so invalidations stay surgical (queryClient.invalidateQueries(
// {queryKey: queryKeys.loops.all}) rebuilds every loop query).

export const queryKeys = {
  // resource: runtime diagnostics
  runtime: {
    all: ["runtime"] as const,
    status: ["runtime", "status"] as const,
  },

  // resource: the deployment itself, readable before anyone signs in
  deployment: {
    all: ["deployment"] as const,
    config: ["deployment", "config"] as const,
  },

  // resource: workspace + auth
  workspace: {
    all: ["workspace"] as const,
    current: ["workspace", "current"] as const,
    members: (params?: { limit?: number; offset?: number }) =>
      ["workspace", "members", params ?? {}] as const,
    roster: ["workspace", "members", "roster"] as const,
    invites: (params?: {
      limit?: number;
      offset?: number;
      invite_status?: string;
    }) => ["workspace", "invites", params ?? {}] as const,
  },

  // resource: connections
  connections: {
    all: ["connections"] as const,
    list: ["connections", "list"] as const,
    request: (id: string) => ["connections", "request", id] as const,
    levels: (id: string) => ["connections", "levels", id] as const,
  },

  // resource: pins
  pins: {
    all: ["pins"] as const,
  },

  // resource: loops
  loops: {
    all: ["loops"] as const,
    list: ["loops", "list"] as const,
    workspaceChanges: ["loops", "workspace-changes"] as const,
    pauses: ["loops", "pauses"] as const,
    any: ["loops", "any"] as const,
    workspaceMilestones: ["loops", "workspace-milestones"] as const,
    detail: (key: string) => ["loops", "detail", key] as const,
    results: (key: string, range: string, cycle?: number) =>
      cycle === undefined ? (["loops", "results", key, range] as const) : (["loops", "results", key, range, cycle] as const),
    cycles: (key: string) => ["loops", "cycles", key] as const,
    context: (key: string) => ["loops", "context", key] as const,
    editsCheck: (key: string, body: object) => ["loops", "edits-check", key, body] as const,
    changes: (key: string) => ["loops", "changes", key] as const,
    unfoldedChanges: (key: string) => ["loops", "changes", key, "unfolded"] as const,
    milestones: (key: string) => ["loops", "milestones", key] as const,
    history: (key: string, filters: object) => ["loops", "history", key, filters] as const,
    historyAll: (key: string) => ["loops", "history", key] as const,
    mentions: (key: string) => ["loops", "history", key, "mentions"] as const,
    historyCounts: (key: string, who: string | null) => ["loops", "history-counts", key, who] as const,
    historyCountsAll: (key: string) => ["loops", "history-counts", key] as const,
  },

  alerts: {
    all: ["alerts"] as const,
    list: (params: { loop?: string; open?: boolean; limit?: number }) => ["alerts", "list", params] as const,
  },

  summary: ["summary"] as const,

  webhook: ["webhook"] as const,

  keys: ["keys"] as const,

  github: ["github"] as const,

  inbox: {
    all: ["inbox"] as const,
    count: ["inbox", "count"] as const,
  },

  changes: {
    all: ["changes"] as const,
    list: (filters: object) => ["changes", "list", filters] as const,
    counts: (filters: object) => ["changes", "counts", filters] as const,
    detail: (id: string) => ["changes", "detail", id] as const,
    fold: (ids: string[]) => ["changes", "fold", ids] as const,
  },

  engines: {
    all: ["engines"] as const,
  },

  metrics: {
    all: ["metrics"] as const,
    list: ["metrics", "list"] as const,
    detail: (name: string) => ["metrics", "detail", name] as const,
    changes: (name: string) => ["metrics", "changes", name] as const,
  },
} as const;
