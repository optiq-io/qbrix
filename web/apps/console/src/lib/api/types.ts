export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
    public readonly code?: string,
    public readonly context?: Record<string, unknown>,
    /** seconds, from the Retry-After header on a 429 */
    public readonly retryAfter?: number,
    /** the response's X-Request-ID, which the proxy also logs and records on a change */
    public readonly requestId?: string,
  ) {
    super(`api error ${status}: ${detail}`);
    this.name = "ApiError";
  }
}

/** the tenant's own row from the backend's PLAN_LIMITS. -1 means unlimited. */
export interface PlanLimits {
  included_selections_per_month: number;
  max_api_keys: number;
  max_seats: number;
}

/** workspace-wide counts, not the caller's own */
export interface TenantUsage {
  api_keys: number;
  /** members + pending invites, which is what the seat cap counts */
  seats: number;
  selections_this_period?: number;
  period_start?: number;
  period_end?: number;
}

/** which build of the backend answered — `Entitlements.edition` */
export type Edition = "oss" | "cloud";

/** GET /auth/config — the only unauthenticated view of the deployment */
export type AuthConfig = {
  signup_open: boolean;
  edition: Edition;
  email_enabled: boolean;
  next: boolean;
};

// Authentication
export interface User {
  id: string;
  email: string;
  name?: string;
  /** null outside the cloud edition, where no tier is sold */
  plan_tier: "free" | "starter" | "growth" | "scale" | "enterprise" | null;
  role: "admin" | "member" | "viewer";
  created_at: number;
  is_active: boolean;
  email_verified: boolean;
  edition: Edition;
  // what this deployment grants and what it sells but withholds. bounded by
  // what the deployment actually runs, so a feature can be in neither.
  features?: string[];
  locked_features?: string[];
  limits?: PlanLimits;
  /** only on register/login/profile responses */
  usage?: TenantUsage;
}

export interface LoginResponse {
  user: User;
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export type LoginRequest =
  | { email: string; password: string }
  | { api_key: string };

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  workspace_name?: string;
  workspace_slug?: string;
  redirect?: string;
}

// Invites
export interface Invite {
  id: string;
  email: string;
  role: string;
  status: string;
  token?: string;
  invite_url?: string;
  invited_by: string;
  expires_at: number;
  created_at: number;
}

export interface InviteCreateRequest {
  email: string;
  role?: "admin" | "member" | "viewer";
}

export interface InviteListResponse {
  invites: Invite[];
  limit: number;
  offset: number;
}

export interface InviteAcceptRequest {
  name: string;
  password: string;
}

export interface InviteValidationResponse {
  email: string;
  role: string;
  workspace_name: string;
  expires_at: number;
}

// Context schema — mirrors lib/core/qbrixcore/context_schema.py. the shape an
// experiment declares once at creation; the API derives `dim` from it and
// refuses to change it afterwards.
export type ContextProperty =
  | { type: "categorical"; name: string; values: string[] }
  | { type: "numeric"; name: string; min: number; max: number }
  | { type: "boolean"; name: string };

export type ContextSchema = ContextProperty[];

export const MAX_CONTEXT_DIM = 64;

// every encoding opens with one constant slot, and each categorical carries a
// trailing `other` for values the schema has not seen. both cost width and
// neither is authored, so the arithmetic only adds up if they are counted here.
export const BASELINE_WIDTH = 1;

export function propertyWidth(p: ContextProperty): number {
  return p.type === "categorical" ? p.values.length + 1 : 1;
}

export function schemaWidth(schema: ContextSchema): number {
  return BASELINE_WIDTH + schema.reduce((sum, p) => sum + propertyWidth(p), 0);
}

// Experiments
export interface Experiment {
  id: string;
  name: string;
  pool_id: string;
  policy: string;
  policy_params: Record<string, unknown>;
  enabled: boolean;
  created_at?: string;
  updated_at?: string;
  pool?: Pool;
  feature_gate?: GateConfigResponse | null;
  meta_experiment_id?: string | null;
}

