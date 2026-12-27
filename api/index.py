"""Single ASGI entry point for Vercel's Python runtime."""

from fastapi import FastAPI

from backend.main import app as gateway
from backend.main import lifespan

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/", gateway)
