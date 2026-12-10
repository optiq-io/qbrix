"""drop per-user key columns

Revision ID: e7a3c1d5b820
Revises: c5e2a9d47b13
Create Date: 2026-12-09 23:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e7a3c1d5b820"
down_revision: Union[str, None] = "c5e2a9d47b13"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("ix_api_keys_user_id_is_active", table_name="api_keys")
    op.drop_constraint("api_keys_user_id_fkey", "api_keys", type_="foreignkey")
    op.drop_column("api_keys", "user_id")
    op.drop_column("api_keys", "scopes")


def downgrade() -> None:
    op.add_column(
        "api_keys",
        sa.Column("scopes", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column("api_keys", sa.Column("user_id", sa.String(32), nullable=True))
    op.create_foreign_key(
        "api_keys_user_id_fkey",
        "api_keys",
        "users",
        ["user_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_api_keys_user_id_is_active", "api_keys", ["user_id", "is_active"]
    )
