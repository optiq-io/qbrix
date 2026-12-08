// typed query-key factory for @tanstack/react-query. each domain owns its own
// namespace so invalidations stay surgical (queryClient.invalidateQueries(
// {queryKey: queryKeys.experiments.all}) rebuilds every experiment query).

type ListParams = {
  limit?: number;
  offset?: number;
  search?: string;
  enabled?: boolean;
};

type WindowParams = {
  start_ms?: number;
  end_ms?: number;
};

type BucketParams = WindowParams & {
  interval_ms?: number;
};

export const queryKeys = {
  // resource: experiments
  experiments: {
    all: ["experiments"] as const,
    list: (params?: ListParams) => ["experiments", "list", params ?? {}] as const,
    detail: (id: string) => ["experiments", "detail", id] as const,
  },

  // resource: pools
  pools: {
    all: ["pools"] as const,
    list: (params?: { limit?: number; offset?: number }) =>
      ["pools", "list", params ?? {}] as const,
    detail: (id: string) => ["pools", "detail", id] as const,
    experiments: (id: string) => ["pools", id, "experiments"] as const,
  },

  // resource: gates (per experiment)
  gates: {
    all: ["gates"] as const,
    detail: (experimentId: string) => ["gates", experimentId] as const,
  },

  // resource: policies (introspection)
  policies: {
    all: ["policies"] as const,
    list: (rewardType?: string) => ["policies", "list", rewardType ?? null] as const,
  },

  // resource: runtime diagnostics
  runtime: {
    all: ["runtime"] as const,
    redisHealth: ["runtime", "health", "redis"] as const,
    motorHealth: ["runtime", "health", "motor"] as const,
    cortexHealth: ["runtime", "health", "cortex"] as const,
    streamSize: ["runtime", "stream", "size"] as const,
    status: ["runtime", "status"] as const,
  },

  // resource: insights (EE)
  insights: {
    all: ["insights"] as const,
    experiment: (id: string, window?: WindowParams) =>
      ["insights", id, "stats", window ?? {}] as const,
    timeseries: (id: string, params: BucketParams) =>
      ["insights", id, "timeseries", params] as const,
    arms: (id: string, window?: WindowParams) =>
      ["insights", id, "arms", window ?? {}] as const,
    rewards: (id: string, params: BucketParams) =>
      ["insights", id, "rewards", params] as const,
    armSeries: (id: string, params: BucketParams) =>
      ["insights", id, "arm-series", params] as const,
    funnel: (id: string, window?: WindowParams) =>
      ["insights", id, "funnel", window ?? {}] as const,
    cumulative: (id: string, params: BucketParams) =>
      ["insights", id, "cumulative", params] as const,
    // workspace-wide, so it is not nested under an experiment id — and it is
    // deliberately not `insights.all`-invalidated any differently: a mutation
    // that dirties one experiment's arms dirties this too.
    workspaceArms: (window?: WindowParams) =>
      ["insights", "workspace", "arms", window ?? {}] as const,
  },

  // resource: events (EE)
  events: {
    all: ["events"] as const,
    list: (params?: {
      category?: string;
      resource_id?: string;
      start_ms?: number;
      end_ms?: number;
      limit?: number;
      offset?: number;
    }) => ["events", "list", params ?? {}] as const,
    selection: (id: string, params?: { limit?: number; offset?: number }) =>
      ["events", "selection", id, params ?? {}] as const,
    selectionDetail: (requestId: string) =>
      ["events", "selection-detail", requestId] as const,
    feedback: (id: string, params?: { limit?: number; offset?: number }) =>
      ["events", "feedback", id, params ?? {}] as const,
    audit: (params: {
      resource_id?: string;
      resource_type?: string;
      name?: string;
      limit?: number;
      offset?: number;
    }) => ["events", "audit", params] as const,
    experimentActivity: (
      id: string,
      params?: {
        category?: string;
        since_ms?: number;
        until_ms?: number | null;
        limit?: number;
        offset?: number;
      }
    ) => ["events", "experiment-activity", id, params ?? {}] as const,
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

  // resource: connections (qbrix next)
  connections: {
    all: ["connections"] as const,
    list: ["connections", "list"] as const,
    request: (id: string) => ["connections", "request", id] as const,
    levels: (id: string) => ["connections", "levels", id] as const,
  },

  // resource: pins (qbrix next)
  pins: {
    all: ["pins"] as const,
  },

  // resource: loops (qbrix next)
  loops: {
    all: ["loops"] as const,
    list: ["loops", "list"] as const,
    workspaceChanges: ["loops", "workspace-changes"] as const,
    pauses: ["loops", "pauses"] as const,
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

  apiKeys: {
    all: ["api-keys"] as const,
    list: ["api-keys", "list"] as const,
  },

  // resource: users (admin)
  users: {
    all: ["users"] as const,
    list: (params?: {
      limit?: number;
      offset?: number;
      search?: string;
      role?: string;
      status_filter?: string;
    }) => ["users", "list", params ?? {}] as const,
    stats: ["users", "stats"] as const,
  },

  // resource: billing (EE)
  billing: {
    all: ["billing"] as const,
    subscription: ["billing", "subscription"] as const,
    invoices: ["billing", "invoices"] as const,
  },
} as const;
