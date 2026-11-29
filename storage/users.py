"""UsersRepository: one domain, composed over the shared database connection."""

from __future__ import annotations
import aiosqlite

from storage.base import Repository


class UsersRepository(Repository):
    async def ensure_user(
        self, chat_id: int, user_id: int,
        username: str | None, first_name: str | None,
    ) -> None:
        db = self._require()
        async with self._lock:
            await db.execute(
                """
                INSERT INTO users (chat_id, user_id, username, first_name)
                VALUES (?, ?, ?, ?)
                ON CONFLICT (chat_id, user_id) DO UPDATE SET
                    username = excluded.username,
                    first_name = excluded.first_name
                """,
                (chat_id, user_id, username, first_name),
            )
            await db.commit()

    async def get_user(self, chat_id: int, user_id: int) -> aiosqlite.Row | None:
        cur = await self._require().execute(
            "SELECT * FROM users WHERE chat_id = ? AND user_id = ?",
            (chat_id, user_id),
        )
        return await cur.fetchone()

    async def find_by_username(self, chat_id: int, username: str) -> aiosqlite.Row | None:
        cur = await self._require().execute(
            "SELECT * FROM users WHERE chat_id = ? AND lower(username) = lower(?)",
            (chat_id, username.lstrip("@")),
        )
        return await cur.fetchone()

    async def known_chats(self) -> list[int]:
        """Чаты, где бот уже вёл статистику (для анонсов)."""
        cur = await self._require().execute(
            "SELECT DISTINCT chat_id FROM users"
        )
        return [int(r["chat_id"]) for r in await cur.fetchall()]

    async def chat_totals(self, chat_id: int) -> aiosqlite.Row:
        cur = await self._require().execute(
            "SELECT COUNT(*) AS users, "
            "COALESCE(SUM(total_counted), 0) AS msgs, "
            "COALESCE(SUM(balance), 0) AS balance, "
            "COALESCE(SUM(earned_total), 0) AS earned "
            "FROM users WHERE chat_id = ? AND total_counted > 0",
            (chat_id,),
        )
        return await cur.fetchone()

    async def adjust_balance(
        self, chat_id: int, user_id: int, amount: int,
        reason: str, admin_id: int | None, earned: int | None = None,
    ) -> tuple[str, int]:
        """Изменяет баланс на amount (может быть отрицательным).

        earned — сколько добавить к «всего заработано» (по умолчанию весь
        плюс). Возвраты ставок и покупок передают 0, чтобы не раздувать стату.

        Возвращает (статус, баланс):
        - ("ok", новый баланс)
        - ("not_found", 0) — участник не найден
        - ("insufficient", текущий баланс) — не хватает ирисок для списания
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT balance FROM users WHERE chat_id = ? AND user_id = ?",
                (chat_id, user_id),
            )
            row = await cur.fetchone()
            if row is None:
                return "not_found", 0
            new_balance = row["balance"] + amount
            if new_balance < 0:
                return "insufficient", int(row["balance"])
            await db.execute(
                "UPDATE users SET balance = ?, earned_total = earned_total + ? "
                "WHERE chat_id = ? AND user_id = ?",
                (new_balance, max(amount if earned is None else earned, 0),
                 chat_id, user_id),
            )
            await db.execute(
                "INSERT INTO ledger (chat_id, user_id, amount, reason, admin_id) "
                "VALUES (?, ?, ?, ?, ?)",
                (chat_id, user_id, amount, reason, admin_id),
            )
            await db.commit()
            return "ok", new_balance

    async def user_names(self, chat_id: int, user_ids: list[int]) -> dict[int, aiosqlite.Row]:
        if not user_ids:
            return {}
        marks = ",".join("?" * len(user_ids))
        cur = await self._require().execute(
            f"SELECT user_id, username, first_name FROM users "
            f"WHERE chat_id = ? AND user_id IN ({marks})",
            (chat_id, *user_ids),
        )
        return {int(r["user_id"]): r for r in await cur.fetchall()}
