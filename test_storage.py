"""Compatibility and transaction boundaries of the composed storage layer."""
import inspect
import json
import unittest
from pathlib import Path

from db import Database
from storage.base import Repository

CONTRACTS = Path(__file__).resolve().parent / "tests" / "contracts"


class StorageContractTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = Database(":memory:")
        await self.db.connect()

    async def asyncTearDown(self):
        await self.db.close()

    def test_public_api_and_signatures_are_preserved(self):
        expected = json.loads((CONTRACTS / "database_api.json").read_text(encoding="utf-8"))
        actual = {name: str(inspect.signature(value))
                  for name, value in inspect.getmembers(Database, inspect.isfunction)}
        self.assertEqual(actual, expected)

    async def test_schema_is_identical_to_pre_refactor_database(self):
        rows = await (await self.db._require().execute(
            "SELECT type,name,tbl_name,sql FROM sqlite_master "
            "WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name"
        )).fetchall()
        expected = json.loads((CONTRACTS / "database_schema.json").read_text(encoding="utf-8"))
        self.assertEqual([dict(row) for row in rows], expected)

    def test_domains_are_composed_not_chained(self):
        self.assertEqual(Database.__bases__, (object,))
        repositories = [v for v in vars(self.db).values() if isinstance(v, Repository)]
        self.assertEqual(len(repositories), 24)
        for repo in repositories:
            self.assertEqual(type(repo).__bases__, (Repository,))
            self.assertIs(repo.database, self.db)
            self.assertIs(repo._require(), self.db._require())
            self.assertIs(repo._lock, self.db._lock)

    async def test_repository_and_legacy_api_see_the_same_state(self):
        await self.db.users.ensure_user(-100, 101, "tester", "Tester")
        await self.db.adjust_balance(-100, 101, 10, "contract", None)
        self.assertEqual((await self.db.users.get_user(-100, 101))["balance"], 10)
        self.assertEqual((await self.db.get_user(-100, 101))["balance"], 10)

    def test_legacy_connection_attributes_remain_assignable(self):
        connection, lock = self.db._db, self.db._lock
        try:
            self.db._db = None
            with self.assertRaises(RuntimeError):
                self.db.users._require()
            self.db._lock = object()
            self.assertIs(self.db._lock, self.db.game._lock)
        finally:
            self.db._db, self.db._lock = connection, lock

    async def test_cross_domain_writes_share_one_rollback(self):
        await self.db.ensure_user(-100, 101, None, "Tester")
        with self.assertRaisesRegex(RuntimeError, "rollback"):
            async with self.db._game_transaction() as conn:
                await conn.execute("UPDATE users SET balance=17 WHERE user_id=101")
                await self.db.events._require().execute(
                    "INSERT INTO ledger(chat_id,user_id,amount,reason) VALUES(-100,101,17,'test')"
                )
                raise RuntimeError("rollback")
        self.assertEqual((await self.db.get_user(-100, 101))["balance"], 0)
        row = await (await self.db._require().execute("SELECT COUNT(*) FROM ledger")).fetchone()
        self.assertEqual(row[0], 0)


if __name__ == "__main__":
    unittest.main()
