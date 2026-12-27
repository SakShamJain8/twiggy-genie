import hashlib
import json
import math
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from typing import Literal

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, Field, model_validator

from dotenv import load_dotenv
from .guardrails import suspicious, catalogue_label

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env", interpolate=False)
DATASET = ROOT / os.getenv("TWIGGY_DATASET_DIR", "dataset")


def read(name):
    return json.loads((DATASET / f"{name}.json").read_text(encoding="utf8"))


def seed(rows, kind):
    # Discard every free-form field, including descriptions and unexpected notes.
    is_restaurant = kind == "restaurants"
    keys = (
        "id name city cuisine lat lng rating open_hours is_open price_band"
        if is_restaurant
        else "id restaurant_id name veg_type jain_friendly spice_level allergens price prep_minutes rating"
    ).split()
    output = {}
    for raw in rows:
        row = {key: raw[key] for key in keys}
        if not re.fullmatch(
            r"R\d{3}" if is_restaurant else r"D\d{4}", row["id"]
        ) or not catalogue_label(row["name"]):
            raise ValueError("Invalid catalogue identifier or label")
        if is_restaurant:
            if not all(
                catalogue_label(row[k]) for k in ("city", "cuisine")
            ) or not re.fullmatch(r"\d\d:\d\d-\d\d:\d\d", row["open_hours"]):
                raise ValueError("Invalid restaurant metadata")
        elif (
            not re.fullmatch(r"R\d{3}", row["restaurant_id"])
            or row["veg_type"] not in {"veg", "egg", "nonveg"}
            or not set(row["allergens"]).issubset(known)
        ):
            raise ValueError("Invalid dish metadata")
        output[row["id"]] = row
    return output


known = {"egg", "dairy", "gluten", "tree_nut", "soy", "shellfish", "peanut"}
restaurants = seed(read("restaurants"), "restaurants")
dishes = seed(read("dishes"), "dishes")
menus = {
    r: [d for d in dishes.values() if d["restaurant_id"] == r] for r in restaurants
}
centres = {
    "Bengaluru": (12.9716, 77.5946),
    "Hyderabad": (17.385, 78.487),
    "Delhi": (28.614, 77.209),
    "Chennai": (13.083, 80.271),
    "Pune": (18.52, 73.857),
    "Mumbai": (19.076, 72.878),
}
Diet = Literal["veg", "nonveg", "eggetarian", "jain"]


def normalize(items):
    out = set()
    for a in items:
        a = a.strip().lower().replace(" ", "_").replace("-", "_").removesuffix("s")
        a = {
            "milk": "dairy",
            "wheat": "gluten",
            "soya": "soy",
            "groundnut": "peanut",
            "treenut": "tree_nut",
            "almond": "tree_nut",
            "cashew": "tree_nut",
            "pistachio": "tree_nut",
            "walnut": "tree_nut",
            "hazelnut": "tree_nut",
            "shrimp": "shellfish",
            "crab": "shellfish",
            "prawn": "shellfish",
        }.get(a, a)
        if a == "nut":
            out.update(["peanut", "tree_nut"])
        elif a in known:
            out.add(a)
        else:
            raise ValueError(
                "Unsupported allergen. Available labels are " + ", ".join(sorted(known))
            )
    return sorted(out)


class DeliveryAddress(BaseModel):
    city: str = "Bengaluru"
    address: str = Field("City centre", min_length=1, max_length=240)
    building: str = Field("", max_length=60)
    floor: str = Field("", max_length=24)
    street: str = Field("", max_length=72)
    area: str = Field("", max_length=60)
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)

    @model_validator(mode="after")
    def check(self):
        self.building, self.floor, self.street, self.area = (
            value.strip()
            for value in (self.building, self.floor, self.street, self.area)
        )
        if any((self.building, self.floor, self.street, self.area)):
            floor = self.floor
            if floor and "floor" not in floor.lower():
                floor = f"Floor {floor}"
            self.address = ", ".join(
                filter(None, (self.building, floor, self.street, self.area))
            )
        if suspicious(self.address) or len(self.address.splitlines()) > 1:
            raise ValueError(
                "Enter a single-line delivery address without commands or links."
            )
        self.city = self.city.strip().title()
        if self.city not in centres or (self.lat is None) != (self.lng is None):
            raise ValueError(
                "Choose a supported city and supply both coordinates or neither."
            )
        return self


