"""GameRepository: one domain, composed over the shared database connection."""

from datetime import datetime
from pet_care import (
    ACTIONS,
    FREEZE_MAX,
    SHOP_BY_CODE,
    TOGETHER_JOY,
    TOGETHER_WINDOW,
    check_action,
    clamp,
    decay,
    join_set,
    parse_set,
)

from storage.base import Repository


class GameRepository(Repository):
    async def _game_pet(self, db, pet_id, user_id):
        pet = await (
            await db.execute("SELECT * FROM pets WHERE id=?", (pet_id,))
        ).fetchone()
        if (
            pet is None
            or pet["status"] != "active"
            or user_id not in (pet["user_a"], pet["user_b"])
        ):
            return None
        return pet

    async def _game_refresh(self, db, pet, now, tz):
        # A queued or backwards-clock request must never rewind the decay clock.
        now = max(now, float(pet["care_ts"] or 0))
        f, j, e = decay(
            pet["food"],
            pet["joy"],
            pet["energy"],
            pet["care_ts"],
            now,
            tz,
            bool(pet["house"]),
        )
        await db.execute(
            "UPDATE pets SET food=?,joy=?,energy=?,care_ts=? WHERE id=?",
            (f, j, e, now, pet["id"]),
        )
        return await (
            await db.execute("SELECT * FROM pets WHERE id=?", (pet["id"],))
        ).fetchone()

    async def game_refresh(self, pet_id, now, tz, food=0, joy=0, energy=0):
        async with self.database._game_transaction() as db:
            pet = await (
                await db.execute("SELECT * FROM pets WHERE id=?", (pet_id,))
            ).fetchone()
            if pet is None:
                return None
            pet = await self._game_refresh(db, pet, now, tz)
            if not (food or joy or energy):
                return pet
            await db.execute(
                "UPDATE pets SET food=?,joy=?,energy=? WHERE id=?",
                (
                    clamp(pet["food"] + food),
                    clamp(pet["joy"] + joy),
                    clamp(pet["energy"] + energy),
                    pet_id,
                ),
            )
            return await (
                await db.execute("SELECT * FROM pets WHERE id=?", (pet_id,))
            ).fetchone()

    async def game_care(self, pet_id, user_id, action, now, tz):
        if action not in ACTIONS:
            return "Неизвестное действие"
        act = ACTIONS[action]
        async with self.database._game_transaction() as db:
            pet = await self._game_pet(db, pet_id, user_id)
            if pet is None or not pet["best_streak"]:
                return "Питомец недоступен"
            pet = await self._game_refresh(db, pet, now, tz)
            refusal = check_action(
                action,
                pet["food"],
                pet["joy"],
                pet["energy"],
                datetime.fromtimestamp(now, tz).hour,
            )
            if refusal:
                return refusal
            last = await (
                await db.execute(
                    "SELECT ts FROM pet_actions WHERE pet_id=? AND user_id=? AND action=?",
                    (pet_id, user_id, action),
                )
            ).fetchone()
            if last and now - last["ts"] < act.cooldown:
                return f"Повтори через {max(1, int((act.cooldown - now + last['ts']) / 60))} мин."
            partner = pet["user_b"] if user_id == pet["user_a"] else pet["user_a"]
            other = await (
                await db.execute(
                    "SELECT ts FROM pet_actions WHERE pet_id=? AND user_id=? AND action=?",
                    (pet_id, partner, action),
                )
            ).fetchone()
            together = other is not None and 0 <= now - other["ts"] <= TOGETHER_WINDOW
            await db.execute(
                "INSERT INTO pet_actions VALUES(?,?,?,?) ON CONFLICT(pet_id,user_id,action) DO UPDATE SET ts=excluded.ts",
                (pet_id, user_id, action, now),
            )
            bonuses = await self.database._progression_effects(db, pet)
            await db.execute(
                "UPDATE pets SET food=?,joy=?,energy=? WHERE id=?",
                (
                    clamp(pet["food"] + act.food + (bonuses["feed"] if action == "feed" else 0)),
                    clamp(pet["joy"] + act.joy + (TOGETHER_JOY if together else 0)),
                    clamp(pet["energy"] + act.energy + (bonuses["sleep"] if action == "sleep" else 0)),
                    pet_id,
                ),
            )
            day = datetime.fromtimestamp(now, tz).date().isoformat()
            await db.execute(
                "INSERT OR IGNORE INTO pet_daily_activity VALUES(?,?,?,'care')",
                (pet_id, day, user_id),
            )
            return (
                ("💕 Вы позаботились вдвоём! " if together else "✅ ")
                + act.done
                + " Задание обновлено."
            )

    async def game_buy(self, pet_id, user_id, code, now, tz):
        item = SHOP_BY_CODE.get(code)
        if item is None:
            return "Неизвестный товар"
        async with self.database._game_transaction() as db:
            pet = await self._game_pet(db, pet_id, user_id)
            if pet is None or not pet["best_streak"]:
                return "Питомец недоступен"
            pet = await self._game_refresh(db, pet, now, tz)
            owned = parse_set(pet["items"])
            if (
                item.kind == "wear"
                and code in owned
                or item.kind == "house"
                and pet["house"]
            ):
                return "Уже куплено"
            if item.kind == "freeze" and pet["freezes"] >= FREEZE_MAX:
                return "Запас заморозок полон"
            if item.kind == "food" and pet["food"] >= 95:
                return "Питомец уже сыт"
            cur = await db.execute(
                "UPDATE users SET balance=balance-? WHERE chat_id=? AND user_id=? AND balance>=?",
                (item.price, pet["chat_id"], user_id, item.price),
            )
            if cur.rowcount != 1:
                return f"Не хватает ирисок: нужно {item.price} 🍬"
            await db.execute(
                "INSERT INTO ledger(chat_id,user_id,amount,reason) VALUES(?,?,?,?)",
                (pet["chat_id"], user_id, -item.price, f"питомец: {item.title}"),
            )
            if item.kind == "food":
                await db.execute(
                    "UPDATE pets SET food=?,joy=? WHERE id=?",
                    (
                        clamp(pet["food"] + item.food),
                        clamp(pet["joy"] + item.joy),
                        pet_id,
                    ),
                )
            elif item.kind == "wear":
                await db.execute(
                    "UPDATE pets SET items=?,worn=? WHERE id=?",
                    (
                        join_set(owned + [code]),
                        join_set(parse_set(pet["worn"]) + [code]),
                        pet_id,
                    ),
                )
            elif item.kind == "freeze":
                await db.execute(
                    "UPDATE pets SET freezes=freezes+1 WHERE id=?", (pet_id,)
                )
            else:
                await db.execute("UPDATE pets SET house=1 WHERE id=?", (pet_id,))
            return f"✅ Товар куплен: {item.title} за {item.price} 🍬"

    async def game_wear(self, pet_id, user_id, code):
        async with self.database._game_transaction() as db:
            pet = await self._game_pet(db, pet_id, user_id)
            if pet is None or code not in parse_set(pet["items"]):
                return False
            worn = parse_set(pet["worn"])
            worn.remove(code) if code in worn else worn.append(code)
            await db.execute(
                "UPDATE pets SET worn=? WHERE id=?", (join_set(worn), pet_id)
            )
            return True
