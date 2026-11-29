"""StatisticsRepository: one domain, composed over the shared database connection."""

from __future__ import annotations
import aiosqlite

from storage.base import Repository


class StatisticsRepository(Repository):
    async def try_count_message(
        self,
        *,
        chat_id: int,
        user_id: int,
        username: str | None,
        first_name: str | None,
        day: str,
        msg_hash: str,
        now_ts: float,
        cooldown: float,
        per_iriska: int,
        weight: int = 1,
        dedupe: bool = True,
    ) -> tuple[bool, int]:
        """Пробует засчитать сообщение.

        Возвращает (засчитано ли, сколько ирисок начислено этим сообщением).
        Антинакрутка опциональна: cooldown <= 0 отключает паузу между
        зачётами, dedupe=False разрешает повторы одного сообщения подряд.

        weight — вклад сообщения в прогресс к ириске (бонусные часы: 2).
        Счётчики сообщений (total_counted, daily_stats) всегда растут на 1.
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT progress, last_counted_ts, last_msg_hash FROM users "
                "WHERE chat_id = ? AND user_id = ?",
                (chat_id, user_id),
            )
            row = await cur.fetchone()
            if row is not None:
                if cooldown > 0 and now_ts - row["last_counted_ts"] < cooldown:
                    return False, 0
                if dedupe and row["last_msg_hash"] == msg_hash:
                    return False, 0
                progress = row["progress"] + max(weight, 1)
            else:
                progress = max(weight, 1)

            accrued = 0
            if per_iriska > 0:
                accrued = progress // per_iriska
                progress = progress % per_iriska

            await db.execute(
                """
                INSERT INTO users (chat_id, user_id, username, first_name,
                                   total_counted, balance, earned_total, progress,
                                   last_counted_ts, last_msg_hash)
                VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                ON CONFLICT (chat_id, user_id) DO UPDATE SET
                    username        = excluded.username,
                    first_name      = excluded.first_name,
                    total_counted   = total_counted + 1,
                    balance         = balance + excluded.balance,
                    earned_total    = earned_total + excluded.earned_total,
                    progress        = excluded.progress,
                    last_counted_ts = excluded.last_counted_ts,
                    last_msg_hash   = excluded.last_msg_hash
                """,
                (chat_id, user_id, username, first_name,
                 accrued, accrued, progress, now_ts, msg_hash),
            )
            await db.execute(
                """
                INSERT INTO daily_stats (chat_id, user_id, day, count)
                VALUES (?, ?, ?, 1)
                ON CONFLICT (chat_id, user_id, day) DO UPDATE SET count = count + 1
                """,
                (chat_id, user_id, day),
            )
            if accrued:
                await db.execute(
                    "INSERT INTO ledger (chat_id, user_id, amount, reason) "
                    "VALUES (?, ?, ?, 'за активность в чате')",
                    (chat_id, user_id, accrued),
                )
            await db.commit()
            return True, accrued

    async def rank(self, chat_id: int, total_counted: int) -> int:
        cur = await self._require().execute(
            "SELECT COUNT(*) + 1 AS r FROM users "
            "WHERE chat_id = ? AND total_counted > ?",
            (chat_id, total_counted),
        )
        row = await cur.fetchone()
        return int(row["r"])

    async def top_alltime(self, chat_id: int, limit: int = 10) -> list[aiosqlite.Row]:
        cur = await self._require().execute(
            "SELECT user_id, username, first_name, total_counted, balance "
            "FROM users WHERE chat_id = ? AND total_counted > 0 "
            "ORDER BY total_counted DESC, user_id LIMIT ?",
            (chat_id, limit),
        )
        return list(await cur.fetchall())

    async def top_since(self, chat_id: int, day_from: str, limit: int = 10) -> list[aiosqlite.Row]:
        cur = await self._require().execute(
            """
            SELECT u.user_id, u.username, u.first_name, SUM(d.count) AS cnt
            FROM daily_stats d
            JOIN users u ON u.chat_id = d.chat_id AND u.user_id = d.user_id
            WHERE d.chat_id = ? AND d.day >= ?
            GROUP BY d.user_id
            ORDER BY cnt DESC, u.user_id
            LIMIT ?
            """,
            (chat_id, day_from, limit),
        )
        return list(await cur.fetchall())

    async def user_count_since(self, chat_id: int, user_id: int, day_from: str) -> int:
        cur = await self._require().execute(
            "SELECT COALESCE(SUM(count), 0) AS c FROM daily_stats "
            "WHERE chat_id = ? AND user_id = ? AND day >= ?",
            (chat_id, user_id, day_from),
        )
        row = await cur.fetchone()
        return int(row["c"])

    async def user_count_on(self, chat_id: int, user_id: int, day: str) -> int:
        cur = await self._require().execute(
            "SELECT COALESCE(SUM(count), 0) AS c FROM daily_stats "
            "WHERE chat_id = ? AND user_id = ? AND day = ?",
            (chat_id, user_id, day),
        )
        row = await cur.fetchone()
        return int(row["c"])

    async def ensure_stats_period(self, period: str) -> str:
        """Инициализирует текущий месяц статистики и возвращает его ключ YYYY-MM."""
        db = self._require()
        async with self._lock:
            await db.execute(
                "INSERT OR IGNORE INTO bot_meta (key, value) VALUES ('stats_period', ?)",
                (period,),
            )
            cur = await db.execute(
                "SELECT value FROM bot_meta WHERE key = 'stats_period'"
            )
            row = await cur.fetchone()
            await db.commit()
            return str(row["value"])

    async def close_stats_period(
        self, expected_period: str, next_period: str, now_ts: float,
    ) -> list[dict] | None:
        """Снимает месячные итоги и обнуляет только рейтинг сообщений.

        Возвращает снимки по чатам. Если другой вызов уже закрыл этот период,
        возвращает None — это защищает от повторного анонса после рестарта.
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT value FROM bot_meta WHERE key = 'stats_period'"
            )
            row = await cur.fetchone()
            if row is None or row["value"] != expected_period:
                return None

            cur = await db.execute("SELECT DISTINCT chat_id FROM users ORDER BY chat_id")
            chat_ids = [int(r["chat_id"]) for r in await cur.fetchall()]
            snapshots: list[dict] = []
            for chat_id in chat_ids:
                cur = await db.execute(
                    "SELECT user_id, username, first_name, total_counted, balance "
                    "FROM users WHERE chat_id = ? AND total_counted > 0 "
                    "ORDER BY total_counted DESC, user_id LIMIT 10",
                    (chat_id,),
                )
                top = [dict(r) for r in await cur.fetchall()]
                cur = await db.execute(
                    "SELECT COUNT(*) AS users, COALESCE(SUM(total_counted), 0) AS msgs, "
                    "COALESCE(SUM(balance), 0) AS balance "
                    "FROM users WHERE chat_id = ? AND total_counted > 0",
                    (chat_id,),
                )
                totals = dict(await cur.fetchone())
                snapshots.append(
                    {"chat_id": chat_id, "top": top, "totals": totals}
                )

            # Сбрасываем только месячный рейтинг. Валюта, бонусы и прогресс постоянны.
            await db.execute("UPDATE users SET total_counted = 0")
            await db.execute("DELETE FROM daily_stats")
            await db.execute(
                "UPDATE duels SET status = 'cancelled', resolved_ts = ? "
                "WHERE status = 'pending'",
                (now_ts,),
            )
            await db.execute(
                "UPDATE bot_meta SET value = ? WHERE key = 'stats_period'",
                (next_period,),
            )
            await db.commit()
            return snapshots
