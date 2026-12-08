"""keep invites when their inviter is deleted

Revision ID: b3d7e1f4a962
Revises: 179d3f951c57
Create Date: 2026-12-08 21:00:00.000000

"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b3d7e1f4a962"
down_revision: Union[str, None] = "179d3f951c57"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint("invites_invited_by_fkey", "invites", type_="foreignkey")
    op.alter_column("invites", "invited_by", nullable=True)
    op.create_foreign_key(
        "invites_invited_by_fkey",
        "invites",
        "users",
        ["invited_by"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    # an invite whose inviter is gone could not exist before this revision:
    # deleting the inviter failed instead.
    op.execute("DELETE FROM invites WHERE invited_by IS NULL")

    op.drop_constraint("invites_invited_by_fkey", "invites", type_="foreignkey")
    op.alter_column("invites", "invited_by", nullable=False)
    op.create_foreign_key(
        "invites_invited_by_fkey", "invites", "users", ["invited_by"], ["id"]
    )
