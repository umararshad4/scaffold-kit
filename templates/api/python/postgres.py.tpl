import os

import psycopg


def database_ready() -> bool:
    url = os.environ.get("DATABASE_URL")
    if not url:
        return False
    try:
        with psycopg.connect(url, connect_timeout=3) as connection:
            connection.execute("SET LOCAL statement_timeout = 3000")
            return connection.execute("SELECT 1").fetchone() == (1,)
    except psycopg.Error:
        return False
