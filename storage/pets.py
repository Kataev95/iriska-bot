"""PetsRepository: one domain, composed over the shared database connection."""

from __future__ import annotations
import aiosqlite

from storage.base import Repository


class PetsRepository(Repository):
    @staticmethod
    def _pair(u1: int, u2: int) -> tuple[int, int]:
        return (u1, u2) if u1 < u2 else (u2, u1)

    async def get_pet(self, pet_id: int) -> aiosqlite.Row | None:
        cur = await self._require().execute(
            "SELECT * FROM pets WHERE id = ?", (pet_id,)
        )
        return await cur.fetchone()

    async def pet_for_pair(
        self, chat_id: int, u1: int, u2: int,
    ) -> aiosqlite.Row | None:
        """Живой питомец (или висящее приглашение) пары в чате."""
        a, b = self._pair(u1, u2)
        cur = await self._require().execute(
            "SELECT * FROM pets WHERE chat_id = ? AND user_a = ? AND user_b = ? "
            "AND status IN ('pending', 'active') ORDER BY id DESC LIMIT 1",
            (chat_id, a, b),
        )
        return await cur.fetchone()

    async def user_pets(self, chat_id: int, user_id: int) -> list[aiosqlite.Row]:
        """Активные питомцы участника: самые длинные серии первыми."""
        cur = await self._require().execute(
            "SELECT * FROM pets WHERE chat_id = ? AND status = 'active' "
            "AND (user_a = ? OR user_b = ?) "
            "ORDER BY streak DESC, best_streak DESC, id",
            (chat_id, user_id, user_id),
        )
        return list(await cur.fetchall())

    async def _active_pet_count(self, chat_id: int, user_id: int) -> int:
        cur = await self._require().execute(
            "SELECT COUNT(*) AS c FROM pets WHERE chat_id = ? AND status = 'active' "
            "AND (user_a = ? OR user_b = ?)",
            (chat_id, user_id, user_id),
        )
        return int((await cur.fetchone())["c"])

    async def expire_pet_invites(self, now_ts: float, ttl: float) -> int:
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "UPDATE pets SET status = 'expired', resolved_ts = ? "
                "WHERE status = 'pending' AND created_ts < ?",
                (now_ts, now_ts - ttl),
            )
            await db.commit()
            return int(cur.rowcount)

    async def create_pet_invite(
        self, chat_id: int, inviter: int, target: int, species: str,
        now_ts: float, max_per_user: int,
    ) -> tuple[str, aiosqlite.Row | None]:
        """Приглашение завести питомца. Возвращает (статус, строка питомца):

        - ("ok", новое приглашение);
        - ("exists", питомец или приглашение, которое уже есть у пары);
        - ("limit_inviter" | "limit_target", None) — у кого-то уже максимум.
        """
        a, b = self._pair(inviter, target)
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT * FROM pets WHERE chat_id = ? AND user_a = ? AND user_b = ? "
                "AND status IN ('pending', 'active') LIMIT 1",
                (chat_id, a, b),
            )
            row = await cur.fetchone()
            if row is not None:
                return "exists", row
            if max_per_user > 0:
                if await self._active_pet_count(chat_id, inviter) >= max_per_user:
                    return "limit_inviter", None
                if await self._active_pet_count(chat_id, target) >= max_per_user:
                    return "limit_target", None
            cur = await db.execute(
                "INSERT INTO pets (chat_id, user_a, user_b, invited_by, species, "
                "created_ts) VALUES (?, ?, ?, ?, ?, ?)",
                (chat_id, a, b, inviter, species, now_ts),
            )
            pet_id = int(cur.lastrowid)
            await db.commit()
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,))
            return "ok", await cur.fetchone()

    async def answer_pet_invite(
        self, pet_id: int, user_id: int, accept: bool,
        now_ts: float, ttl: float, max_per_user: int,
    ) -> tuple[str, aiosqlite.Row | None]:
        """Ответ на приглашение.

        Принять может только приглашённый; отказаться — он же, а пригласивший
        может отозвать приглашение. Статусы: "accepted", "declined",
        "cancelled", "not_yours", "gone" (уже решено или нет), "expired",
        "limit" (у кого-то уже максимум питомцев).
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,))
            row = await cur.fetchone()
            if row is None or row["status"] != "pending":
                return "gone", row
            if user_id not in (row["user_a"], row["user_b"]):
                return "not_yours", row
            if now_ts - float(row["created_ts"]) > ttl:
                await db.execute(
                    "UPDATE pets SET status = 'expired', resolved_ts = ? WHERE id = ?",
                    (now_ts, pet_id),
                )
                await db.commit()
                return "expired", row
            is_inviter = user_id == row["invited_by"]
            if not accept:
                status = "cancelled" if is_inviter else "declined"
                await db.execute(
                    "UPDATE pets SET status = 'declined', resolved_ts = ? WHERE id = ?",
                    (now_ts, pet_id),
                )
                await db.commit()
                return status, row
            if is_inviter:
                return "not_yours", row
            if max_per_user > 0:
                for uid in (row["user_a"], row["user_b"]):
                    if await self._active_pet_count(row["chat_id"], uid) >= max_per_user:
                        return "limit", row
            await db.execute(
                "UPDATE pets SET status = 'active', resolved_ts = ? WHERE id = ?",
                (now_ts, pet_id),
            )
            await db.commit()
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,))
            return "accepted", await cur.fetchone()

    async def rename_pet(self, pet_id: int, name: str) -> None:
        db = self._require()
        async with self._lock:
            await db.execute(
                "UPDATE pets SET name = ? WHERE id = ?", (name or None, pet_id)
            )
            await db.commit()

    async def abandon_pet(self, pet_id: int, user_id: int, now_ts: float) -> bool:
        """Отпустить питомца (может любой из пары). False — нечего отпускать."""
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "UPDATE pets SET status = 'abandoned', resolved_ts = ? "
                "WHERE id = ? AND status = 'active' AND (user_a = ? OR user_b = ?)",
                (now_ts, pet_id, user_id, user_id),
            )
            await db.commit()
            return bool(cur.rowcount)

    async def top_pets(self, chat_id: int, limit: int = 10) -> list[aiosqlite.Row]:
        cur = await self._require().execute(
            "SELECT * FROM pets WHERE chat_id = ? AND status = 'active' "
            "AND best_streak > 0 ORDER BY xp DESC, best_streak DESC, id LIMIT ?",
            (chat_id, limit),
        )
        return list(await cur.fetchall())
