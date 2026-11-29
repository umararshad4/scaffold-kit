import os
import sqlite3
from contextlib import closing, contextmanager
from uuid import uuid4

from fastapi import HTTPException


@contextmanager
def connection():
    try:
        with closing(sqlite3.connect(os.environ.get("SQLITE_PATH") or "app.sqlite")) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("CREATE TABLE IF NOT EXISTS kit_tasks (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, done INTEGER NOT NULL)")
            yield db
    except sqlite3.Error:
        raise HTTPException(503, "Task storage is unavailable") from None
