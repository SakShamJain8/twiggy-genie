import pytest
from fastapi.testclient import TestClient
from backend import commerce as s
from backend.main import app


@pytest.fixture(scope="session")
def live_client(tmp_path_factory):
    import os

    os.environ["TWIGGY_DB"] = str(tmp_path_factory.mktemp("db") / "test.db")
    with TestClient(app) as client:
        yield client


@pytest.fixture
def c(monkeypatch, tmp_path, live_client):
    monkeypatch.setenv("TWIGGY_DB", str(tmp_path / "test.db"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setattr(s, "ist_minute", lambda: 19*60)
    s.init()
    monkeypatch.setenv("TWIGGY_ENABLE_EVAL", "1")
    token = live_client.post("/api/eval/token", json={}).json()["token"]
    live_client.headers["authorization"] = "Bearer " + token
    yield live_client
