"""MigrationsRepository: one domain, composed over the shared database connection."""

from __future__ import annotations

from pet_game import legacy_xp

from storage.base import Repository


class MigrationsRepository(Repository):
    async def _migrate(self) -> None:
        """Догоняющие миграции для баз, созданных старыми версиями бота."""
        db = self._require()
        cur = await db.execute("PRAGMA table_info(users)")
        cols = {row["name"] for row in await cur.fetchall()}
        if "last_bonus_day" not in cols:
            await db.execute("ALTER TABLE users ADD COLUMN last_bonus_day TEXT")
        if "bonus_streak" not in cols:
            await db.execute(
                "ALTER TABLE users ADD COLUMN bonus_streak INTEGER NOT NULL DEFAULT 0"
            )
        # Сторож подписки: когда и сколько выдали, сколько было отписок,
        # до какого момента бонус закрыт за нарушения.
        if "bonus_claimed_ts" not in cols:
            await db.execute(
                "ALTER TABLE users ADD COLUMN bonus_claimed_ts REAL NOT NULL DEFAULT 0"
            )
        if "bonus_claimed_amount" not in cols:
            await db.execute(
                "ALTER TABLE users ADD COLUMN bonus_claimed_amount "
                "INTEGER NOT NULL DEFAULT 0"
            )
        if "bonus_violations" not in cols:
            await db.execute(
                "ALTER TABLE users ADD COLUMN bonus_violations "
                "INTEGER NOT NULL DEFAULT 0"
            )
        if "bonus_blocked_until" not in cols:
            await db.execute(
                "ALTER TABLE users ADD COLUMN bonus_blocked_until "
                "REAL NOT NULL DEFAULT 0"
            )
        # 🐾 Питомцы 2.0: шкалы ухода, аксессуары, заморозки, домик, события.
        cur = await db.execute("PRAGMA table_info(pets)")
        pcols = {row["name"] for row in await cur.fetchall()}
        for col, ddl in (
            ("food", "REAL NOT NULL DEFAULT 80"),
            ("joy", "REAL NOT NULL DEFAULT 80"),
            ("energy", "REAL NOT NULL DEFAULT 80"),
            ("care_ts", "REAL NOT NULL DEFAULT 0"),
            ("items", "TEXT NOT NULL DEFAULT ''"),
            ("worn", "TEXT NOT NULL DEFAULT ''"),
            ("freezes", "INTEGER NOT NULL DEFAULT 0"),
            ("house", "INTEGER NOT NULL DEFAULT 0"),
            ("next_event_ts", "REAL NOT NULL DEFAULT 0"),
            ("events_day", "TEXT"),
            ("events_count", "INTEGER NOT NULL DEFAULT 0"),
        ):
            if pcols and col not in pcols:
                await db.execute(f"ALTER TABLE pets ADD COLUMN {col} {ddl}")
        cur = await db.execute("PRAGMA table_info(quizzes)")
        qcols = {row["name"] for row in await cur.fetchall()}
        if qcols and "seq" not in qcols:
            await db.execute(
                "ALTER TABLE quizzes ADD COLUMN seq INTEGER NOT NULL DEFAULT 1"
            )
        if qcols and "total" not in qcols:
            await db.execute(
                "ALTER TABLE quizzes ADD COLUMN total INTEGER NOT NULL DEFAULT 1"
            )

    async def _migrate_pet_game(self):
        db = self._require()
        cols = {
            r["name"]
            for r in await (await db.execute("PRAGMA table_info(pets)")).fetchall()
        }
        if "xp" not in cols:
            await db.execute(
                "ALTER TABLE pets ADD COLUMN xp INTEGER NOT NULL DEFAULT 0"
            )
        if "profession" not in cols:
            await db.execute(
                "ALTER TABLE pets ADD COLUMN profession TEXT NOT NULL DEFAULT ''"
            )
        await db.executescript("""
            CREATE TABLE IF NOT EXISTS pet_trips (
                id INTEGER PRIMARY KEY, pet_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
                day TEXT NOT NULL, route TEXT NOT NULL, started_at REAL NOT NULL,
                finish_at REAL NOT NULL, xp INTEGER NOT NULL, coins INTEGER NOT NULL,
                claimed_at REAL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS pet_trip_active ON pet_trips(pet_id)
                WHERE claimed_at IS NULL;
            CREATE INDEX IF NOT EXISTS pet_trip_daily ON pet_trips(user_id, day);
            CREATE INDEX IF NOT EXISTS idx_pet_trips_history ON pet_trips(pet_id,claimed_at);
            CREATE INDEX IF NOT EXISTS idx_pets_owner_a_active ON pets(user_a,streak DESC,id DESC) WHERE status='active';
            CREATE INDEX IF NOT EXISTS idx_pets_owner_b_active ON pets(user_b,streak DESC,id DESC) WHERE status='active';
            CREATE TABLE IF NOT EXISTS pet_chapters (
                pet_id INTEGER NOT NULL, chapter TEXT NOT NULL,
                trip_id INTEGER NOT NULL UNIQUE, claimed_by INTEGER,
                crafted_at REAL, crafted_by INTEGER,
                finished_at REAL, finished_by INTEGER, shared INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY(pet_id, chapter)
            );
            CREATE TABLE IF NOT EXISTS pet_chapter_announcements (
                chat_id INTEGER NOT NULL, chapter TEXT NOT NULL,
                PRIMARY KEY(chat_id, chapter)
            );
            CREATE TABLE IF NOT EXISTS pet_daily_activity (
                pet_id INTEGER NOT NULL, day TEXT NOT NULL, user_id INTEGER NOT NULL,
                kind TEXT NOT NULL, PRIMARY KEY(pet_id, day, user_id, kind)
            );
            CREATE TABLE IF NOT EXISTS pet_daily_claims (
                pet_id INTEGER NOT NULL, day TEXT NOT NULL, task TEXT NOT NULL,
                PRIMARY KEY(pet_id, day, task)
            );
            -- Materials belong to the shared pet, not one of its owners.
            CREATE TABLE IF NOT EXISTS pet_materials (
                pet_id INTEGER NOT NULL,
                material TEXT NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0),
                PRIMARY KEY(pet_id, material)
            );
            -- Only one drop receipt per expedition/material for transparent audit.
            CREATE TABLE IF NOT EXISTS pet_material_drops (
                trip_id INTEGER NOT NULL,
                material TEXT NOT NULL,
                quantity INTEGER NOT NULL CHECK(quantity > 0),
                PRIMARY KEY(trip_id, material)
            );
            -- Crafting a trophy is one-time and shared by both owners.
            CREATE TABLE IF NOT EXISTS pet_crafts (
                pet_id INTEGER NOT NULL,
                recipe TEXT NOT NULL,
                crafted_at REAL NOT NULL,
                PRIMARY KEY(pet_id, recipe)
            );
            CREATE INDEX IF NOT EXISTS idx_pet_crafts_pet ON pet_crafts(pet_id);
            -- Existing pets.house is still the purchased base house.
            CREATE TABLE IF NOT EXISTS pet_house_rooms (
                pet_id INTEGER NOT NULL,
                room TEXT NOT NULL,
                level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 2),
                built_at REAL NOT NULL,
                PRIMARY KEY(pet_id, room)
            );
            -- Historical audit of completed upgrades, exactly once per tier.
            CREATE TABLE IF NOT EXISTS pet_house_upgrades (
                pet_id INTEGER NOT NULL,
                room TEXT NOT NULL,
                level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 2),
                user_id INTEGER NOT NULL,
                created_at REAL NOT NULL,
                PRIMARY KEY(pet_id, room, level)
            );
            -- One use per shared pet / room / local calendar day.
            CREATE TABLE IF NOT EXISTS pet_room_uses (
                pet_id INTEGER NOT NULL,
                room TEXT NOT NULL,
                day TEXT NOT NULL,
                user_id INTEGER NOT NULL,
                used_at REAL NOT NULL,
                PRIMARY KEY(pet_id, room, day)
            );
        """)
        marker = await (
            await db.execute("SELECT value FROM bot_meta WHERE key='pets3_migrated'")
        ).fetchone()
        if marker is None:
            rows = await (await db.execute("SELECT * FROM pets")).fetchall()
            for row in rows:
                best = max(row["best_streak"], row["streak"], row["lost_streak"])
                await db.execute(
                    "UPDATE pets SET xp=MAX(xp, ?), best_streak=? WHERE id=?",
                    (legacy_xp(best), best, row["id"]),
                )
            await db.execute(
                "INSERT INTO bot_meta(key,value) VALUES('pets3_migrated','1')"
            )
        await self.database._migrate_business()
        await self.database._migrate_countryside()
        await self.database._migrate_arcade()
        await self.database._migrate_progression()
        await self.database._migrate_seasons()
        await self.database._migrate_studio()
