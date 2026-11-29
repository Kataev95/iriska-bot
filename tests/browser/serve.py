"""Loopback-only browser fixture. Never imported by bot.py or the production API."""
import hashlib
import hmac
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlencode

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from aiohttp import web
from db import Database
from miniapp.api import create_app

TOKEN = "123456789:BROWSER_TEST_ONLY"


async def seed(db=None):
    db = db or Database(":memory:")
    await db.connect()
    for uid in (101, 102, 103):
        await db.ensure_user(-1009876, uid, None, f"Player{uid}")
    await db.adjust_balance(-1009876, 101, 100, "browser fixture", None)
    for partner, species, name in ((102, "dragon", "Дракоша"), (103, "cat", "Луна")):
        await db._require().execute(
            "INSERT INTO pets(chat_id,user_a,user_b,invited_by,status,species,name,"
            "streak,best_streak,created_ts,care_ts,food,joy,energy) "
            "VALUES(-1009876,101,?,101,'active',?,?,2,2,?,?,45,50,80)",
            (partner, species, name, time.time(), time.time()),
        )
    await db._require().commit()
    return db


async def reset(request):
    await request.app["db"].close()
    await seed(request.app["db"])
    parts = {"user": json.dumps({"id": 101, "first_name": "Tester"}),
             "auth_date": str(int(time.time())), "start_param": "p_1"}
    secret = hmac.new(b"WebAppData", TOKEN.encode(), hashlib.sha256).digest()
    check = "\n".join(f"{k}={v}" for k, v in sorted(parts.items()))
    parts["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return web.json_response({"initData": urlencode(parts)})


async def make_app():
    # Keep the fixture in daylight regardless of the host's clock.
    tz = timezone(timedelta(hours=12 - datetime.now(timezone.utc).hour))
    app = create_app(await seed(), SimpleNamespace(bot_token=TOKEN, tz=tz))
    app.router.add_post("/__fixture/reset", reset)

    async def cleanup(app):
        await app["db"].close()

    app.on_cleanup.append(cleanup)
    return app


if __name__ == "__main__":
    web.run_app(make_app(), host="127.0.0.1", port=8765, access_log=None)
