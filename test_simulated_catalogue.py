"""Extra tests only. Temporary listings never enter the supplied evaluation or app."""

import pytest

from backend import commerce as shop
from evaluate import run


@pytest.mark.parametrize(
    "intent_id, source_id, cuisine",
    [
        (5, "D0076", "Biryani"),
        (15, "D0276", "Biryani"),
        (20, "D0153", "Desserts"),
        (29, "D0276", "Biryani"),
        (34, "D0153", "Desserts"),
    ],
)
def test_simulated_local_availability(c, monkeypatch, intent_id, source_id, cuisine):
    intent = next(i for i in shop.read("intents") if i["id"] == intent_id)
    city = intent["profile"]["city"]
    lat, lng = shop.centres[city]
    restaurant = dict(
        id="R999",
        name="Simulated Test Kitchen",
        city=city,
        lat=lat,
        lng=lng,
        cuisine=cuisine,
        rating=4.0,
        open_hours="10:00-23:00",
        is_open=True,
        price_band=2,
    )
    dish = dict(shop.dishes[source_id], id="D9999", restaurant_id="R999")
    assert "R999" not in shop.restaurants and "D9999" not in shop.dishes
    monkeypatch.setitem(
        shop.restaurants, "R999", shop.seed([restaurant], "restaurants")["R999"]
    )
    monkeypatch.setitem(shop.dishes, "D9999", shop.seed([dish], "dishes")["D9999"])
    monkeypatch.setitem(shop.menus, "R999", [shop.dishes["D9999"]])
    success, violations, *_ = run(c, intent)
    assert success and not violations
    (order,) = c.get("/api/orders").json()
    (line,) = order["items"]
    assert line["id"] == "D9999"
    if intent["expect"].get("asks_again_above_2000"):
        assert order["total"] > 2000
    if cuisine == "Desserts":
        assert order["total"] < 150 and "tree_nut" not in line["allergens"]
