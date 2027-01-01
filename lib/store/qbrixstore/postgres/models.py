from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import String, Boolean, Float, Integer, ForeignKey, JSON, DateTime
from sqlalchemy import BigInteger
from sqlalchemy import Text
from sqlalchemy import Index, UniqueConstraint
from sqlalchemy import text
from sqlalchemy import false
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Tenant(Base):
    __tablename__ = "tenants"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    slug: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    plan_tier: Mapped[str] = mapped_column(String(32), nullable=False, default="free")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    users: Mapped[list["User"]] = relationship(
        "User", back_populates="tenant", cascade="all, delete-orphan"
    )
    stripe_customer: Mapped["StripeCustomer | None"] = relationship(
        "StripeCustomer",
        back_populates="tenant",
        uselist=False,
        cascade="all, delete-orphan",
    )
    subscription: Mapped["Subscription | None"] = relationship(
        "Subscription",
        back_populates="tenant",
        uselist=False,
        cascade="all, delete-orphan",
    )
    invoices: Mapped[list["Invoice"]] = relationship(
        "Invoice", back_populates="tenant", cascade="all, delete-orphan"
    )
    invites: Mapped[list["Invite"]] = relationship(
        "Invite", back_populates="tenant", cascade="all, delete-orphan"
    )
    changes: Mapped[list["Change"]] = relationship(
        "Change", back_populates="tenant", cascade="all, delete-orphan"
    )
    metrics: Mapped[list["Metric"]] = relationship(
        "Metric", back_populates="tenant", cascade="all, delete-orphan"
    )
    loops: Mapped[list["Loop"]] = relationship(
        "Loop", back_populates="tenant", cascade="all, delete-orphan"
    )
    connections: Mapped[list["Connection"]] = relationship(
        "Connection", back_populates="tenant", cascade="all, delete-orphan"
    )
    api_keys: Mapped[list["APIKey"]] = relationship(
        "APIKey", back_populates="tenant", cascade="all, delete-orphan"
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, index=True
    )
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="member")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    token_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="users")


class APIKey(Base):
    __tablename__ = "api_keys"
    __table_args__ = (
        Index("ix_api_keys_tenant_id_is_active", "tenant_id", "is_active"),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    created_by_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    app: Mapped[str] = mapped_column(String(255), nullable=False)
    environment: Mapped[str] = mapped_column(String(64), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(
        String(255), nullable=False, default="Default API Key"
    )
    rate_limit_per_minute: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1000
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    rotated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="api_keys")


class Invite(Base):
    __tablename__ = "invites"
    __table_args__ = (
        # equality columns first, range last: serves the pending-invite count on
        # every seat check and the per-email pending lookup. tenant_id alone is
        # covered by the leading column.
        Index(
            "ix_invites_tenant_id_status_expires_at",
            "tenant_id",
            "status",
            "expires_at",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="member")
    token: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    invited_by: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="invites")
    inviter: Mapped["User | None"] = relationship("User", foreign_keys=[invited_by])


class StripeCustomer(Base):
    __tablename__ = "stripe_customers"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, unique=True
    )
    stripe_customer_id: Mapped[str] = mapped_column(
        String(255), nullable=False, unique=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="stripe_customer")


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, unique=True
    )
    stripe_subscription_id: Mapped[str] = mapped_column(
        String(255), nullable=False, unique=True
    )
    stripe_customer_id: Mapped[str] = mapped_column(String(255), nullable=False)
    plan_tier: Mapped[str] = mapped_column(String(32), nullable=False, default="free")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    current_period_start: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    current_period_end: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, default=False)
    canceled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="subscription")


class Invoice(Base):
    __tablename__ = "invoices"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, index=True
    )
    stripe_invoice_id: Mapped[str] = mapped_column(
        String(255), nullable=False, unique=True
    )
    stripe_subscription_id: Mapped[str] = mapped_column(String(255), nullable=False)
    amount_due: Mapped[int] = mapped_column(Integer, nullable=False)
    amount_paid: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="usd")
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    invoice_pdf: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="invoices")


