from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from dotenv import load_dotenv
from fastapi import FastAPI

load_dotenv(".env.local")

from app.api import router
from app.attachments import STORAGE_PATH
from app.database import create_tables


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    create_tables()
    STORAGE_PATH.mkdir(parents=True, exist_ok=True)
    yield


app = FastAPI(
    title="DSA Exit Process Service",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url=None,
    lifespan=lifespan,
)
app.include_router(router)


@app.get("/healthz")
def health() -> dict[str, str]:
    return {"status": "ok"}
