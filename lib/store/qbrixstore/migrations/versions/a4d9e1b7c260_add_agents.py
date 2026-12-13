"""add agents

Revision ID: a4d9e1b7c260
Revises: e7a3c1d5b820
Create Date: 2026-12-13 10:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a4d9e1b7c260"
down_revision: Union[str, None] = "e7a3c1d5b820"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "agents",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "tenant_id", sa.String(32), sa.ForeignKey("tenants.id"), nullable=False
        ),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.String(32), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_by_id", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "uq_agents_tenant_id_name",
        "agents",
        ["tenant_id", "name"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.create_table(
        "agent_events",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "tenant_id", sa.String(32), sa.ForeignKey("tenants.id"), nullable=False
        ),
        sa.Column(
            "agent_id", sa.String(32), sa.ForeignKey("agents.id"), nullable=False
        ),
        sa.Column("what", sa.String(32), nullable=False),
        sa.Column("by_user_id", sa.String(64), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("detail", sa.JSON(none_as_null=True), nullable=True),
    )
    op.create_index(
        "ix_agent_events_tenant_id_agent_id_at",
        "agent_events",
        ["tenant_id", "agent_id", "at"],
    )
    op.add_column("changes", sa.Column("agent_id", sa.String(32), nullable=True))


def downgrade() -> None:
    op.drop_column("changes", "agent_id")
    op.drop_index("ix_agent_events_tenant_id_agent_id_at", table_name="agent_events")
    op.drop_table("agent_events")
    op.drop_index("uq_agents_tenant_id_name", table_name="agents")
    op.drop_table("agents")
