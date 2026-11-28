{{ENV_IMPORT}}from fastapi import FastAPI, Request

from {{ROUTES}} import router{{PRIVATE_IMPORT}}
{{LOAD_ENV}}
app = FastAPI(title="{{NAME}} API")
app.include_router(router){{PRIVATE_REGISTER}}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response
