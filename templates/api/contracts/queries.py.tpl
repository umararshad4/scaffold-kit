

def list_tasks():
    with connection() as db:
        return [dict(row) for row in db.execute("SELECT id, title, done FROM kit_tasks ORDER BY id")]


def create_task(title: str, done: bool):
    id = str(uuid4())
    with connection() as db:
        db.execute("INSERT INTO kit_tasks (id, title, done) VALUES ({{P}}, {{P}}, {{P}})", (id, title, done))
    return {"id": id, "title": title, "done": done}


def update_task(id: str, title: str, done: bool):
    with connection() as db:
        changed = db.execute("UPDATE kit_tasks SET title = {{P}}, done = {{P}} WHERE id = {{P}}", (title, done, id)).rowcount
    if changed:
        return {"id": id, "title": title, "done": done}


def delete_task(id: str):
    with connection() as db:
        return db.execute("DELETE FROM kit_tasks WHERE id = {{P}}", (id,)).rowcount > 0
