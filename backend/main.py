from typing import Literal
import asyncio
import hashlib
import unicodedata
import json
import re
import os
import secrets
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import commerce as shop
from .agent import chat
from .commerce import Profile, account, db, digest, mcp, profile, user

transport = mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app):
    shop.init()
    async with mcp.session_manager.run():
        yield


api = FastAPI(title="Twiggy", lifespan=lifespan)


class Gateway:
    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await api(scope, receive, send)
        path = scope["path"]
        remote = path.rstrip("/") == "/mcp"
        if not remote and (
            not path.startswith("/api/")
            or path
            in [
                "/api/guest",
                "/api/signup",
                "/api/login",
                "/api/eval/token",
                "/api/options",
            ]
        ):
            return await api(scope, receive, send)
        req = Request(scope)
        auth = req.headers.get("authorization", "")
        with db() as c:
            row = (
                c.execute(
                    "select uid from sessions where hash=? and expires>?",
                    (digest(auth[7:]), time.time()),
                ).fetchone()
                if auth.startswith("Bearer ")
                else None
            )
        if not row:
            return await JSONResponse(
                {"detail": "Sign in again"}, 401, headers={"WWW-Authenticate": "Bearer"}
            )(scope, receive, send)
        ctx = user.set(row["uid"])
        try:
            if remote:
                scope["path"] = "/mcp"
                return await transport(scope, receive, send)
            await api(scope, receive, send)
        finally:
            user.reset(ctx)


app = Gateway()


@api.exception_handler(RequestValidationError)
async def invalid_input(req, exc):
    # Do not echo user credentials or profile data in validation errors.
    return JSONResponse(
        {"detail": exc.errors()[0]["msg"].removeprefix("Value error, ")}, 422
    )


@api.exception_handler(shop.LoginRequired)
async def needs_login(req, exc):
    return JSONResponse({"detail": str(exc)}, 403)


@api.exception_handler(ValueError)
async def invalid(req, exc):
    return JSONResponse({"detail": str(exc)}, 400)


class Login(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=254)
    password: str = Field(min_length=8, max_length=128)


class Signup(Login):
    profile: Profile


def password(text, salt):
    return hashlib.scrypt(text.encode(), salt=salt.encode(), n=2**14, r=8, p=1).hex()


def session(c, uid):
    token = secrets.token_urlsafe(32)
    c.execute(
        "insert into sessions values(?,?,?)", (digest(token), uid, time.time() + 86400)
    )
    return {"token": token}


def anonymous(p, *, evaluation=False):
    with db() as c:
        uid = c.execute(
            "insert into users(profile) values(?) returning id", (p.model_dump_json(),)
        ).fetchone()["id"]
        if evaluation:
            c.execute("insert into eval_users(uid) values(?)", (uid,))
        return session(c, uid)


@api.post("/api/guest")
def guest(p: Profile):
    return anonymous(p)


@api.post("/api/eval/token")
def fresh(p: Profile):
    if os.getenv("TWIGGY_ENABLE_EVAL", "1") != "1":
        raise HTTPException(404, "Evaluation disabled")
    return anonymous(p, evaluation=True)


def signed_in(c, uid, req):
    result = session(c, uid)
    auth = req.headers.get("authorization", "")
    if not auth.startswith("Bearer "):
        return result
    token_hash = digest(auth[7:])
    guest = c.execute(
        "select users.* from users join sessions on sessions.uid=users.id where sessions.hash=? and sessions.expires>?",
        (token_hash, time.time()),
    ).fetchone()
    if not guest or shop.can_order(c, guest["id"]):
        return result
    # Never transfer a preview or consent across accounts.
    if json.loads(guest["cart"]):
        ctx = user.set(uid)
        try:
            if json.loads(account(c)["cart"]):
                result["notice"] = (
                    "Your saved cart is still here. Guest items were not added."
                )
            else:
                try:
                    shop.cart(c, json.loads(guest["cart"]))
                except ValueError:
                    result["notice"] = (
                        "The guest cart did not match your saved delivery city or food preferences."
                    )
                else:
                    prefs = json.loads(guest["state"])
                    keep = {
                        k: prefs[k]
                        for k in ("cap", "diet", "avoid", "eta")
                        if k in prefs
                    }
                    c.execute(
                        "update users set cart=?,state=? where id=?",
                        (guest["cart"], json.dumps(keep), uid),
                    )
                    c.execute("delete from previews where uid=?", (uid,))
        finally:
            user.reset(ctx)
    c.execute("delete from sessions where hash=?", (token_hash,))
    return result


@api.post("/api/signup")
def signup(data: Signup, req: Request):
    if not all(
        re.search(rule, data.password) for rule in (r"[a-z]", r"[A-Z]", r"[0-9]")
    ) or not any(unicodedata.category(ch)[0] in {"P", "S"} for ch in data.password):
        raise HTTPException(
            422,
            "Use at least 8 characters including an uppercase letter, a lowercase letter, a number and a special character.",
        )
    salt = secrets.token_hex(16)
    pw = salt + ":" + password(data.password, salt)
    with db() as c:
        row = c.execute(
            "insert into users(email,password,profile) values(?,?,?) on conflict(email) do nothing returning id",
            (data.email.lower(), pw, data.profile.model_dump_json()),
        ).fetchone()
        if not row:
            raise HTTPException(409, "Email already registered")
        return signed_in(c, row["id"], req)


@api.post("/api/login")
def login(data: Login, req: Request):
    with db() as c:
        r = c.execute(
            "select * from users where email=?", (data.email.lower(),)
        ).fetchone()
    salt, pw = r["password"].split(":") if r else ("dummy", "")
    if not secrets.compare_digest(password(data.password, salt), pw):
        raise HTTPException(401, "Invalid email or password")
    with db() as c:
        return signed_in(c, r["id"], req)


