"""drop learning from changes

Revision ID: c5e2a9d47b13
Revises: b3d7e1f4a962
Create Date: 2026-12-09 20:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c5e2a9d47b13"
down_revision: Union[str, None] = "b3d7e1f4a962"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("changes", "learning")


def downgrade() -> None:
    op.add_column("changes", sa.Column("learning", sa.JSON(), nullable=True))
