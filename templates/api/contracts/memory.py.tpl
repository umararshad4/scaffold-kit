from threading import Lock
from uuid import uuid4

rows = {}
lock = Lock()


def list_tasks():
    with lock:
        return list(rows.values())


def create_task(title: str, done: bool):
    id = str(uuid4())
    with lock:
        rows[id] = {"id": id, "title": title, "done": done}
        return rows[id]


def update_task(id: str, title: str, done: bool):
    with lock:
        if id in rows:
            rows[id] = {"id": id, "title": title, "done": done}
            return rows[id]


def delete_task(id: str):
    with lock:
        return rows.pop(id, None) is not None
