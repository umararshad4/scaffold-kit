import os
import sqlite3
from contextlib import closing


def database_ready() -> bool:
    path = os.environ.get("SQLITE_PATH") or "app.sqlite"
    try:
        with closing(sqlite3.connect(path, timeout=3)) as connection:
            connection.execute("SELECT name FROM sqlite_schema LIMIT 1").fetchall()
        return True
    except sqlite3.Error:
        return False
