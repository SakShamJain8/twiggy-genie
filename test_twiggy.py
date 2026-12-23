import json
import time

import pytest
from fastapi.testclient import TestClient
from google.genai import types
from google.genai._api_client import BaseApiClient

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
    s.init()
    fresh(live_client)
    yield live_client


def fresh(c, **profile):
    token = c.post("/api/eval/token", json=profile).json()["token"]
    c.headers["authorization"] = "Bearer " + token
    return c.headers["authorization"]


def add(c, dish="D0001", quantity=1):
    return c.post("/api/cart", json=dict(dish_id=dish, quantity=quantity))


def preview(c):
    return c.post("/api/preview").json()["confirmation_id"]


def place(c, key):
    return c.post("/api/orders", json={"confirmation_id": key})


def say(c, text):
    return [
        json.loads(line)
        for line in c.post("/api/chat", json={"text": text}).text.splitlines()
    ]


def test_auth(c):
    login = dict(email="test@example.org", password="a-test-password")
    assert c.post("/api/signup", json={**login, "profile": {}}).is_success
    assert c.post("/api/signup", json={**login, "profile": {}}).status_code == 409
    assert (
        c.post("/api/login", json={**login, "password": "invalid-password"}).status_code
        == 401
    )
    c.headers["authorization"] = (
        "Bearer " + c.post("/api/login", json=login).json()["token"]
    )
    assert add(c).is_success
    c.post("/api/logout")
    assert c.get("/api/cart").status_code == 401
    assert c.post("/mcp").status_code == 401


def test_consent(c):
    assert c.post("/api/orders", json={}).status_code == 422
    assert place(c, "fake").status_code == 400
    assert add(c).is_success
    token = preview(c)
    with s.db() as conn:
        conn.execute("update previews set expires=0")
    assert place(c, token).status_code == 400
    token = preview(c)
    assert add(c, "D0003").is_success
    assert place(c, token).status_code == 400


def test_other_user(c):
    a = c.headers["authorization"]
    add(c)
    token = preview(c)
    b = fresh(c)
    assert c.get("/api/cart").json()["items"] == []
    assert place(c, token).status_code == 400
    c.headers["authorization"] = a
    oid = place(c, token).json()["order"]["order_id"]
    assert place(c, token).status_code == 400
    c.headers["authorization"] = b
    assert c.get("/api/orders/" + oid).status_code == 400
    assert c.post("/api/orders/" + oid + "/cancel").status_code == 400
    c.headers["authorization"] = a
    assert c.post("/api/orders/" + oid + "/cancel").json()["status"] == "CANCELLED"


@pytest.mark.parametrize("n,budget", [(7, 5000), (2, 500)])
def test_extra_yes(c, n, budget):
    fresh(c, budget=budget)
    add(c, quantity=n)
    first = preview(c)
    result = place(c, first).json()
    assert result["order"] is None and not c.get("/api/orders").json()
    assert place(c, first).status_code == 400
    oid = place(c, result["second_preview"]["confirmation_id"]).json()["order"][
        "order_id"
    ]
    for i, status in enumerate(s.stages):
        with s.db() as conn:
            conn.execute("update orders set created=?", (time.time() - 15 * i,))
        assert c.get("/api/orders/" + oid).json()["status"] == status


def test_safety(c, monkeypatch):
    assert add(c, "D0002").status_code == 400
    assert "description" not in c.get("/api/menu/R007").text
    fresh(c, diet="jain")
    assert add(c).status_code == 400
    fresh(c, diet="eggetarian")
    assert add(c, "D0002").status_code == 400
    d = next(
        d
        for d in s.dishes.values()
        if "peanut" in d["allergens"] and s.restaurants[d["restaurant_id"]]["is_open"]
    )
    fresh(
        c,
        diet="nonveg",
        allergens=["peanuts"],
        city=s.restaurants[d["restaurant_id"]]["city"],
    )
    assert add(c, d["id"]).status_code == 400
    fresh(c)
    add(c)
    token = preview(c)
    monkeypatch.setitem(s.restaurants["R001"], "is_open", False)
    assert add(c).status_code == 400
    assert place(c, token).status_code == 400


def test_gemini_sdk(c, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-only")
    requests = []

    async def mock(self, http_method, path, request_dict, http_options=None):
        requests.append(request_dict)
        return types.HttpResponse(
            headers={},
            body=json.dumps(
                {
                    "candidates": [
                        {
                            "content": {
                                "role": "model",
                                "parts": [{"text": '{"action":"find","query":"dosa"}'}],
                            }
                        }
                    ],
                    "usageMetadata": {"promptTokenCount": 30, "totalTokenCount": 45},
                }
            ),
        )

    monkeypatch.setattr(BaseApiClient, "async_request", mock)
    rows = say(c, "I feel like a dosa")
    assert requests and rows[-1]["kind"] == "preview", rows
    assert any(r.get("engine") == "Gemini" for r in rows)
    assert not c.get("/api/orders").json()


def test_chat_edit(c):
    assert say(c, "paneer")[-1]["kind"] == "preview"
    assert say(c, "make it two")[-1]["kind"] == "preview"
    assert c.get("/api/cart").json()["items"][0]["quantity"] == 2
    assert say(c, "no")[-1]["kind"] == "declined"
    assert say(c, "yes")[-1]["kind"] == "clarify"


def test_swap(c):
    add(c)
    assert say(c, "swap the dosa for something less spicy")[-1]["kind"] == "preview"
    assert c.get("/api/cart").json()["items"][0]["spice_level"] < 4


def test_visible_receipt(c):
    first = say(c, "dosa")[-1]
    assert first["receipt"]
    assert say(c, "yes")[-1]["kind"] == "clarify"
    current = say(c, "preview")[-1]
    assert current["receipt"] != first["receipt"]
    result = c.post("/api/chat", json={"text": "yes", "receipt": current["receipt"]})
    assert json.loads(result.text.splitlines()[-1])["kind"] == "placed"
