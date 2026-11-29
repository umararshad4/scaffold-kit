"""Create the scaffold example table."""

import sqlalchemy as sa
from alembic import op

revision = "0001_examples"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    if not op.get_context().as_sql:
        inspector = sa.inspect(op.get_bind())
        if inspector.has_table("scaffold_kit_examples"):
            columns = inspector.get_columns("scaffold_kit_examples")
            primary_key = inspector.get_pk_constraint("scaffold_kit_examples")
            if (
                {c["name"] for c in columns} != {"id", "label"}
                or any(c["nullable"] or not isinstance(c["type"], sa.Text) for c in columns)
                or primary_key["constrained_columns"] != ["id"]
            ):
                raise RuntimeError("Existing scaffold_kit_examples table differs from the starter migration baseline")
            return
    op.create_table(
        "scaffold_kit_examples",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("label", sa.Text(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("scaffold_kit_examples")
