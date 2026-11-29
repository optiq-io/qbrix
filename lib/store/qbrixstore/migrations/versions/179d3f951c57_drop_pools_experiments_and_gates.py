"""drop pools, arms, experiments and feature_gates

Revision ID: 179d3f951c57
Revises: c5f1a8e3d742
Create Date: 2026-11-29 01:30:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "179d3f951c57"
down_revision: Union[str, None] = "c5f1a8e3d742"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # dropped in the same release that stops writing them: no install has
    # rows here, so there is no rolling-upgrade writer to outlast.
    op.execute(
        "DELETE FROM changes WHERE target_type IN ('experiment', 'pool', 'gate')"
    )
    op.drop_table("feature_gates")
    op.drop_table("experiments")
    op.drop_table("arms")
    op.drop_table("pools")


def downgrade() -> None:
    # the tables come back empty; neither their rows nor their changes are
    # recoverable.
    op.create_table(
        "pools",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("tenant_id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "name", name="uq_pool_tenant_name"),
    )
    op.create_table(
        "arms",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("pool_id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("index", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("metadata", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["pool_id"], ["pools.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_arms_pool_id", "arms", ["pool_id"])
    op.create_table(
        "experiments",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("tenant_id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("pool_id", sa.String(length=32), nullable=False),
        sa.Column("policy", sa.String(length=64), nullable=False),
        sa.Column("policy_params", sa.JSON(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("meta_experiment_id", sa.String(length=32), nullable=True),
        sa.ForeignKeyConstraint(["meta_experiment_id"], ["experiments.id"]),
        sa.ForeignKeyConstraint(["pool_id"], ["pools.id"]),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "name", name="uq_experiment_tenant_name"),
    )
    op.create_index("ix_experiments_pool_id", "experiments", ["pool_id"])
    op.create_index(
        "ix_experiments_meta_experiment_id", "experiments", ["meta_experiment_id"]
    )
    op.create_index(
        "ix_experiments_tenant_id_enabled", "experiments", ["tenant_id", "enabled"]
    )
    op.create_table(
        "feature_gates",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("experiment_id", sa.String(length=32), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("rollout_percentage", sa.Float(), nullable=False),
        sa.Column("default_arm_id", sa.String(length=32), nullable=True),
        sa.Column("schedule_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("schedule_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("active_hours_start", sa.Time(), nullable=True),
        sa.Column("active_hours_end", sa.Time(), nullable=True),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("rules", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["default_arm_id"], ["arms.id"]),
        sa.ForeignKeyConstraint(["experiment_id"], ["experiments.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("experiment_id"),
    )
    op.create_index(
        "ix_feature_gates_default_arm_id", "feature_gates", ["default_arm_id"]
    )
