import os
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import psycopg
from dotenv import load_dotenv
from fastapi import HTTPException
from psycopg.rows import dict_row


@contextmanager
def connection():
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise HTTPException(503, "Set DATABASE_URL for task storage")
    try:
        with psycopg.connect(url, connect_timeout=5, row_factory=dict_row) as db:
            db.execute("SET LOCAL statement_timeout = 10000")
            yield db
    except psycopg.Error:
        raise HTTPException(503, "Task storage is unavailable. Check the database and run the table initializer.") from None


def initialize():
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    with connection() as db:
        db.execute("SELECT pg_advisory_xact_lock(196314506, 2)")
        db.execute("CREATE TABLE IF NOT EXISTS kit_tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, done BOOLEAN NOT NULL)")


if __name__ == "__main__":
    initialize()
    print("Task table ready.")
