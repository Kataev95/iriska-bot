"""QuizzesRepository: one domain, composed over the shared database connection."""

from __future__ import annotations
import aiosqlite

from storage.base import Repository


class QuizzesRepository(Repository):
    async def create_quiz(
        self, chat_id: int, question: str, answers: list[str],
        display_answer: str, prize: int, created_by: int | None, now_ts: float,
    ) -> int:
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "INSERT INTO quizzes (chat_id, question, answers, display_answer, "
                "prize, created_by, created_ts) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (chat_id, question, "\n".join(answers), display_answer,
                 prize, created_by, now_ts),
            )
            await db.commit()
            return int(cur.lastrowid)

    async def active_quiz(self, chat_id: int) -> aiosqlite.Row | None:
        cur = await self._require().execute(
            "SELECT * FROM quizzes WHERE chat_id = ? AND status = 'active' "
            "ORDER BY id DESC LIMIT 1",
            (chat_id,),
        )
        return await cur.fetchone()

    async def active_quiz_chat_ids(self) -> list[int]:
        cur = await self._require().execute(
            "SELECT DISTINCT chat_id FROM quizzes WHERE status = 'active'"
        )
        return [int(r["chat_id"]) for r in await cur.fetchall()]

    async def try_win_quiz(
        self, quiz_id: int, chat_id: int, user_id: int,
        username: str | None, first_name: str | None, now_ts: float,
    ) -> tuple[str, int, int]:
        """Первый правильный ответ побеждает атомарно.

        Возвращает ("ok", приз, новый баланс) или ("late", 0, 0),
        если викторина уже закрыта (кто-то успел раньше).
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT prize FROM quizzes WHERE id = ? AND status = 'active'",
                (quiz_id,),
            )
            row = await cur.fetchone()
            if row is None:
                return "late", 0, 0
            prize = int(row["prize"])
            await db.execute(
                "UPDATE quizzes SET status = 'won', winner_id = ?, resolved_ts = ? "
                "WHERE id = ?",
                (user_id, now_ts, quiz_id),
            )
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
            cur = await db.execute(
                "SELECT balance FROM users WHERE chat_id = ? AND user_id = ?",
                (chat_id, user_id),
            )
            balance = (await cur.fetchone())["balance"]
            new_balance = balance + prize
            await db.execute(
                "UPDATE users SET balance = ?, earned_total = earned_total + ? "
                "WHERE chat_id = ? AND user_id = ?",
                (new_balance, prize, chat_id, user_id),
            )
            await db.execute(
                "INSERT INTO ledger (chat_id, user_id, amount, reason) "
                "VALUES (?, ?, ?, 'викторина: приз')",
                (chat_id, user_id, prize),
            )
            await db.commit()
            return "ok", prize, new_balance

    async def cancel_quiz(self, quiz_id: int, now_ts: float) -> None:
        db = self._require()
        async with self._lock:
            await db.execute(
                "UPDATE quizzes SET status = 'cancelled', resolved_ts = ? "
                "WHERE id = ? AND status IN ('active', 'queued')",
                (now_ts, quiz_id),
            )
            await db.commit()

    async def cancel_active_quizzes(self, now_ts: float) -> tuple[list[aiosqlite.Row], int]:
        """Останавливает все викторины: активные и очередь.

        Возвращает (активные строки для показа ответов, сколько удалено из очереди).
        """
        db = self._require()
        async with self._lock:
            cur = await db.execute("SELECT * FROM quizzes WHERE status = 'active'")
            active_rows = list(await cur.fetchall())
            cur = await db.execute(
                "SELECT COUNT(*) AS c FROM quizzes WHERE status = 'queued'"
            )
            queued = int((await cur.fetchone())["c"])
            if active_rows or queued:
                await db.execute(
                    "UPDATE quizzes SET status = 'cancelled', resolved_ts = ? "
                    "WHERE status IN ('active', 'queued')",
                    (now_ts,),
                )
                await db.commit()
            return active_rows, queued

    async def enqueue_quizzes(
        self, chat_id: int, items: list[tuple[int, str, list[str], str]],
        created_by: int | None, now_ts: float,
    ) -> int:
        """Добавляет пачку вопросов в очередь чата. items: (приз, вопрос, ответы, показ)."""
        db = self._require()
        async with self._lock:
            total = len(items)
            for i, (prize, question, answers, display) in enumerate(items, 1):
                await db.execute(
                    "INSERT INTO quizzes (chat_id, question, answers, display_answer, "
                    "prize, seq, total, status, created_by, created_ts) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)",
                    (chat_id, question, "\n".join(answers), display,
                     prize, i, total, created_by, now_ts),
                )
            await db.commit()
            return total

    async def activate_next_quiz(self, chat_id: int, now_ts: float) -> aiosqlite.Row | None:
        """Продвигает первый вопрос из очереди в активные (если активного нет)."""
        db = self._require()
        async with self._lock:
            cur = await db.execute(
                "SELECT 1 FROM quizzes WHERE chat_id = ? AND status = 'active' LIMIT 1",
                (chat_id,),
            )
            if await cur.fetchone() is not None:
                return None
            cur = await db.execute(
                "SELECT * FROM quizzes WHERE chat_id = ? AND status = 'queued' "
                "ORDER BY id LIMIT 1",
                (chat_id,),
            )
            row = await cur.fetchone()
            if row is None:
                return None
            await db.execute(
                "UPDATE quizzes SET status = 'active' WHERE id = ?",
                (int(row["id"]),),
            )
            await db.commit()
            return row

    async def queued_count(self, chat_id: int) -> int:
        cur = await self._require().execute(
            "SELECT COUNT(*) AS c FROM quizzes WHERE chat_id = ? AND status = 'queued'",
            (chat_id,),
        )
        return int((await cur.fetchone())["c"])

    async def chats_with_queued(self) -> list[int]:
        cur = await self._require().execute(
            "SELECT DISTINCT chat_id FROM quizzes WHERE status = 'queued'"
        )
        return [int(r["chat_id"]) for r in await cur.fetchall()]