class Profile(DeliveryAddress):
    diet: Diet = "veg"
    allergens: list[str] = []
    budget: int = Field(500, gt=0, le=100000)
    phone: str = Field("", max_length=24)
    primary_address: DeliveryAddress | None = None
    secondary_address: DeliveryAddress | None = None
    active_address: Literal["primary", "secondary"] = "primary"

    @model_validator(mode="after")
    def select_delivery_address(self):
        self.phone = re.sub(r"[\s()-]", "", self.phone)
        if self.phone and not re.fullmatch(r"(?:\+91|91)?[0-9]{10}", self.phone):
            raise ValueError(
                "Enter a 10-digit phone number, optionally prefixed by +91."
            )
        if self.primary_address is None:
            # Retain existing profiles and the flat evaluation-token contract.
            self.primary_address = DeliveryAddress.model_validate(
                {key: getattr(self, key) for key in DeliveryAddress.model_fields}
            )
        active = (
            self.secondary_address
            if self.active_address == "secondary"
            else self.primary_address
        )
        if active is None:
            raise ValueError("Add a secondary address before choosing it for delivery.")
        # Never trust a separate top-level city over the delivery address.
        for key in DeliveryAddress.model_fields:
            setattr(self, key, getattr(active, key))
        self.allergens = normalize(self.allergens)
        return self


user = ContextVar("user")


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def postgres_url():
    if os.getenv("TWIGGY_DB") and not os.getenv("VERCEL"):
        return None
    url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
    if not url and os.getenv("VERCEL"):
        raise RuntimeError("Connect a PostgreSQL database before serving Twiggy.")
    return url


class Postgres:
    def __init__(self, conn):
        self.conn = conn

    def execute(self, sql, params=()):
        # Only internal query templates are translated. Values stay parameterized.
        return self.conn.execute(sql.replace("?", "%s"), params)


