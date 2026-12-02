
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from core.exceptions import AppException
from routers import auth, user, account, category, transaction
app = FastAPI()


@app.exception_handler(AppException)
async def app_exception_handler(request: Request, exc: AppException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message},
    )

app.include_router(auth.router)
app.include_router(user.router)
app.include_router(account.router)
app.include_router(category.router)
app.include_router(transaction.router)

web_directory = Path(__file__).resolve().parent / "UI" / "web"
app.mount("/app/assets", StaticFiles(directory=web_directory / "assets"), name="assets")


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/app")


@app.get("/app", include_in_schema=False)
def frontend():
    return FileResponse(web_directory / "index.html", headers={"Cache-Control": "no-cache"})
