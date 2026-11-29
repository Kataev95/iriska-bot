"""Single connection, lock and transaction boundary for every repository."""

from __future__ import annotations

import asyncio
import os
from typing import Optional
from contextlib import asynccontextmanager

import aiosqlite
from storage.schema import SCHEMA


class DatabaseConnection:
    def __init__(self, path: str) -> None:
        self.path = path
        self._db: Optional[aiosqlite.Connection] = None
        self._lock = asyncio.Lock()

    async def connect(self) -> None:
        parent = os.path.dirname(self.path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        self._db = await aiosqlite.connect(self.path)
        self._db.row_factory = aiosqlite.Row
        await self._db.execute("PRAGMA journal_mode=WAL")
        # Do not alter an existing players' database without a valid backup.
        cur = await self._db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='pets'"
        )
        if await cur.fetchone() is not None:
            from backup_db import create_consistent_backup
            await create_consistent_backup(self.path, label="pre_migration")
        await self._db.executescript(SCHEMA)

    async def close(self) -> None:
        if self._db is not None:
            await self._db.close()
            self._db = None

    def _require(self) -> aiosqlite.Connection:
        if self._db is None:
            raise RuntimeError("База не инициализирована — вызови connect()")
        return self._db

    @asynccontextmanager
    async def _game_read(self):
        """Stable reads on the shared SQLite connection, without a write transaction."""
        async with self._lock:
            yield self._require()

    @asynccontextmanager
    async def _game_transaction(self):
        async with self._lock:
            db = self._require()
            await db.execute("BEGIN IMMEDIATE")
            try:
                yield db
                await db.commit()
            except BaseException:
                await db.rollback()
                raise
