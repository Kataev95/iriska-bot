"""StreaksRepository: one domain, composed over the shared database connection."""

from __future__ import annotations
import aiosqlite

from storage.base import Repository


class StreaksRepository(Repository):
    async def shield_pet_streaks_after_outage(
        self, now_ts: float, tz, min_outage_hours: float = 6.0,
    ) -> tuple[int, float]:
        """Сохранить серии, если бот долго не работал и наступил новый день.

        Храним последнее время работы смотрителя в bot_meta каждые ~60 сек.
        На следующем проходе: если пауза >= min_outage_hours и пересекли
        полночь по BOT_TZ, считаем пропущенные дни уважительными.

        Не увеличивает серию и не воскрешает уже сбежавших (streak=0).
        Защищает только тех, кто ещё мог иметь действующую серию в момент
        последней проверки — кормили в тот день или накануне.
        До очередного кормления требуется переписка обоих хозяев сегодня.

        Возвращает (сколько серий защитили, продолжительность простоя в часах).
        """
        from datetime import datetime, timedelta

        key = "pet_keeper_last_seen_ts_v1"
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT value FROM bot_meta WHERE key = ?", (key,)
            )
            row = await cur.fetchone()
            try:
                last_ts = float(row["value"]) if row else None
            except (ValueError, TypeError, OverflowError):
                last_ts = None

            # Часы на сервере могли перевести назад: не перезаписываем
            # будущее значение, иначе получим ложный "простой".
            if last_ts is not None and now_ts < last_ts:
                return 0, 0.0

            gap = now_ts - last_ts if last_ts is not None else 0.0
            if last_ts is not None and gap < 50.0:
                return 0, 0.0

            protected = 0
            if last_ts is not None and min_outage_hours > 0:
                prev_day = datetime.fromtimestamp(last_ts, tz).date()
                current_day = datetime.fromtimestamp(now_ts, tz).date()
                if gap >= min_outage_hours * 3600 and current_day > prev_day:
                    yesterday = (current_day - timedelta(days=1)).isoformat()
                    # Последнее кормление до простоя не старше чем "вчера"
                    # относительно последнего работающего смотрителя.
                    last_valid = (prev_day - timedelta(days=1)).isoformat()
                    try:
                        cur = await db.execute(
                            """UPDATE pets
                               SET last_fed_day = ?, last_remind_day = NULL
                               WHERE status = 'active' AND streak > 0
                                 AND last_fed_day IS NOT NULL
                                 AND last_fed_day >= ? AND last_fed_day < ?""",
                            (yesterday, last_valid, yesterday),
                        )
                        protected = int(cur.rowcount)
                    except Exception:
                        await db.rollback()
                        raise

            try:
                await db.execute(
                    """INSERT INTO bot_meta (key, value) VALUES (?, ?)
                       ON CONFLICT(key) DO UPDATE SET value = excluded.value""",
                    (key, repr(now_ts)),
                )
                await db.commit()
            except Exception:
                await db.rollback()
                raise
            return protected, gap / 3600.0 if last_ts is not None else 0.0

    async def record_pet_message(
        self, chat_id: int, from_id: int, to_id: int,
        day: str, yesterday: str, rewards: dict[int, int] | None = None,
    ) -> dict | None:
        """Отмечает, что from_id написал to_id сегодня.

        Если у пары есть активный питомец и сегодня написали оба — питомец
        «накормлен»: серия растёт (+1, если вчера тоже кормили, иначе с 1),
        а на круглых сериях из rewards обоим начисляются ириски.

        Возвращает None, если питомца нет, иначе словарь:
        fed (накормлен этим сообщением), streak, prev_best, reward, pet.
        """
        if from_id == to_id:
            return None
        a, b = self.database._pair(from_id, to_id)
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT * FROM pets WHERE chat_id = ? AND user_a = ? AND user_b = ? "
                "AND status = 'active' LIMIT 1",
                (chat_id, a, b),
            )
            row = await cur.fetchone()
            if row is None:
                return None
            side = "a_day" if from_id == a else "b_day"
            a_day = day if side == "a_day" else row["a_day"]
            b_day = day if side == "b_day" else row["b_day"]
            fed = a_day == day and b_day == day and row["last_fed_day"] != day
            streak = int(row["streak"])
            prev_best = int(row["best_streak"])
            reward = 0
            if fed:
                streak = streak + 1 if row["last_fed_day"] == yesterday else 1
                best = max(prev_best, streak)
                await db.execute(
                    f"UPDATE pets SET {side} = ?, streak = ?, best_streak = ?, "
                    "last_fed_day = ?, lost_streak = 0, lost_ts = 0 WHERE id = ?",
                    (day, streak, best, day, row["id"]),
                )
                reward = int((rewards or {}).get(streak, 0)) if streak > prev_best else 0
                if reward > 0:
                    for uid in (a, b):
                        await db.execute(
                            "INSERT OR IGNORE INTO users (chat_id, user_id) "
                            "VALUES (?, ?)",
                            (chat_id, uid),
                        )
                        await db.execute(
                            "UPDATE users SET balance = balance + ?, "
                            "earned_total = earned_total + ? "
                            "WHERE chat_id = ? AND user_id = ?",
                            (reward, reward, chat_id, uid),
                        )
                        await db.execute(
                            "INSERT INTO ledger (chat_id, user_id, amount, reason) "
                            "VALUES (?, ?, ?, ?)",
                            (chat_id, uid, reward,
                             f"питомец: серия {streak} дн."),
                        )
            elif row[side] != day:
                await db.execute(
                    f"UPDATE pets SET {side} = ? WHERE id = ?", (day, row["id"])
                )
            else:
                return {"fed": False, "streak": streak, "prev_best": prev_best,
                        "reward": 0, "pet": row}
            await db.commit()
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (row["id"],))
            pet = await cur.fetchone()
            return {"fed": fed, "streak": streak, "prev_best": prev_best,
                    "reward": reward, "pet": pet}

    async def sweep_lost_pets(
        self, yesterday: str, now_ts: float,
    ) -> list[aiosqlite.Row]:
        """Сбросить пропущенные серии, сохранив самого питомца и его прогресс.

        Прежняя серия остаётся в legacy-полях lost_streak/lost_ts.
        Возвращает питомцев, у которых серия сброшена в этом проходе.
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT * FROM pets WHERE status = 'active' AND streak > 0 "
                "AND last_fed_day IS NOT NULL AND last_fed_day < ?",
                (yesterday,),
            )
            rows = list(await cur.fetchall())
            if not rows:
                return []
            ids = [int(r["id"]) for r in rows]
            marks = ",".join("?" * len(ids))
            await db.execute(
                f"UPDATE pets SET lost_streak = streak, lost_ts = ?, streak = 0 "
                f"WHERE id IN ({marks})",
                (now_ts, *ids),
            )
            await db.commit()
            cur = await db.execute(
                f"SELECT * FROM pets WHERE id IN ({marks}) ORDER BY chat_id, id",
                ids,
            )
            return list(await cur.fetchall())

    async def restore_pet(
        self, pet_id: int, payer_id: int, price: int,
        now_ts: float, window_seconds: float, yesterday: str,
    ) -> tuple[str, int, aiosqlite.Row | None]:
        """Совместимый API восстановления серии из 2.x, не пользовательский сценарий 3.0.

        Возвращает (статус, баланс плательщика, питомец):
        "ok", "nothing" (возвращать нечего), "expired" (окно прошло),
        "insufficient" (не хватает ирисок).
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,))
            row = await cur.fetchone()
            if row is None or row["status"] != "active" or int(row["lost_streak"]) <= 0:
                return "nothing", 0, row
            if now_ts - float(row["lost_ts"]) > window_seconds:
                await db.execute(
                    "UPDATE pets SET lost_streak = 0, lost_ts = 0 WHERE id = ?",
                    (pet_id,),
                )
                await db.commit()
                return "expired", 0, row
            cur = await db.execute(
                "SELECT balance FROM users WHERE chat_id = ? AND user_id = ?",
                (row["chat_id"], payer_id),
            )
            urow = await cur.fetchone()
            balance = int(urow["balance"]) if urow else 0
            if balance < price:
                return "insufficient", balance, row
            new_balance = balance - price
            if price > 0:
                await db.execute(
                    "UPDATE users SET balance = ? WHERE chat_id = ? AND user_id = ?",
                    (new_balance, row["chat_id"], payer_id),
                )
                await db.execute(
                    "INSERT INTO ledger (chat_id, user_id, amount, reason) "
                    "VALUES (?, ?, ?, 'питомец: возвращение серии')",
                    (row["chat_id"], payer_id, -price),
                )
            await db.execute(
                "UPDATE pets SET streak = lost_streak, lost_streak = 0, lost_ts = 0, "
                "last_fed_day = ? WHERE id = ?",
                (yesterday, pet_id),
            )
            await db.commit()
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,))
            return "ok", new_balance, await cur.fetchone()

    async def use_pet_freezes(self, yesterday: str) -> list[aiosqlite.Row]:
        """Сохранить пропущенную серию за одну заморозку и засчитать вчерашний день."""
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT * FROM pets WHERE status = 'active' AND streak > 0 "
                "AND freezes > 0 AND last_fed_day IS NOT NULL AND last_fed_day < ?",
                (yesterday,),
            )
            rows = list(await cur.fetchall())
            if not rows:
                return []
            ids = [int(r["id"]) for r in rows]
            marks = ",".join("?" * len(ids))
            await db.execute(
                f"UPDATE pets SET freezes = freezes - 1, last_fed_day = ? "
                f"WHERE id IN ({marks})",
                (yesterday, *ids),
            )
            await db.commit()
            cur = await db.execute(
                f"SELECT * FROM pets WHERE id IN ({marks}) ORDER BY chat_id, id", ids
            )
            return list(await cur.fetchall())

    async def pets_to_remind(self, today: str, yesterday: str) -> list[aiosqlite.Row]:
        """Питомцы под угрозой: кормили вчера, сегодня ещё нет.

        Каждого питомца отмечаем, чтобы напоминание ушло раз в день.
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT * FROM pets WHERE status = 'active' AND streak > 0 "
                "AND last_fed_day = ? AND COALESCE(last_remind_day, '') != ? "
                "ORDER BY chat_id, streak DESC, id",
                (yesterday, today),
            )
            rows = list(await cur.fetchall())
            if rows:
                ids = [int(r["id"]) for r in rows]
                marks = ",".join("?" * len(ids))
                await db.execute(
                    f"UPDATE pets SET last_remind_day = ? WHERE id IN ({marks})",
                    (today, *ids),
                )
                await db.commit()
            return rows
