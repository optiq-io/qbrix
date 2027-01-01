"""add cycle controls

Revision ID: c9f4a7b1d3e5
Revises: b8e2f4a6c913
Create Date: 2027-01-01 00:00:00.000000

"""

from typing import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "c9f4a7b1d3e5"
down_revision: Union[str, None] = "b8e2f4a6c913"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cycles", sa.Column("controls", sa.JSON(), nullable=True))
    op.add_column(
        "cycles",
        sa.Column(
            "controls_open", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
    )
    op.create_index(
        "ix_cycles_controls_open",
        "cycles",
        ["controls_open"],
        postgresql_where=sa.text("controls_open"),
    )


def downgrade() -> None:
    op.drop_index("ix_cycles_controls_open", table_name="cycles")
    op.drop_column("cycles", "controls_open")
    op.drop_column("cycles", "controls")