export interface ExperimentCreateRequest {
  name: string;
  pool_id: string;
  policy: string;
  policy_params?: Record<string, unknown>;
  enabled?: boolean;
  feature_gate?: {
    enabled?: boolean;
    rollout_percentage?: number;
    default_arm_id?: string | null;
    timezone?: string;
    schedule_start?: string | null;
    schedule_end?: string | null;
    active_hours_start?: string | null;
    active_hours_end?: string | null;
    rules?: { key: string; operator: string; value: unknown; arm_id?: string | null }[];
  };
}

export interface ExperimentUpdateRequest {
  enabled?: boolean;
  policy_params?: Record<string, unknown>;
}

export interface ExperimentListResponse {
  experiments: Experiment[];
  limit: number;
  offset: number;
}

// Pools and Arms
export interface Arm {
  id: string;
  name: string;
  index: number;
  is_active: boolean;
  metadata: Record<string, unknown>;
}

export interface Pool {
  id: string;
  name: string;
  arms: Arm[];
  created_at?: string;
  updated_at?: string;
}

export interface PoolCreateRequest {
  name: string;
  arms: { name: string; metadata?: Record<string, unknown> }[];
}

export interface PoolUpdateRequest {
  name?: string;
}

export interface PoolListResponse {
  pools: Pool[];
  limit: number;
  offset: number;
}

// Feature Gates
export interface GateRule {
  id?: string;
  key: string;
  operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in" | "not_in" | "contains" | "not_contains";
  value: unknown;
  arm_id: string | null;
  priority?: number;
}

export interface GateRuleResponse {
  key: string;
  operator: string;
  value: unknown;
  arm_id: string | null;
  arm_name: string | null;
}

export interface GateConfigResponse {
  experiment_id: string;
  enabled: boolean;
  rollout_percentage: number;
  default_arm_id: string | null;
  default_arm_name: string | null;
  schedule_start: string | null;
  schedule_end: string | null;
  active_hours_start: string | null;
  active_hours_end: string | null;
  timezone: string;
  rules: GateRuleResponse[];
  updated_at?: string;
  version: number;
}

// a field present here is written; a field absent is left as stored, since
// updateConfig PATCHes. createConfig still needs the full picture.
export interface GateUpdateRequest {
  enabled?: boolean;
  rollout_percentage?: number;
  default_arm_id?: string | null;
  schedule_start?: string | null;
  schedule_end?: string | null;
  active_hours_start?: string | null;
  active_hours_end?: string | null;
  timezone?: string;
  rules?: {
    key: string;
    operator: string;
    value: unknown;
    arm_id?: string | null;
    arm_name?: string | null;
  }[];
}

export interface GateEvaluateRequest {
  context_id: string;
  context_metadata: Record<string, unknown>;
}

export interface GateRuleEvaluation {
  key: string;
  operator: string;
  value: unknown;
  matched: boolean;
  /** the rule that actually decided the outcome, when one did */
  decisive: boolean;
}

export interface GateEvaluateResponse {
  /** true when the bandit would select — not a synonym for "rules passed" */
  eligible: boolean;
  reason: "disabled" | "blackout" | "rollout" | "rule" | "bandit";
  arm_id: string | null;
  arm_name: string | null;
  enabled: boolean;
  in_schedule: boolean;
  in_rollout: boolean;
  rollout_percentage: number;
  rules: GateRuleEvaluation[];
}

// Policies
export interface PolicyParam {
  name: string;
  type: "number" | "integer";
  required: boolean;
  default: number | null;
  description: string;
  constraints: Record<string, number>;
}

export interface Policy {
  name: string;
  category: "stochastic" | "contextual" | "adversarial" | "meta";
  reward_types: string[];
  description: string;
  user_params: PolicyParam[];
}

export interface PoliciesListResponse {
  policies: Policy[];
}

