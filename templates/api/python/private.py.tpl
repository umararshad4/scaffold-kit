import hashlib
import os
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

router = APIRouter(prefix="/api")
bearer = HTTPBearer(auto_error=False)


def digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


@router.get("/private")
def private(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> JSONResponse:
    expected = os.environ.get("APP_API_TOKEN")
    if expected and credentials and secrets.compare_digest(digest(credentials.credentials), digest(expected)):
        return JSONResponse({"status": "authorized"})
    return JSONResponse({"error": "unauthorized"}, status_code=401, headers={"WWW-Authenticate": "Bearer"})
