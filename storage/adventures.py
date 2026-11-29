"""AdventuresRepository: one domain, composed over the shared database connection."""

from datetime import datetime
from pet_chapter import CHAPTER_CODE, CHAPTER_ROUTES
from pet_game import DAILY_START_LIMIT, ROUTES, TASKS
from pet_inventory import loot_summary
from pet_home import route_loot

from storage.base import Repository


class AdventuresRepository(Repository):
    async def start_trip(self, pet_id, user_id, route, now, tz, *, chapter=None):
        if route not in ROUTES:
            return "Неизвестный маршрут"
        if chapter is not None and (chapter != CHAPTER_CODE or route not in CHAPTER_ROUTES):
            return "Этот маршрут не входит в главу"
        r = ROUTES[route]
        async with self.database._game_transaction() as db:
            pet = await self.database._game_pet(db, pet_id, user_id)
            if pet is None or not pet["best_streak"]:
                return "Сначала питомец должен вылупиться"
            if chapter and await (await db.execute(
                "SELECT 1 FROM pet_chapters WHERE pet_id=? AND chapter=?", (pet_id, chapter)
            )).fetchone():
                return "Вы уже выбрали маршрут этой главы"
            if await (
                await db.execute(
                    "SELECT id FROM pet_trips WHERE pet_id=? AND claimed_at IS NULL",
                    (pet_id,),
                )
            ).fetchone():
                return "Поход уже начат — дождись окончания и забери награду"
            day = datetime.fromtimestamp(now, tz).date().isoformat()
            count = (
                await (
                    await db.execute(
                        "SELECT COUNT(*) FROM pet_trips WHERE user_id=? AND day=?",
                        (user_id, day),
                    )
                ).fetchone()
            )[0]
            if count >= DAILY_START_LIMIT:
                return "Сегодня уже начаты 3 похода. Новые — завтра"
            pet = await self.database._game_refresh(db, pet, now, tz)
            bonuses = await self.database._progression_effects(db, pet)
            energy = max(1, r.energy - bonuses["trip_energy"])
            if pet["food"] < 20 or pet["energy"] < energy:
                return f"Нужно 20 сытости и {energy} энергии. Покорми питомца или уложи спать"
            xp = r.xp * bonuses["trip_xp_percent"] // 100
            coins = r.coins + bonuses["trip_coins"]
            await db.execute(
                "UPDATE pets SET food=food-5,energy=energy-? WHERE id=?",
                (energy, pet_id),
            )
            cursor = await db.execute(
                "INSERT INTO pet_trips(pet_id,user_id,day,route,started_at,finish_at,xp,coins) VALUES(?,?,?,?,?,?,?,?)",
                (pet_id, user_id, day, route, now, now + r.seconds, xp, coins),
            )
            if chapter:
                await db.execute(
                    "INSERT INTO pet_chapters(pet_id,chapter,trip_id) VALUES(?,?,?)",
                    (pet_id, chapter, cursor.lastrowid),
                )
            return "✅ Питомец отправился в путь! Награда будет ждать вас"

    async def active_trip(self, pet_id):
        return await (
            await self._require().execute(
                "SELECT * FROM pet_trips WHERE pet_id=? AND claimed_at IS NULL",
                (pet_id,),
            )
        ).fetchone()

    async def claim_trip(self, pet_id, user_id, trip_id, now, tz):
        async with self.database._game_transaction() as db:
            pet = await self.database._game_pet(db, pet_id, user_id)
            if pet is None:
                return "Питомец недоступен"
            trip = await (
                await db.execute(
                    "SELECT * FROM pet_trips WHERE id=? AND pet_id=?", (trip_id, pet_id)
                )
            ).fetchone()
            if trip is None or trip["claimed_at"] is not None:
                return "Эта награда уже получена или поход не найден"
            if now < trip["finish_at"]:
                return "Поход ещё не закончен"
            await db.execute(
                "UPDATE pet_trips SET claimed_at=? WHERE id=?", (now, trip_id)
            )
            await db.execute(
                "UPDATE pet_chapters SET claimed_by=? WHERE pet_id=? AND trip_id=?",
                (user_id, pet_id, trip_id),
            )
            await db.execute("UPDATE pets SET xp=xp+? WHERE id=?", (trip["xp"], pet_id))
            await db.execute(
                "INSERT OR IGNORE INTO users(chat_id,user_id) VALUES(?,?)",
                (pet["chat_id"], trip["user_id"]),
            )
            await db.execute(
                "UPDATE users SET balance=balance+?,earned_total=earned_total+? WHERE chat_id=? AND user_id=?",
                (trip["coins"], trip["coins"], pet["chat_id"], trip["user_id"]),
            )
            await db.execute(
                "INSERT INTO ledger(chat_id,user_id,amount,reason) VALUES(?,?,?,?)",
                (
                    pet["chat_id"],
                    trip["user_id"],
                    trip["coins"],
                    f"поход #{trip_id}: {trip['route']}",
                ),
            )
            day = datetime.fromtimestamp(now, tz).date().isoformat()
            await db.execute(
                "INSERT OR IGNORE INTO pet_daily_activity VALUES(?,?,?,'adventure')",
                (pet_id, day, user_id),
            )
            # ONE transaction covers trip closure, XP, coins and materials.
            # A second claim sees claimed_at and never enters this section.
            workshop = await (
                await db.execute(
                    "SELECT level FROM pet_house_rooms "
                    "WHERE pet_id=? AND room='workshop'",
                    (pet_id,),
                )
            ).fetchone() if pet["house"] else None
            loot = route_loot(
                trip["route"], int(workshop["level"]) if workshop else 0
            )
            for material, quantity in loot.items():
                await db.execute(
                    "INSERT INTO pet_material_drops(trip_id,material,quantity) "
                    "VALUES(?,?,?)",
                    (trip_id, material, quantity),
                )
                await db.execute(
                    "INSERT INTO pet_materials(pet_id,material,quantity) "
                    "VALUES(?,?,?) ON CONFLICT(pet_id,material) "
                    "DO UPDATE SET quantity=quantity+excluded.quantity",
                    (pet_id, material, quantity),
                )
            return (
                f"{ROUTES[trip['route']].story}\n"
                f"⭐ +{trip['xp']} XP питомцу, 🍬 +{trip['coins']} отправившему хозяину."
                + (f"\n🎒 В общий рюкзак: {loot_summary(loot)}." if loot else "")
            )

    async def _daily_state(self, db, pet_id, day):
        rows = await (
            await db.execute(
                "SELECT * FROM pet_daily_activity WHERE pet_id=? AND day=?",
                (pet_id, day),
            )
        ).fetchall()
        care = {r["user_id"] for r in rows if r["kind"] == "care"}
        completed = {
            "care": bool(care),
            "together": len(care) >= 2,
            "adventure": any(r["kind"] == "adventure" for r in rows),
        }
        claimed = {
            r["task"]
            for r in await (
                await db.execute(
                    "SELECT task FROM pet_daily_claims WHERE pet_id=? AND day=?",
                    (pet_id, day),
                )
            ).fetchall()
        }
        return completed, claimed

    async def daily_state(self, pet_id, day):
        return await self._daily_state(self._require(), pet_id, day)

    async def claim_daily(self, pet_id, user_id, day):
        async with self.database._game_transaction() as db:
            pet = await self.database._game_pet(db, pet_id, user_id)
            if pet is None or not pet["best_streak"]:
                return "Питомец недоступен"
            completed, claimed = await self._daily_state(db, pet_id, day)
            xp = 0
            for code, (_, reward) in TASKS.items():
                if completed[code] and code not in claimed:
                    await db.execute(
                        "INSERT INTO pet_daily_claims VALUES(?,?,?)",
                        (pet_id, day, code),
                    )
                    xp += reward
            await db.execute("UPDATE pets SET xp=xp+? WHERE id=?", (xp, pet_id))
            return (
                f"⭐ +{xp} XP питомцу за задания"
                if xp
                else "Новых выполненных заданий пока нет"
            )
