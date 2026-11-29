"""PetMediaRepository: one domain, composed over the shared database connection."""

from __future__ import annotations
import aiosqlite

from storage.base import Repository


class PetMediaRepository(Repository):
    PET_FIELDS = frozenset({
        "food", "joy", "energy", "care_ts", "items", "worn", "freezes", "house",
        "next_event_ts", "events_day", "events_count",
    })

    async def update_pet(self, pet_id: int, **fields) -> aiosqlite.Row | None:
        """Обновить поля ухода питомца (только из белого списка)."""
        bad = set(fields) - self.PET_FIELDS
        if bad:
            raise ValueError(f"нельзя менять поля питомца: {bad}")
        db = self._require()
        async with self._lock:
            if fields:
                sets = ", ".join(f"{k} = ?" for k in fields)
                await db.execute(
                    f"UPDATE pets SET {sets} WHERE id = ?", (*fields.values(), pet_id)
                )
                await db.commit()
            cur = await db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,))
            return await cur.fetchone()

    async def get_pet_media(self, key: str) -> str | None:
        cur = await self._require().execute(
            "SELECT file_id FROM pet_media WHERE key = ?", (key,)
        )
        row = await cur.fetchone()
        return row["file_id"] if row else None

    async def set_pet_media(self, key: str, file_id: str) -> None:
        db = self._require()
        async with self._lock:
            await db.execute(
                "INSERT INTO pet_media (key, file_id) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET file_id = excluded.file_id",
                (key, file_id),
            )
            await db.commit()

    async def drop_pet_media(self, key: str) -> None:
        db = self._require()
        async with self._lock:
            await db.execute("DELETE FROM pet_media WHERE key = ?", (key,))
            await db.commit()

    async def get_pet_action(self, pet_id: int, user_id: int, action: str) -> float:
        cur = await self._require().execute(
            "SELECT ts FROM pet_actions WHERE pet_id = ? AND user_id = ? AND action = ?",
            (pet_id, user_id, action),
        )
        row = await cur.fetchone()
        return float(row["ts"]) if row else 0.0

    async def set_pet_action(
        self, pet_id: int, user_id: int, action: str, ts: float,
    ) -> None:
        db = self._require()
        async with self._lock:
            await db.execute(
                "INSERT INTO pet_actions (pet_id, user_id, action, ts) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(pet_id, user_id, action) DO UPDATE SET ts = excluded.ts",
                (pet_id, user_id, action, ts),
            )
            await db.commit()
