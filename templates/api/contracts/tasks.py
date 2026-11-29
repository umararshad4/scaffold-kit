from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

from app import task_store

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class TaskInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str = Field(min_length=1, max_length=120)
    done: bool = False


class Task(TaskInput):
    id: UUID


@router.get("", response_model=list[Task])
def list_tasks():
    return task_store.list_tasks()


@router.post("", status_code=201, response_model=Task)
def create_task(body: TaskInput):
    return task_store.create_task(body.title, body.done)


@router.put("/{task_id}", response_model=Task)
def update_task(task_id: UUID, body: TaskInput):
    updated = task_store.update_task(str(task_id), body.title, body.done)
    if updated is None:
        raise HTTPException(404, "Task not found")
    return updated


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: UUID):
    if not task_store.delete_task(str(task_id)):
        raise HTTPException(404, "Task not found")
    return Response(status_code=204)