@api.post("/api/logout")
def logout(req: Request):
    with db() as c:
        c.execute(
            "delete from sessions where hash=?",
            (digest(req.headers["authorization"][7:]),),
        )
    return {"ok": True}


@api.get("/api/options")
def options():
    return dict(
        cities=list(shop.centres),
        allergens=sorted(shop.known),
        gemini=bool(os.getenv("GEMINI_API_KEY")),
    )


@api.get("/api/profile")
def me():
    with db() as c:
        return {
            **profile(c).model_dump(),
            "email": account(c)["email"],
            "needs_contact": shop.needs_contact(c),
        }


@api.put("/api/profile")
def change(p: Profile):
    with db() as c:
        old = profile(c)
        reset = (p.city, p.diet, p.allergens) != (old.city, old.diet, old.allergens)
        state = {} if reset else json.loads(account(c)["state"])
        for key in ("id", "choices"):
            state.pop(key, None)
        c.execute(
            "update users set profile=?,cart=case when ? then '{}' else cart end,state=? where id=?",
            (p.model_dump_json(), reset, json.dumps(state), user.get()),
        )
        c.execute("delete from previews where uid=?", (user.get(),))
    return me()


@api.get("/api/orders")
def history():
    with db() as c:
        return [
            shop.order(row)
            for row in c.execute(
                "select * from orders where uid=? order by created desc limit 25",
                (user.get(),),
            )
        ]


@api.get("/api/events/{order_id}")
async def events(order_id: str):
    shop.track_order(order_id)

    async def stream():
        last = None
        while True:
            status = shop.track_order(order_id).status
            if status != last:
                yield f"data: {status}\n\n"
            if status in ("DELIVERED", "CANCELLED", "SERVED", "COLLECTED"):
                break
            last = status
            await asyncio.sleep(1)

    return StreamingResponse(stream(), media_type="text/event-stream")


api.get("/api/restaurants")(shop.search_restaurants)
api.get("/api/menu/{restaurant_id}")(shop.get_menu)
api.get("/api/cart")(shop.view_cart)


class Edit(BaseModel):
    dish_id: str
    quantity: int = 1
    mode: Literal["add", "set", "replace", "clear"] = "add"
    replace_id: str | None = None


@api.post("/api/cart")
def edit(data: Edit):
    return shop.add_to_cart(**data.model_dump())


class PreviewChoice(BaseModel):
    restaurant_id: str | None = None
    fulfillment: shop.Fulfillment


@api.post("/api/preview")
def preview(data: PreviewChoice | None = None):
    return shop.preview_order(
        data.fulfillment if data else None, data.restaurant_id if data else None
    )


class Consent(BaseModel):
    confirmation_id: str


@api.post("/api/orders")
def place(data: Consent):
    return shop.place_order(data.confirmation_id)


api.get("/api/orders/{order_id}")(shop.track_order)


class Cancellation(BaseModel):
    confirmed_refund_percent: int | None = None


@api.post("/api/orders/{order_id}/cancel")
def cancel(order_id: str, data: Cancellation | None = None):
    return shop.cancel_order(order_id, data.confirmed_refund_percent if data else None)


class Message(BaseModel):
    receipt: str | None = None
    text: str = Field(min_length=1, max_length=1000)


@api.post("/api/chat/reset")
def reset_chat():
    with db() as c:
        row = account(c)
        state = json.loads(row["state"]) if json.loads(row["cart"]) else {}
        for key in ("id", "choices", "pending", "alternatives", "quantity_target"):
            state.pop(key, None)
        c.execute(
            "update users set state=? where id=?", (json.dumps(state), user.get())
        )
        c.execute("delete from previews where uid=?", (user.get(),))
    return {"ok": True}


@api.post("/api/chat")
async def message(data: Message, req: Request):
    return StreamingResponse(
        chat(data.text, req.headers["authorization"], app, data.receipt),
        media_type="application/x-ndjson",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"},
    )


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1200)


@api.post("/api/speech")
def speech(data: SpeechRequest):
    """Return speech in memory. Never play audio on the server or save audio files."""
    if os.name != "nt":
        raise HTTPException(501, "Use browser speech.")
    try:
        import io
        import wave
        import pythoncom
        from win32com.client import Dispatch

        pythoncom.CoInitialize()
        try:
            speaker = Dispatch("SAPI.SpVoice")
            stream = Dispatch("SAPI.SpMemoryStream")
            speaker.AudioOutputStream = stream
            # SVSFIsNotXML makes all strings plain speech, including markup.
            speaker.Speak(
                data.text.replace("₹", " rupees ").replace("×", " times "), 16
            )
            fmt = stream.Format.GetWaveFormatEx()
            audio = io.BytesIO()
            with wave.open(audio, "wb") as out:
                out.setparams(
                    (
                        fmt.Channels,
                        fmt.BitsPerSample // 8,
                        fmt.SamplesPerSec,
                        0,
                        "NONE",
                        "",
                    )
                )
                out.writeframes(bytes(stream.GetData()))
            del speaker, stream, fmt
        finally:
            pythoncom.CoUninitialize()
    except Exception:
        raise HTTPException(503, "Use browser speech.") from None
    return Response(
        audio.getvalue(), media_type="audio/wav", headers={"Cache-Control": "no-store"}
    )


build = shop.ROOT / "frontend/build"
if build.exists():
    api.mount("/", StaticFiles(directory=build, html=True))
