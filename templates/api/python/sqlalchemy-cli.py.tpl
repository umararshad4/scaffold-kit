import argparse
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.dialects.{{DIALECT}} import insert
from sqlalchemy.engine import {{ENGINE_IMPORT}}
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateTable

from {{SCHEMA}} import Example


def open_engine(command: str) -> Engine:
{{OPEN_ENGINE}}


def initialize(engine: Engine) -> None:
    table = Example.__table__
    with engine.begin() as connection:
{{LOCK}}
        connection.execute(CreateTable(table, if_not_exists=True))
        seed = insert(table).values(id="welcome", label="Hello from your database")
        connection.execute(seed.on_conflict_do_nothing(index_elements=["id"]))
    print("Initialized scaffold_kit_examples.")


def read_example(engine: Engine) -> None:
    with Session(engine) as session:
        example = session.get(Example, "welcome")
        if example is None:
            raise ValueError("Missing example")
        print(json.dumps({"id": example.id, "label": example.label}))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["init", "example"])
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    try:
        engine = open_engine(args.command)
        try:
            if args.command == "init":
                initialize(engine)
            else:
                read_example(engine)
        finally:
            engine.dispose()
        return 0
    except (SQLAlchemyError, OSError, ValueError):
        print("Database command failed. Check the API database connection, table, and permissions. Run init before example.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