@contextmanager
def db():
    url = postgres_url()
    if url:
        import psycopg
        from psycopg.rows import dict_row

        with psycopg.connect(
            url, row_factory=dict_row, prepare_threshold=None, connect_timeout=10
        ) as conn:
            c = Postgres(conn)
            if user.get(None) is not None:
                # Serialize writes and proof consumption across function instances.
                c.execute("select id from users where id=? for update", (user.get(),))
            yield c
        return
    conn = sqlite3.connect(os.getenv("TWIGGY_DB", "twiggy.db"), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("pragma foreign_keys=on")
    try:
        with conn:
            conn.execute("begin immediate")
            yield conn
    finally:
        conn.close()


def init():
    with db() as c:
        schema = """
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,password TEXT,profile TEXT NOT NULL,cart TEXT DEFAULT '{}',state TEXT DEFAULT '{}');
 CREATE TABLE IF NOT EXISTS eval_users(uid INTEGER PRIMARY KEY REFERENCES users);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid INTEGER REFERENCES users,expires REAL);
 CREATE TABLE IF NOT EXISTS previews(uid INTEGER PRIMARY KEY REFERENCES users,hash TEXT,expires REAL,snapshot TEXT,step INTEGER);
 CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,uid INTEGER NOT NULL REFERENCES users(id),created REAL,snapshot TEXT,cancelled INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS history ON orders(uid,created);
 """
        if isinstance(c, Postgres):
            c.execute("select pg_advisory_xact_lock(8271649)")
            schema = schema.replace(
                "id INTEGER PRIMARY KEY,email", "id SERIAL PRIMARY KEY,email"
            ).replace(" REAL", " DOUBLE PRECISION")
            for query in schema.split(";"):
                if query.strip():
                    c.execute(query)
        else:
            c.executescript(schema)


def account(c):
    return c.execute("select * from users where id=?", (user.get(),)).fetchone()


def can_order(c, uid=None):
    # Legacy anonymous sessions are guests, including old browser eval tokens.
    return bool(
        c.execute(
            "select 1 from users where id=? and ((email is not null and password is not null) or (? and id in (select uid from eval_users)))",
            (
                user.get() if uid is None else uid,
                os.getenv("TWIGGY_ENABLE_EVAL", "1") == "1",
            ),
        ).fetchone()
    )


class LoginRequired(ValueError):
    pass


CONTACT_MESSAGE = "Add your phone number, building number, street and area for the selected address in Profile before checkout."


def needs_contact(c):
    # Only the automated evaluation contract omits personal contact details.
    if c.execute("select 1 from eval_users where uid=?", (user.get(),)).fetchone():
        return False
    p = profile(c)
    return not all((p.phone, p.building, p.street, p.area))


def require_checkout(c):
    if not can_order(c):
        raise LoginRequired("Log in or sign up to place an order.")
    require(not needs_contact(c), CONTACT_MESSAGE)


def profile(c):
    return Profile.model_validate_json(account(c)["profile"])


def require(ok, message):
    if not ok:
        raise ValueError(message)


def allowed(d, diet):
    return (
        diet == "nonveg"
        or (d["veg_type"] == "veg" and (diet != "jain" or d["jain_friendly"]))
        or (diet == "eggetarian" and d["veg_type"] == "egg")
    )


def safe(d, p):
    return allowed(d, p.diet) and not set(p.allergens).intersection(d["allergens"])


def travel(r, p):
    lat, lng = centres[p.city] if p.lat is None else (p.lat, p.lng)
    a = (
        math.sin(math.radians(lat - r["lat"]) / 2) ** 2
        + math.cos(math.radians(lat))
        * math.cos(math.radians(r["lat"]))
        * math.sin(math.radians(lng - r["lng"]) / 2) ** 2
    )
    return math.ceil(12742 * math.asin(math.sqrt(min(1, a))) * 2.5)


class Dish(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    rating: float
    eta_minutes: int


class Restaurant(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    rating: float
    is_open: bool
    open_hours: str


class Match(Restaurant):
    dishes: list[Dish]


class Results(BaseModel):
    restaurants: list[Match]


class Line(Dish):
    is_open: bool = True
    quantity: int
    restaurant: str


class Cart(BaseModel):
    items: list[Line]
    total: int
    eta_minutes: int
    budget: int
    over_budget: bool


Fulfillment = Literal["delivery", "dine_in", "takeaway"]


class Preview(Cart):
    fulfillment: Fulfillment = "delivery"
    confirmation_id: str
    expires_at: float
    needs_second_confirmation: bool
    address: str


class Order(Cart):
    fulfillment: Fulfillment = "delivery"
    order_id: str
    status: str
    address: str
    refund_percent: int | None = None
    refund_paise: int | None = None


class Checkout(BaseModel):
    order: Order | None = None
    second_preview: Preview | None = None
    message: str


hosts = [h.strip() for h in os.getenv("TWIGGY_HOSTS", "").split(",") if h.strip()]
hosts.extend(
    os.environ[k]
    for k in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL")
    if os.getenv(k)
)

mcp = FastMCP(
    "Twiggy",
    stateless_http=True,
    json_response=True,
    streamable_http_path="/mcp",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=[
            "localhost:*",
            "127.0.0.1:*",
            "testserver",
            "localhost",
            "127.0.0.1",
        ]
        + hosts,
        allowed_origins=["http://localhost:*", "http://127.0.0.1:*"]
        + ["https://" + h for h in hosts],
    ),
)


def ist_minute():
    return (int(time.time() // 60) + 330) % 1440


def is_open(r):
    if not r["is_open"]:
        return False
    start, end = (int(t[:2]) * 60 + int(t[3:]) for t in r["open_hours"].split("-"))
    now = ist_minute()
    return start <= now < end if start <= end else now >= start or now < end


@mcp.tool()
def search_restaurants(
    query: str = "",
    cuisine: str = "",
    veg: bool = False,
    max_price: int | None = None,
    min_rating: float = 0,
    max_eta: int | None = None,
    min_spice: int = 1,
    max_spice: int = 5,
    diet: Diet | None = None,
    exclude_allergens: list[str] | None = None,
    restaurant_name: str = "",
    city: str = "",
    include_closed: bool = False,
) -> Results:
    """Local restaurants and matching profile-safe dishes. Only open restaurants unless include_closed is true. Hours are IST. max_price is per item, max_eta in minutes, min_rating for restaurant. Check cart total before preview."""
    with db() as c:
        p = profile(c)
    avoid = set(normalize(exclude_allergens or []))
    result = []
    for r in restaurants.values():
        if (
            (not include_closed and not is_open(r))
            or r["city"] != p.city
            or (city and city.title() != p.city)
            or cuisine.lower() not in r["cuisine"].lower()
            or r["rating"] < min_rating
            or restaurant_name.lower() not in r["name"].lower()
        ):
            continue
        t = travel(r, p)
        items = []
        for d in menus[r["id"]]:
            if (
                not safe(d, p)
                or (veg and not allowed(d, "veg"))
                or (diet and not allowed(d, diet))
                or avoid.intersection(d["allergens"])
            ):
                continue
            eta = t + d["prep_minutes"]
            if (
                (max_price is not None and d["price"] > max_price)
                or (max_eta is not None and eta > max_eta)
                or not min_spice <= d["spice_level"] <= max_spice
            ):
                continue
            if (
                query.lower()
                in (" ".join([r["name"], r["cuisine"], d["name"], d["id"]])).lower()
            ):
                items.append(Dish(**d, eta_minutes=eta))
        if items:
            result.append(
                Match(
                    **{**r, "is_open": is_open(r)},
                    dishes=sorted(items, key=lambda x: -x.rating),
                )
            )
    return Results(restaurants=sorted(result, key=lambda x: (not x.is_open, -x.rating)))


@mcp.tool()
def get_menu(restaurant_id: str) -> Match:
    """Profile-compatible menu with ETA. Only local open restaurants accept orders."""
    with db() as c:
        p = profile(c)
    r = restaurants.get(restaurant_id)
    require(
        r and r["city"] == p.city, "Restaurant not available in your delivery city."
    )
    return Match(
        **{**r, "is_open": is_open(r)},
        dishes=[
            Dish(**d, eta_minutes=d["prep_minutes"] + travel(r, p))
            for d in menus[restaurant_id]
            if safe(d, p)
        ],
    )


def cart(c, items=None):
    p = profile(c)
    if items is None:
        items = json.loads(account(c)["cart"])
    lines = []
    for key, n in items.items():
        d = dishes.get(key)
        require(d and 1 <= n <= 99, "Invalid dish or quantity")
        r = restaurants[d["restaurant_id"]]
        require(
            r["city"] == p.city,
            "Restaurant closed or outside your city",
        )
        require(safe(d, p), "Blocked by diet or allergen profile")
        lines.append(
            Line(
                **d,
                quantity=n,
                restaurant=r["name"],
                is_open=is_open(r),
                eta_minutes=d["prep_minutes"] + travel(r, p),
            )
        )
    total = sum(i.price * i.quantity for i in lines)
    return Cart(
        items=lines,
        total=total,
        eta_minutes=max((i.eta_minutes for i in lines), default=0),
        budget=p.budget,
        over_budget=total > p.budget,
    )


@mcp.tool()
def view_cart() -> Cart:
    """Current user's live cart, budget and total in INR."""
    with db() as c:
        return cart(c)


@mcp.tool()
def add_to_cart(
    dish_id: str,
    quantity: int = 1,
    mode: Literal["add", "set", "replace", "clear"] = "add",
    replace_id: str | None = None,
    max_total: int | None = None,
) -> Cart:
    """Add quantity, set absolute quantity (0 removes), replace one line, or clear using empty dish_id. All changes invalidate previews."""
    with db() as c:
        items = json.loads(account(c)["cart"])
        require(0 <= quantity <= 99, "Quantity must be 0–99")
        if mode == "clear":
            items = {}
        elif mode == "set" and quantity == 0:
            items.pop(dish_id, None)
        else:
            if mode == "replace":
                require(replace_id in items, "Choose a cart item to replace")
                del items[replace_id]
            items[dish_id] = quantity + (0 if mode == "set" else items.get(dish_id, 0))
        out = cart(c, items)
        if mode != "clear" and not (mode == "set" and quantity == 0):
            require(
                all(i.is_open for i in out.items if i.id == dish_id),
                "This restaurant is closed. Check its hours before ordering.",
            )
        if items and not (mode == "set" and quantity == 0):
            enforce_preferences(c, out)
        require(
            max_total is None or out.total <= max_total,
            "That would exceed your requested budget.",
        )
        if not items:
            c.execute("update users set state='{}' where id=?", (user.get(),))
        c.execute("update users set cart=? where id=?", (json.dumps(items), user.get()))
        c.execute("delete from previews where uid=?", (user.get(),))
        return out


def enforce_preferences(c, data):
    # Chat, REST and MCP can all edit the same cart. Validate the whole result
    # in the transaction, including requests that omit optional tool filters.
    rules = json.loads(account(c)["state"])
    cap = rules.get("cap")
    require(
        cap is None or data.total <= cap, "Cart exceeds the requested spending limit."
    )
    for i in data.items:
        require(
            not set(rules.get("avoid", [])).intersection(i.allergens),
            "Cart conflicts with an allergen exclusion.",
        )
        require(
            allowed(dishes[i.id], rules.get("diet") or "nonveg"),
            "Cart conflicts with your requested diet.",
        )
        require(
            rules.get("eta") is None or i.eta_minutes <= rules["eta"],
            "Cart conflicts with the requested ETA.",
        )


def snapshot(
    c, fulfillment: Fulfillment = "delivery", restaurant_id: str | None = None
):
    p = profile(c)
    items = json.loads(account(c)["cart"])
    if restaurant_id:
        items = {
            k: n
            for k, n in items.items()
            if dishes[k]["restaurant_id"] == restaurant_id
        }
    data = cart(c, items)
    require(
        len({i.restaurant_id for i in data.items}) <= 1,
        "Order from one restaurant at a time. Choose a restaurant_id.",
    )
    require(
        all(i.is_open for i in data.items),
        "This restaurant is closed. Check its hours before ordering.",
    )
    require(data.items, "Your cart is empty.")
    enforce_preferences(c, data)
    address = f"{p.address}, {p.city}"
    if fulfillment != "delivery":
        require(
            len({item.restaurant_id for item in data.items}) == 1,
            "Dine-in and takeaway require a single restaurant.",
        )
        address = f"{data.items[0].restaurant}, {p.city}"
        for line in data.items:
            line.eta_minutes = line.prep_minutes
        data.eta_minutes = max(line.prep_minutes for line in data.items)
    return dict(**data.model_dump(), address=address, fulfillment=fulfillment)


def issue(c, data, step):
    token = secrets.token_urlsafe(32)
    exp = time.time() + 300
    c.execute(
        "insert into previews values(?,?,?,?,?) on conflict(uid) do update set hash=excluded.hash,expires=excluded.expires,snapshot=excluded.snapshot,step=excluded.step",
        (user.get(), digest(token), exp, json.dumps(data), step),
    )
    return Preview(
        **data,
        confirmation_id=token,
        expires_at=exp,
        needs_second_confirmation=not step
        and (data["total"] > 2000 or data["over_budget"]),
    )


@mcp.tool()
def preview_order(
    fulfillment: Fulfillment | None = None, restaurant_id: str | None = None
) -> Preview:
    """For mixed carts select one restaurant_id per order. Ask dine_in, takeaway or delivery first. Show total and destination. Wait for explicit yes before place_order. Valid for five minutes."""
    with db() as c:
        require_checkout(c)
        if fulfillment is None:
            require(
                not account(c)["email"], "Choose dine_in, takeaway or delivery first."
            )
            fulfillment = (
                "delivery"  # Compatibility with the original test-token contract
            )
        return issue(c, snapshot(c, fulfillment, restaurant_id), 0)


@mcp.tool()
def place_order(confirmation_id: str) -> Checkout:
    """Only after explicit user consent. If second_preview is returned, show the warning and ask again before using its new ID."""
    with db() as c:
        require_checkout(c)
        row = c.execute(
            "select * from previews where uid=? and hash=? and expires>?",
            (user.get(), digest(confirmation_id), time.time()),
        ).fetchone()
        require(row, "Missing, stale or expired preview. Preview again.")
        stored = json.loads(row["snapshot"])
        data = snapshot(
            c,
            stored.get("fulfillment", "delivery"),
            stored["items"][0]["restaurant_id"],
        )
        require(stored == data, "Cart changed. Preview again.")
        if not row["step"] and (data["total"] > 2000 or data["over_budget"]):
            return Checkout(
                second_preview=issue(c, data, 1),
                message=f"₹{data['total']} exceeds your budget or ₹2,000. Confirm again?",
            )
        oid = secrets.token_hex(10)
        c.execute(
            "insert into orders values(?,?,?,?,0)",
            (oid, user.get(), time.time(), json.dumps(data)),
        )
        remaining = json.loads(account(c)["cart"])
        for line in data["items"]:
            del remaining[line["id"]]
        rules = json.loads(account(c)["state"])
        keep = (
            {k: rules[k] for k in ("cap", "avoid", "diet", "eta") if k in rules}
            if remaining
            else {}
        )
        if keep.get("cap") is not None:
            keep["cap"] -= data["total"]
        c.execute(
            "update users set cart=?,state=? where id=?",
            (json.dumps(remaining), json.dumps(keep), user.get()),
        )
        c.execute("delete from previews where uid=?", (user.get(),))
        return Checkout(
            order=Order(**data, order_id=oid, status="PLACED"), message="Order placed"
        )


stages = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]


# Cancellation codes preserve the original stage. Legacy cancellations used 1.
refund_rates = {"PLACED": 100, "ACCEPTED": 70, "PREPARING": 0}
cancel_codes = {"PLACED": 1, "ACCEPTED": 2, "PREPARING": 3}


def order(row):
    require(row, "Order not found")
    stage = min(4, max(0, int((time.time() - row["created"]) / 15)))
    saved = json.loads(row["snapshot"])
    flow = {
        "dine_in": stages[:3] + ["READY", "SERVED"],
        "takeaway": stages[:3] + ["READY", "COLLECTED"],
    }.get(saved.get("fulfillment"), stages)
    status = flow[stage]
    if row["cancelled"]:
        status = next(k for k, code in cancel_codes.items() if code == row["cancelled"])
    rate = refund_rates.get(status)
    return Order(
        **saved,
        refund_percent=rate,
        refund_paise=None if rate is None else saved["total"] * rate,
        order_id=row["id"],
        status="CANCELLED" if row["cancelled"] else flow[stage],
    )


def lookup(c, oid):
    return order(
        c.execute(
            "select * from orders where uid=? and id=?", (user.get(), oid)
        ).fetchone()
    )


@mcp.tool()
def track_order(order_id: str) -> Order:
    """Live status of your order."""
    with db() as c:
        return lookup(c, order_id)


@mcp.tool()
def cancel_order(order_id: str, confirmed_refund_percent: int | None = None) -> Order:
    """Track first. Show refund_paise and ask for consent. Pass the confirmed refund_percent (100 placed, 70 accepted, 0 preparing). Closed after preparation."""
    with db() as c:
        current = lookup(c, order_id)
        require(current.status in refund_rates, "Cancellation window closed.")
        rate = current.refund_percent
        if confirmed_refund_percent is None and rate != 100:
            raise ValueError(
                f"Only {rate}% refundable. Show the refund and confirm before cancelling."
            )
        require(
            confirmed_refund_percent in (None, rate),
            "Refund changed. Review the new refund before cancelling.",
        )
        c.execute(
            "update orders set cancelled=? where uid=? and id=?",
            (cancel_codes[current.status], user.get(), order_id),
        )
        return lookup(c, order_id)
