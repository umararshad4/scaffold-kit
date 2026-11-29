from contextlib import contextmanager
from functools import lru_cache
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db import open_engine
from {{SCHEMA}} import TaskRecord


@lru_cache(maxsize=1)
def task_engine():
    return open_engine("tasks")


def close_connections():
    if task_engine.cache_info().currsize:
        task_engine().dispose()
        task_engine.cache_clear()


@contextmanager
def session_scope():
    try:
        with Session(task_engine()) as session, session.begin():
            yield session
    except (SQLAlchemyError, ValueError):
        raise HTTPException(503, "Task storage is unavailable. Check the database and apply the migrations.") from None


def list_tasks():
    with session_scope() as session:
        return [dict(row) for row in session.execute(
            select(TaskRecord.id, TaskRecord.title, TaskRecord.done).order_by(TaskRecord.id)
        ).mappings()]


def create_task(title: str, done: bool):
    values = {"id": str(uuid4()), "title": title, "done": done}
    with session_scope() as session:
        session.add(TaskRecord(**values))
    return values


def update_task(id: str, title: str, done: bool):
    with session_scope() as session:
        changed = session.execute(update(TaskRecord).where(TaskRecord.id == id).values(title=title, done=done)).rowcount
    if changed:
        return {"id": id, "title": title, "done": done}


def delete_task(id: str):
    with session_scope() as session:
        return session.execute(delete(TaskRecord).where(TaskRecord.id == id)).rowcount > 0
