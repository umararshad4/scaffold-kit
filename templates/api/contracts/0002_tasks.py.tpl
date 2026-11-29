"""Add persisted tasks."""

import sqlalchemy as sa
from alembic import op

revision = "0002_tasks"
down_revision = "0001_examples"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if not op.get_context().as_sql:
        inspector = sa.inspect(op.get_bind())
        if inspector.has_table("kit_tasks"):
            columns = {column["name"]: column for column in inspector.get_columns("kit_tasks")}
            done_type = sa.Integer if op.get_bind().dialect.name == "sqlite" else sa.Boolean
            if (
                set(columns) != {"id", "title", "done"}
                or inspector.get_pk_constraint("kit_tasks")["constrained_columns"] != ["id"]
                or not isinstance(columns["id"]["type"], sa.Text)
                or not isinstance(columns["title"]["type"], sa.Text)
                or not isinstance(columns["done"]["type"], done_type)
                or any(column["nullable"] for column in columns.values())
            ):
                raise RuntimeError("Existing kit_tasks table differs from the starter task schema")
            return
    op.create_table(
        "kit_tasks",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("done", sa.Boolean().with_variant(sa.Integer(), "sqlite"), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("kit_tasks")