class Change(Base):
    """one write by one actor: what it touched, before and after, and what the
    target had learned at that moment."""

    __tablename__ = "changes"
    __table_args__ = (
        # an object's history, newest first
        Index(
            "ix_changes_tenant_id_target_created_at",
            "tenant_id",
            "target_type",
            "target_id",
            "created_at",
        ),
        # the workspace's changes, newest first
        Index("ix_changes_tenant_id_created_at", "tenant_id", "created_at", "id"),
        # one change of a kind waits on a target at a time
        Index(
            "uq_changes_waiting",
            "tenant_id",
            "target_type",
            "target_id",
            "kind",
            unique=True,
            postgresql_where=text("status = 'waiting'"),
            sqlite_where=text("status = 'waiting'"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str] = mapped_column(String(32), nullable=False)
    # no foreign key: history outlives the user who made it
    actor_kind: Mapped[str] = mapped_column(String(16), nullable=False)
    actor_user_id: Mapped[str] = mapped_column(String(64), nullable=False)
    connection_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    client_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    api_key_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence: Mapped[dict | None] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    before: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    after: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    # applied, undone, waiting (asked first, not applied) or declined
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="applied")
    undoes_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("changes.id"), nullable=True
    )
    # no foreign key: history outlives everything, and agents are never deleted
    agent_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    level: Mapped[str | None] = mapped_column(String(8), nullable=True)
    proposal: Mapped[dict | None] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    asked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_in: Mapped[str | None] = mapped_column(String(128), nullable=True)
    decision_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="changes")