// Settings
export interface UpdateProfileRequest {
  name?: string;
  email?: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface DeleteAccountRequest {
  password: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  created_at: number;
  member_count: number;
}

export interface UpdateWorkspaceRequest {
  name?: string;
  slug?: string;
}

export interface UserStats {
  admin: number;
  member: number;
  viewer: number;
}

// API Keys
export interface APIKey {
  id: string;
  name: string;
  key?: string;
  rate_limit_per_minute: number;
  scopes: string[];
  is_active: boolean;
  created_at: number;
  last_used_at?: number;
}

export interface APIKeyCreateResponse {
  id: string;
  name: string;
  key: string;
  rate_limit_per_minute: number;
  scopes: string[];
  created_at: number;
  is_active: boolean;
}

export interface APIKeyCreateRequest {
  name: string;
}

export interface UpdateAPIKeyRequest {
  name: string;
}

export interface UpdateUserStatusRequest {
  is_active: boolean;
}

// User list responses (BE returns named keys, not generic items)
export interface UserListResponse {
  users: User[];
  limit: number;
  offset: number;
}

// Generic pagination (used for experiments/pools list wrappers)
export interface PaginatedList<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

// Runtime health
export interface ServiceHealthResponse {
  service: string;
  status: string;
}

export interface StreamLengthResponse {
  len: number;
}

// Insights
export type InsightParams = {
  interval_ms: number;
  start_ms?: number;
  end_ms?: number;
};

export interface ExperimentStatsResponse {
  experiment_id: string;
  total_selections: number;
  default_selections: number;
  unique_contexts: number;
  first_selection_ms: number | null;
  last_selection_ms: number | null;
  total_feedback: number;
  avg_reward: number | null;
  min_reward: number | null;
  max_reward: number | null;
}

export interface TimeseriesPoint {
  timestamp_ms: number;
  selections: number;
  default_selections: number;
}

export interface TimeseriesResponse {
  experiment_id: string;
  interval_ms: number;
  data: TimeseriesPoint[];
}

export interface RewardTimeseriesPoint {
  timestamp_ms: number;
  avg_reward: number;
  feedback_count: number;
}

export interface RewardTimeseriesResponse {
  data: RewardTimeseriesPoint[];
}

export interface ArmTimeseriesArm {
  arm_index: number;
  arm_name: string;
  selections: number;
}

export interface ArmTimeseriesPoint {
  timestamp_ms: number;
  arms: ArmTimeseriesArm[];
}

export interface ArmTimeseriesResponse {
  data: ArmTimeseriesPoint[];
}

export interface ArmStats {
  arm_index: number;
  arm_name: string;
  selections: number;
  feedback_count: number;
  avg_reward: number | null;
}

export interface ArmAnalyticsResponse {
  experiment_id: string;
  arms: ArmStats[];
}

export interface WorkspaceArmStatsResponse {
  experiments: ArmAnalyticsResponse[];
}

export interface FeedbackFunnelResponse {
  total_selections: number;
  total_feedback: number;
  feedback_rate: number;
}

export interface CumulativeRewardPoint {
  timestamp_ms: number;
  cumulative_reward: number;
  cumulative_count: number;
}

export interface CumulativeRewardResponse {
  data: CumulativeRewardPoint[];
}

// Events
export interface UnifiedEvent {
  name: string;
  tenant_id: string;
  resource_id: string;
  timestamp_ms: number;
  category: string;
  data: Record<string, unknown>;
}

export interface UnifiedEventListResponse {
  events: UnifiedEvent[];
  limit: number;
  offset: number;
}

export interface SelectionEvent {
  tenant_id: string;
  experiment_id: string;
  request_id: string;
  arm_id: string;
  arm_name: string;
  arm_index: number;
  is_default: boolean;
  context_id: string;
  timestamp_ms: number;
  policy: string;
}

export interface FeedbackEvent {
  tenant_id: string;
  experiment_id: string;
  request_id: string;
  arm_index: number;
  reward: number;
  context_id: string;
  timestamp_ms: number;
}

export interface SelectionDetailResponse {
  selection: SelectionEvent | null;
  feedback: FeedbackEvent | null;
}

export interface AuditEvent {
  name: string;
  tenant_id: string;
  actor_id: string;
  resource_type: string;
  resource_id: string;
  payload: string;
  timestamp_ms: number;
}

/** GET /v1/connections/requests/{id}: a client's pending sign-in */
export interface ConnectionRequest {
  id: string;
  client: {
    name: string;
    uri: string | null;
    metadata_url: string | null;
    registered_by_itself: boolean;
  };
  acts_for: { name: string; email: string };
  /** the kinds of change by level: the defaults, or what a renewed connection keeps */
  autonomy: Record<AutonomyLevel, string[]>;
  /** the client already has a connection for this person, which signing in renews */
  renews: boolean;
}

export type AutonomyLevel = "own" | "notify" | "ask";

export interface ConnectionDecision {
  redirect_to: string;
}

/** GET /v1/connections: a client that acts for a person */
export interface Connection {
  id: string;
  client: { name: string; uri: string | null; identity: string };
  user: { id: string; name: string };
  created_at: string;
  last_used_at: string | null;
  /** the levels its person moved off their default; empty on defaults */
  levels_changed: ConnectionLevel[];
}

/** GET /v1/connections/{id}/levels: one kind of change with its level */
export interface ConnectionLevel {
  kind: string;
  level: AutonomyLevel;
  default: AutonomyLevel;
}

/** PUT /v1/connections/{id}/levels: change_id is null when nothing moved */
export interface ConnectionLevelsResult {
  levels: ConnectionLevel[];
  change_id: string | null;
}

/** GET /v1/runtime/status: the install's version, its services, and how far
    learning trails the ledger */
export interface WorkspaceStatus {
  version: string;
  services: { storage: boolean; deciding: boolean; learning: boolean };
  learning: { lag_ms: number | null; checked_at: string | null; behind: boolean };
}

export type PinKind = "loop" | "metric";

/** GET /v1/pins: a loop or metric a person keeps in their sidebar */
export interface Pin {
  kind: PinKind;
  ref: string;
  name: string;
  /** a loop's key; a metric's name */
  key: string;
  /** a metric has none */
  state: string | null;
}

export type LoopState = "draft" | "live" | "committed" | "paused" | "retired";

export interface LoopCycle {
  id: string;
  number: number;
  engine: string;
  engine_version: string;
  metric_version: string;
  /** the context this cycle's engine learns from, if it learns from any */
  context: ContextSchema | null;
  started_at: string | null;
  ended_at: string | null;
}

export interface LoopOption {
  id: string;
  key: string;
  name: string;
  config: Record<string, unknown>;
}

/** GET /v1/loops/{loop}/cycles: each cycle keeps the options it ran with */
export interface LoopCycleDetail extends LoopCycle {
  options: LoopOption[];
}

/** POST /v1/loops/{loop}/cycles */
export interface CycleStartBody {
  options?: { name: string; key: string; config: Record<string, unknown> }[];
  /** an engine spec: "spinoza:1" follows the major, "spinoza:1.0" stays on that minor */
  engine?: string;
  fallback?: string;
  reason?: string;
}

/** GET /v1/engines */
export interface Engine {
  name: string;
  title: string;
  default: boolean;
  latest: string;
  versions: string[];
  suits: string;
  learns_from: string;
  needs: string;
  needs_context: boolean;
}

/** GET /v1/loops/{loop}/context */
export interface LoopContextRead {
  context: ContextSchema | null;
  learns_from_context: boolean;
  since: string;
  decisions: number;
  properties: {
    name: string;
    type: ContextProperty["type"];
    arrived: number;
    readable: number;
    last_value: unknown;
  }[];
  undeclared: { name: string; arrived: number }[];
}

export type LoopPreviewReason = "live" | "committed" | "outside_delivery" | "draft" | "paused" | "retired";

export interface LoopPreviewBody {
  unit: string;
  properties?: Record<string, string | number | boolean>;
}

/** POST /v1/loops/{loop}/preview: what select would answer, recording nothing */
export interface LoopPreview {
  reason: LoopPreviewReason;
  /** null only while live: the engine decides */
  option: { key: string; name: string; config: Record<string, unknown> } | null;
  excluded_by: { part: "schedule" | "audience" | "rollout"; condition: DeliveryCondition | null } | null;
  /** declared properties the engine would learn as their default; null when the cycle learns no context */
  defaults: string[] | null;
  /** the loop's share of decisions over the last day, set only while live */
  share: { at: string; cycle: number; options: { key: string; name: string; share: number | null }[] } | null;
}

/** GET /v1/loops/{loop} */
export interface Loop {
  id: string;
  key: string;
  name: string;
  purpose: string;
  metric: {
    id: string;
    name: string;
    type: string;
    version: string;
    semantic: string;
    window_seconds: number;
  };
  engine: string;
  state: LoopState;
  paused_from: string | null;
  /** the option a committed loop serves */
  committed: string | null;
  live_since: string | null;
  owner: { id: string; name: string };
  /** an option's key: what everyone the loop isn't deciding for gets */
  fallback: string;
  /** who the loop decides for */
  delivery: LoopDelivery;
  /** the context properties the engine learns from */
  context: ContextSchema | null;
  options: LoopOption[];
  cycle: LoopCycle | null;
}

export type DeliveryOperator =
  | "is"
  | "is_not"
  | "in"
  | "not_in"
  | "contains"
  | "not_contains"
  | "gt"
  | "gte"
  | "lt"
  | "lte";

type DeliveryValue = string | number | boolean;

/** all conditions must hold; a request without the property never holds one */
export interface DeliveryCondition {
  property: string;
  operator: DeliveryOperator;
  value: DeliveryValue | DeliveryValue[];
}

export interface LoopDelivery {
  audience: DeliveryCondition[];
  /** 0 to 100 */
  rollout: number;
  schedule: {
    /** "HH:MM", from start until end */
    hours: { start: string; end: string } | null;
    /** "YYYY-MM-DD" */
    starts_on: string | null;
    timezone: string | null;
  };
}

/** POST /v1/loops */
export interface CreateLoopBody {
  name: string;
  key: string;
  purpose: string;
  metric: string;
  options: { name: string; key: string; config: Record<string, unknown> }[];
  /** an option's key */
  fallback: string;
  /** an engine spec; left out, the default engine's latest major */
  engine?: string;
  context?: ContextSchema | null;
}

export type LoopEditPart = "brief" | "cycle" | "delivery" | "context";

/** POST /v1/loops/{loop}/edits and /edits/check; a part left out is not edited */
export interface LoopEditsBody {
  brief?: {
    purpose?: string;
    /** a member's id or email */
    owner?: string;
  };
  /** past draft these start one new cycle; on a draft they edit the brief */
  cycle?: {
    options?: { name: string; key?: string; config: Record<string, unknown> }[];
    engine?: string;
    /** a metric's name or id */
    metric?: string;
  };
  /** a part given replaces that whole part */
  delivery?: Partial<LoopDelivery> & { fallback?: string };
  /** null clears it */
  context?: { context: ContextSchema | null };
  reason?: string;
}

export interface LoopPlannedChange {
  /** null in a check */
  id: string | null;
  kind: string;
  parts: LoopEditPart[];
  undoable: boolean;
}

/** POST /v1/loops/{loop}/edits/check */
export interface LoopEditsPlan {
  changes: LoopPlannedChange[];
  /** the number of the cycle it starts */
  cycle: number | null;
}

/** POST /v1/loops/{loop}/edits */
export interface LoopEdited extends LoopEditsPlan {
  loop: Loop;
  serving_within_seconds: number;
}

export type MetricType = "conversion" | "count" | "value" | "score";

export interface MetricLoop {
  id: string;
  key: string;
  name: string;
  state: LoopState;
}

export interface MetricListHealth {
  outcomes_per_minute: number;
  median_wait_seconds: number | null;
  late_share: number | null;
  /** 30 counts, a minute each, oldest first */
  pulse: number[];
  /** the last 7 days under the current version: 24 slices of the window, then one for after it */
  buckets: number[];
  counts: MetricCounts;
}

/** GET /v1/metrics */
export interface Metric {
  id: string;
  name: string;
  type: MetricType;
  range: { lo: number; hi: number } | null;
  version: string;
  semantic: string;
  window_seconds: number;
  loops: MetricLoop[];
  health?: MetricListHealth;
}

export interface MetricVersion {
  version: string;
  semantic: string;
  window_seconds: number;
  created_by: { id: string; name: string };
  created_at: string | null;
  reason: string | null;
  changed: { field: "window" | "semantic"; before: string; after: string }[];
}

export interface MetricArrival {
  outcomes: number;
  bucket_seconds: number;
  /** 24 slices of the window, then one for after it */
  buckets: number[];
  half_seconds: number | null;
  p99_seconds: number | null;
  late_share: number | null;
}

export interface MetricCounts {
  learned: number;
  late: number;
  duplicate: number;
  unattributed: number;
  invalid: number;
}

/** GET /v1/metrics/{metric}: no loops, which only the list carries */
export interface MetricDetail extends Omit<Metric, "loops" | "health"> {
  created_at: string | null;
  updated_at: string | null;
  /** newest first */
  versions: MetricVersion[];
  health: { arrival: MetricArrival; counts: MetricCounts };
}

/** reword: the same meaning in other words, no version. same: a minor. new: a major that starts a cycle */
export type SemanticChange = "reword" | "same" | "new";

export interface MetricUpdateBody {
  window_seconds?: number;
  semantic?: string;
  semantic_change?: SemanticChange;
  reason?: string;
}

export interface MetricUpdated {
  metric: Omit<Metric, "loops" | "health">;
  change: { id: string; kind: string; undoable: boolean };
  cycles: { loop: string; cycle: number }[];
}

/** POST /v1/metrics */
export interface CreateMetricBody {
  name: string;
  semantic: string;
  type: MetricType;
  range: { lo: number; hi: number } | null;
  window_seconds: number;
}

export interface LoopLatestChange {
  id: string;
  kind: string;
  verb: string;
  at: string | null;
  who: { kind: "member" | "connection" | "qbrix"; user_id: string | null; name: string | null };
  via: { connection_id: string; client: string | null } | null;
}

export interface LoopListItem extends Omit<Loop, "options"> {
  options: { id: string; key: string; name: string }[];
  updated_at: string | null;
  latest_change: LoopLatestChange | null;
  /** open only, oldest first */
  alerts: OpenAlert[];
  results: {
    share: { key: string; share: number | null }[];
    lift: number | null;
    early: boolean;
    decisions_per_second: number;
  } | null;
}

export interface LoopListPage {
  loops: LoopListItem[];
  next_cursor: string | null;
}

export type ResultsRange = "24h" | "7d" | "cycle";

export interface ResultsOption {
  key: string;
  name: string;
  decisions: number;
  share: number | null;
  sealed: number;
  waiting: number;
}

/** GET /v1/loops/{loop}/results */
export interface LoopResults {
  cycle: LoopCycle | null;
  range: ResultsRange;
  share: {
    since: string;
    until: string;
    step_seconds: number;
    options: ResultsOption[];
    series: { at: string; decisions: number[] }[];
  } | null;
  lift: { value: number | null; early: boolean; since: string; until: string } | null;
  /** the last hour's calls by reason */
  calls: {
    live: number;
    committed: number;
    outside_delivery: number;
    draft: number;
    paused: number;
    retired: number;
  };
  /** over the last few minutes */
  decisions_per_second: number;
  health: {
    /** open only, oldest first */
    alerts: Alert[];
    decision_errors: number;
    outcomes: { learned: number; invalid: number; late: number; duplicate: number };
    last_outcome_at: string | null;
    last_learned_at: string | null;
    ledger_lag_ms: number | null;
  };
}

export interface ChangeActorMark {
  kind: "member" | "connection" | "qbrix";
  name: string | null;
  on_behalf_of: string | null;
  via: string | null;
}

export interface ChangePiece {
  kind: "actor" | "text" | "loop" | "metric";
  actor: ChangeActorMark | null;
  text: string | null;
  name: string | null;
}

/** what a safety pause recorded on its change */
export interface DecisionErrorEvidence {
  signal: "decision_errors";
  rate: number;
  errors: number;
  calls: number;
  window_start: string;
  window_end: string;
  reasons: Record<string, number>;
}

/** what an outcomes stopped alert recorded when it opened */
export interface OutcomesStoppedEvidence {
  signal: "outcomes_stopped";
  decisions_since_outcome: number;
  usual_decisions_per_outcome: number | null;
  last_outcome_at: string | null;
  silent_since: string;
  window_sec: number;
  checked_at: string;
}

/** what an outcomes not learned alert recorded when it opened */
export interface OutcomesNotLearnedEvidence {
  signal: "outcomes_not_learned";
  rate: number;
  not_learned: number;
  outcomes: number;
  reasons: Partial<Record<"late" | "duplicate" | "invalid", number>>;
  window_minutes: number;
  checked_at: string;
}

/** what a calls stopped alert recorded when it opened */
export interface CallsStoppedEvidence {
  signal: "calls_stopped";
  calls_same_hour_yesterday: number;
  silent_since: string;
  yesterday_hour_start: string;
  checked_at: string;
}

/** a state change, starting a cycle and resetting one: what the loop is now, and when calls see it */
export interface LoopServing {
  loop: Loop;
  serving_within_seconds: number;
}

export type ChangeStatus = "applied" | "undone" | "waiting" | "declined";

export interface ChangeWho {
  kind: string;
  user_id: string | null;
  name: string | null;
}

export interface ChangeDecision {
  answer: "approved" | "declined";
  who: ChangeWho;
  at: string | null;
  where: string | null;
  reason: string | null;
}

/** one row of GET /v1/changes */
export interface ChangeEntry {
  id: string;
  kind: string;
  verb: string;
  at: string | null;
  status: ChangeStatus;
  who: ChangeWho;
  via: { connection_id: string; client: string | null } | null;
  undoes_id: string | null;
  level: AutonomyLevel | null;
  asked_at: string | null;
  decision: ChangeDecision | null;
  reason: string | null;
  /** a note's own text; null for every other kind */
  note: string | null;
  evidence: DecisionErrorEvidence | { signal?: string } | null;
  request_id: string | null;
  target: { type: string; id: string; key: string | null; name: string | null };
  /** the target as it was, and as it is or would be: a waiting change's after is its preview */
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  pieces: ChangePiece[];
  diff: { field: string; before: string | null; after: string | null }[];
  undoable: boolean;
  not_undoable_reason: string | null;
  undone_by: { id: string; who: { kind: string; name: string | null }; at: string } | null;
  count: number;
  first_at: string | null;
  ids: string[];
}

/** one row of GET /v1/milestones: something a loop reached that isn't anyone's change */
export interface LoopMilestone {
  id: string;
  kind: string;
  at: string;
  first_at: string | null;
  count: number;
  loop: { id: string; key: string; name: string };
  cycle_id: string | null;
  source: string;
  pieces: { kind: "text" | "loop" | "option"; text: string | null; name: string | null }[];
  diff: { field: string; before: string | null; after: string | null }[];
}

/** a pull request or commit that names a loop: not a change, it never altered the loop. `at` is when it last moved */
export interface MentionEntry {
  type: "mention";
  id: string;
  kind: "pull_request" | "commit";
  repository: string;
  number: number | null;
  sha: string | null;
  title: string;
  /** a GitHub login, never a qbrix person */
  author: string;
  /** null for a commit */
  state: "open" | "merged" | "closed" | null;
  url: string;
  at: string;
  opened_at: string | null;
  merged_at: string | null;
  closed_at: string | null;
  merged_by: string | null;
}

export type HistoryEntry = (ChangeEntry & { type: "change" }) | MentionEntry;

/** GET /v1/loops/{loop}/history: changes, notes and mentions, newest first */
export interface LoopHistoryPage {
  entries: HistoryEntry[];
  next_cursor: string | null;
}

/** GET /v1/loops/{loop}/history/counts: all-time, under the who filter */
export interface HistoryCounts {
  all: number;
  changes: number;
  notes: number;
  github: number;
}

/** GET /v1/changes. limit counts changes, so a page can hold fewer rows */
export interface ChangePage {
  changes: ChangeEntry[];
  next_cursor: string | null;
}

/** GET /v1/changes/counts: the last seven days, under the list's filters */
export interface ChangeCounts {
  since: string;
  total: number;
  undone: number;
  who: { member: number; connection: number; qbrix: number };
  clients: { name: string; count: number }[];
}

/** how often a connection asked for a kind of change in the last 30 days, and how many applied */
export interface InboxAsked {
  kind: string;
  count: number;
  approved: number;
  since: string;
}

export type AlertSignal = "decision_errors" | "outcomes_stopped" | "outcomes_not_learned" | "calls_stopped";

export type AlertEvidence =
  | DecisionErrorEvidence
  | OutcomesStoppedEvidence
  | OutcomesNotLearnedEvidence
  | CallsStoppedEvidence;

/** GET /v1/alerts: a safety pause or a warning, open or ended */
export interface Alert {
  id: string;
  signal: AlertSignal;
  opened_at: string;
  resolved_at: string | null;
  resolution: "cleared" | "resumed" | "retired" | null;
  resolved_by: { kind: string; user_id: string | null; name: string | null } | null;
  loop: { id: string; key: string; name: string };
  cycle_id: string | null;
  evidence: AlertEvidence | null;
  pieces: { kind: "text" | "loop"; text: string | null; name: string | null }[];
}

export interface OpenAlert {
  signal: AlertSignal;
  opened_at: string;
}

export interface AlertList {
  alerts: Alert[];
}

export interface InboxItem {
  kind: "change" | "safety_pause" | "warning" | "launch";
  at: string;
  change: ChangeEntry | null;
  asked: InboxAsked | null;
  loop: { id: string; key: string; name: string } | null;
  alert: Alert | null;
  /** a launch suggestion's merged pull request */
  pull_request: MentionEntry | null;
  pieces: { kind: "text" | "loop"; text: string | null; name: string | null }[] | null;
}

/** GET /v1/inbox/count */
export interface InboxCount {
  waiting: number;
}

/** GET /v1/inbox: one person's inbox */
export interface Inbox {
  waiting: InboxItem[];
  notified: InboxItem[];
  alerts: InboxItem[];
  suggestions: InboxItem[];
  webhook: { configured: boolean };
}

export type WebhookDeliveryStatus = "pending" | "delivered" | "failing" | "gave_up" | "failed";

export interface WebhookDelivery {
  id: string;
  kind: "alert" | "test";
  /** the message's text: one line per alert, under a first line when there are several */
  summary: string;
  /** the loops a message carried, by name */
  loops?: string[];
  status: WebhookDeliveryStatus;
  attempts: number;
  results: { at: string; status_code?: number | null; error?: string | null }[];
  last_status_code?: number;
  last_error?: string;
  sent_by?: { id: string; name: string };
  created_at: string;
  delivered_at?: string;
}

/** GET /v1/webhook. `url` only when an admin reveals it, `secret` only in the answer that made it */
export interface Webhook {
  configured: boolean;
  url_masked?: string;
  url?: string;
  secret_hint?: string;
  secret?: string;
  created_by?: { id: string; name: string };
  created_at?: string;
  updated_at?: string;
  deliveries: WebhookDelivery[];
}

export interface Key {
  id: string;
  app: string;
  environment: string;
  created_by?: { id: string; name: string };
  created_at: string;
  rotated_at?: string;
}

export interface MintedKey extends Key {
  secret: string;
}

export interface GitHubRepository {
  full_name: string;
  mentions: number;
  last_mention: string | null;
}

/** GET /v1/github. `reachable` is null while nothing says either way; `repositories` is null when GitHub couldn't be asked */
export interface GitHub {
  connected: boolean;
  owner?: string;
  set_up_by?: { id: string; name: string };
  at?: string;
  repositories: GitHubRepository[] | null;
  reachable: boolean | null;
  reach_note?: string;
  manage_url?: string;
  /** admins only, while the app exists on GitHub but isn't installed */
  install_url?: string;
}

/** posted to GitHub as a browser form: `manifest`, as JSON, is its only field */
export interface GitHubConnect {
  form_action: string;
  manifest: Record<string, unknown>;
}

export interface GitHubDisconnected {
  app_settings_url: string;
}
