from pathlib import Path

from alembic import context
from dotenv import load_dotenv

from app.db import open_engine
from {{SCHEMA}} import Base

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def include_object(obj, name, type_, reflected, compare_to):
    # Limit autogeneration to models owned by this application.
    return not (type_ == "table" and reflected and compare_to is None)


engine = open_engine("migrate")
try:
    options = {
        "target_metadata": Base.metadata,
        "render_as_batch": engine.dialect.name == "sqlite",
        "include_object": include_object,
    }
    if context.is_offline_mode():
        context.configure(url=engine.url, literal_binds=True, **options)
        with context.begin_transaction():
            context.run_migrations()
    else:
        with engine.begin() as connection:
            if engine.dialect.name == "sqlite":
                connection.exec_driver_sql("BEGIN IMMEDIATE")
            else:
                connection.exec_driver_sql("SELECT pg_advisory_xact_lock(196314506, 1)")
            context.configure(connection=connection, **options)
            with context.begin_transaction():
                context.run_migrations()
finally:
    engine.dispose()