class Agent(Base):
    """a named actor with one owner, who is a member of the workspace. it
    acts with its owner's role. removing it sets removed_at and keeps the row,
    so history keeps its name."""

    __tablename__ = "agents"
    __table_args__ = (
        Index(
            "uq_agents_tenant_id_name",
            "tenant_id",
            "name",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
            sqlite_where=text("removed_at IS NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    # no foreign key: the owner may delete their account, and the agent then
    # stops until an admin gives it a new owner
    owner_id: Mapped[str] = mapped_column(String(32), nullable=False)
    created_by_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    removed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class AgentEvent(Base):
    """what an admin did to an agent, and when: the settings record. not a
    change, and not undoable."""

    __tablename__ = "agent_events"
    __table_args__ = (
        Index("ix_agent_events_tenant_id_agent_id_at", "tenant_id", "agent_id", "at"),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    agent_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("agents.id"), nullable=False
    )
    # created, renamed, described, owner_changed or removed
    what: Mapped[str] = mapped_column(String(32), nullable=False)
    by_user_id: Mapped[str] = mapped_column(String(64), nullable=False)
    at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    detail: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)


class Alert(Base):
    """a loop qbrix found unhealthy: a safety pause or a warning, from when it
    opened until it ended, and how it ended. not a change: a warning alters
    nothing, and an alert has no undo."""

    __tablename__ = "alerts"
    __table_args__ = (
        Index("ix_alerts_tenant_id_opened_at", "tenant_id", "opened_at", "id"),
        Index("ix_alerts_tenant_id_resolved_at", "tenant_id", "resolved_at"),
        # one open alert per loop and signal, however many passes race to open it
        Index(
            "uq_alerts_open",
            "loop_id",
            "signal",
            unique=True,
            postgresql_where=text("resolved_at IS NULL"),
            sqlite_where=text("resolved_at IS NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    loop_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("loops.id", ondelete="CASCADE"), nullable=False
    )
    cycle_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    signal: Mapped[str] = mapped_column(String(32), nullable=False)
    evidence: Mapped[dict] = mapped_column(JSON, nullable=False)
    opened_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    clear_since: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # cleared, resumed or retired
    resolution: Mapped[str | None] = mapped_column(String(16), nullable=True)
    resolved_kind: Mapped[str | None] = mapped_column(String(16), nullable=True)
    resolved_user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)


class Metric(Base):
    """what a loop improves. its type and range are fixed; what it means and
    how long a decision waits for it are versioned."""

    __tablename__ = "metrics"
    __table_args__ = (
        UniqueConstraint("tenant_id", "name", name="uq_metric_tenant_name"),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    type: Mapped[str] = mapped_column(String(16), nullable=False)
    score_lo: Mapped[float | None] = mapped_column(Float, nullable=True)
    score_hi: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_by: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="metrics")
    versions: Mapped[list["MetricVersion"]] = relationship(
        "MetricVersion",
        back_populates="metric",
        cascade="all, delete-orphan",
        order_by=lambda: [MetricVersion.major, MetricVersion.minor],
    )


class MetricVersion(Base):
    """one version of a metric. the newest is current, and a decision is
    sealed by the version it was opened under. only a reworded semantic, the
    same meaning in other words, changes the newest in place."""

    __tablename__ = "metric_versions"
    __table_args__ = (
        UniqueConstraint(
            "metric_id", "major", "minor", name="uq_metric_version_number"
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    metric_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("metrics.id", ondelete="CASCADE"), nullable=False
    )
    major: Mapped[int] = mapped_column(Integer, nullable=False)
    minor: Mapped[int] = mapped_column(Integer, nullable=False)
    semantic: Mapped[str] = mapped_column(Text, nullable=False)
    window_sec: Mapped[int] = mapped_column(Integer, nullable=False)
    created_by: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    metric: Mapped["Metric"] = relationship("Metric", back_populates="versions")


class Loop(Base):
    """a place in the product where qbrix decides on every request. the key is
    what code calls; it locks when the loop is launched. the current cycle is
    the highest-numbered one. live_since is when it last went live, at launch
    or resume. committed_key is the option a committed loop serves everyone,
    set only while it is committed."""

    __tablename__ = "loops"
    __table_args__ = (UniqueConstraint("tenant_id", "key", name="uq_loop_tenant_key"),)

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    key: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    purpose: Mapped[str] = mapped_column(Text, nullable=False, default="")
    metric_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("metrics.id"), nullable=False, index=True
    )
    engine: Mapped[str] = mapped_column(String(32), nullable=False)
    state: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    paused_from: Mapped[str | None] = mapped_column(String(16), nullable=True)
    committed_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    live_since: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    owner_user_id: Mapped[str] = mapped_column(String(64), nullable=False)
    fallback_key: Mapped[str] = mapped_column(String(64), nullable=False)
    delivery: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    context_schema: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="loops")
    metric: Mapped["Metric"] = relationship("Metric")
    options: Mapped[list["LoopOption"]] = relationship(
        "LoopOption",
        back_populates="loop",
        cascade="all, delete-orphan",
        order_by=lambda: LoopOption.position,
    )
    cycles: Mapped[list["Cycle"]] = relationship(
        "Cycle",
        back_populates="loop",
        cascade="all, delete-orphan",
        order_by=lambda: Cycle.number,
    )


class LoopOption(Base):
    """one thing a loop can serve, with the config the app renders it from."""

    __tablename__ = "loop_options"
    __table_args__ = (UniqueConstraint("loop_id", "key", name="uq_loop_option_key"),)

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    loop_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("loops.id", ondelete="CASCADE"), nullable=False
    )
    key: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    loop: Mapped["Loop"] = relationship("Loop", back_populates="options")


class Cycle(Base):
    """a version of a loop's options, engine and learning. its id is the id
    the learning path serves and trains it under. context_schema is set only
    when the cycle's engine learns from context, and never changes after."""

    __tablename__ = "cycles"
    __table_args__ = (
        UniqueConstraint("loop_id", "number", name="uq_cycle_number"),
        Index(
            "ix_cycles_controls_open",
            "controls_open",
            postgresql_where=text("controls_open"),
            sqlite_where=text("controls_open"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    loop_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("loops.id", ondelete="CASCADE"), nullable=False
    )
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    engine: Mapped[str] = mapped_column(String(32), nullable=False)
    engine_version: Mapped[str] = mapped_column(String(16), nullable=False)
    metric_version_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("metric_versions.id"), nullable=False
    )
    options: Mapped[list] = mapped_column(JSON, nullable=False)
    context_schema: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # what the cycle was started with beyond its options and engine, and when
    # each part ended; controls_open while some part still has to end
    controls: Mapped[dict | None] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    controls_open: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    ended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    loop: Mapped["Loop"] = relationship("Loop", back_populates="cycles")
    metric_version: Mapped["MetricVersion"] = relationship("MetricVersion")


class Pin(Base):
    """a loop or metric a person keeps in their sidebar. ref is the target's id,
    in the table kind names, so a deleted target leaves a row nothing lists."""

    __tablename__ = "pins"
    __table_args__ = (
        UniqueConstraint("user_id", "kind", "ref", name="uq_pin_user_kind_ref"),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, index=True
    )
    user_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    ref: Mapped[str] = mapped_column(String(32), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class OAuthClient(Base):
    """a client that registered itself (dynamic client registration). a client
    identified by a metadata document url is never stored."""

    __tablename__ = "oauth_clients"

    client_id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: uuid4().hex
    )
    client_metadata: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Connection(Base):
    """a client acting for one person. client_identity is what makes two
    sign-ins the same client: the metadata document url, or for a registered
    client the client_id this server gave it. client_id is what it last signed
    in with, which its refresh tokens are bound to."""

    __tablename__ = "connections"
    __table_args__ = (
        Index(
            "uq_connections_user_client_active",
            "user_id",
            "client_identity",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
            sqlite_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, index=True
    )
    user_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    client_identity: Mapped[str] = mapped_column(String(512), nullable=False)
    client_id: Mapped[str] = mapped_column(String(512), nullable=False)
    client_name: Mapped[str] = mapped_column(String(128), nullable=False)
    client_uri: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="connections")
    user: Mapped["User"] = relationship("User")
    tokens: Mapped[list["ConnectionToken"]] = relationship(
        "ConnectionToken",
        back_populates="connection",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    levels: Mapped[list["ConnectionLevel"]] = relationship(
        "ConnectionLevel", lazy="selectin", viewonly=True
    )


class ConnectionLevel(Base):
    """a connection's level for one kind of change, kept only where its person
    moved it off the default."""

    __tablename__ = "connection_levels"

    connection_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("connections.id", ondelete="CASCADE"),
        primary_key=True,
    )
    kind: Mapped[str] = mapped_column(String(64), primary_key=True)
    level: Mapped[str] = mapped_column(String(16), nullable=False)


class ConnectionToken(Base):
    """an access or refresh token of a connection, stored as its sha-256 only.
    used_at marks a refresh token already exchanged; presenting it again
    revokes the connection."""

    __tablename__ = "connection_tokens"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    connection_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("connections.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    resource: Mapped[str] = mapped_column(String(512), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    connection: Mapped["Connection"] = relationship(
        "Connection", back_populates="tokens"
    )


class Webhook(Base):
    """the workspace's one webhook. its signing secret is kept sealed, never
    hashed, because every delivery signs with it."""

    __tablename__ = "webhooks"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, unique=True
    )
    url: Mapped[str] = mapped_column(String(2048), nullable=False)
    secret_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    secret_hint: Mapped[str] = mapped_column(String(4), nullable=False)
    created_by: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class WebhookDelivery(Base):
    """one message to the workspace webhook and every attempt to deliver it."""

    __tablename__ = "webhook_deliveries"
    __table_args__ = (
        Index("ix_webhook_deliveries_tenant_id_created_at", "tenant_id", "created_at"),
        Index(
            "ix_webhook_deliveries_unfinished",
            "tenant_id",
            "created_at",
            postgresql_where=text("status IN ('pending', 'failing')"),
            sqlite_where=text("status IN ('pending', 'failing')"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    # alert or test
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    results: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    last_status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    next_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    first_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    sent_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class AlertNotice(Base):
    """an alert opening or ending, waiting to go to the workspace webhook.
    written in the alert's own transaction, and claimed by the delivery that
    carries it."""

    __tablename__ = "alert_notices"
    __table_args__ = (
        Index(
            "ix_alert_notices_unsent",
            "tenant_id",
            "created_at",
            postgresql_where=text("delivery_id IS NULL"),
            sqlite_where=text("delivery_id IS NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    alert_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False
    )
    # opened or recovered
    event: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    delivery_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("webhook_deliveries.id", ondelete="CASCADE"),
        nullable=True,
    )


class GitHubApp(Base):
    """the workspace's own GitHub App, which it created through GitHub's
    manifest flow. its private key and webhook secret are kept sealed, because
    qbrix signs with the one and verifies GitHub's events with the other."""

    __tablename__ = "github_apps"

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False, unique=True
    )
    app_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    slug: Mapped[str] = mapped_column(String(64), nullable=False)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False)
    owner: Mapped[str] = mapped_column(String(64), nullable=False)
    owner_type: Mapped[str] = mapped_column(String(16), nullable=False)
    private_key_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    webhook_secret_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    events_token: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    installation_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    installed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_event_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Mention(Base):
    """a pull request or commit that names a loop, as the loop's history reads
    it. a pull request's entry follows its state; nothing about it is code."""

    __tablename__ = "github_mentions"
    __table_args__ = (
        UniqueConstraint(
            "loop_id", "repository", "kind", "ref", name="uq_github_mention"
        ),
        # a loop's history, newest first
        Index("ix_github_mentions_loop_at", "tenant_id", "loop_id", "at", "id"),
        Index("ix_github_mentions_repository", "tenant_id", "repository"),
    )

    id: Mapped[str] = mapped_column(
        String(32), primary_key=True, default=lambda: uuid4().hex
    )
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    # no foreign key: history outlives the loop it was about
    loop_id: Mapped[str] = mapped_column(String(32), nullable=False)
    repository: Mapped[str] = mapped_column(String(140), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    ref: Mapped[str] = mapped_column(String(64), nullable=False)
    number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    author: Mapped[str] = mapped_column(String(255), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str | None] = mapped_column(String(16), nullable=True)
    opened_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    merged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    closed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    merged_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class GitHubDelivery(Base):
    """a github event already taken, by its delivery id, so a redelivery
    changes nothing."""

    __tablename__ = "github_deliveries"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tenants.id"), nullable=False
    )
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
