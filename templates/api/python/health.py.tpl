from fastapi import APIRouter
from fastapi.responses import JSONResponse
{{DB_IMPORT}}
router = APIRouter(prefix="/api")


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "framework": "fastapi"}


@router.get("/ready")
def ready() -> JSONResponse:
{{READY_RESPONSE}}
