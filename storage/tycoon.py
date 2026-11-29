"""TycoonRepository: one domain, composed over the shared database connection."""

from pet_business import BUSINESSES, TYCOON_MAX_TAPS, TYCOON_TAP_COOLDOWN, TYCOON_TAP_SECONDS, TYCOON_WORKER_COSTS

from storage.base import Repository


class TycoonRepository(Repository):
    @staticmethod
    def _tycoon_job(row):
        return {
            "id": int(row["id"]), "finish_at": float(row["finish_at"]),
            "quantity": int(row["output_qty"]), "taps": int(row["taps"]),
            "tap_ready_at": float(row["last_tap_at"]) + TYCOON_TAP_COOLDOWN,
        }

    async def hire_tycoon_worker(self, pet_id, user_id, code, expected_level):
        if code not in BUSINESSES or type(expected_level) is not int:
            return "Неверные данные работника"
        async with self.database._game_transaction() as db:
            pet = await self.database._game_pet(db, pet_id, user_id)
            if pet is None or not int(pet["best_streak"]):
                return "Питомец недоступен"
            unit = await (await db.execute(
                "SELECT level FROM pet_business_units WHERE pet_id=? AND business=?",
                (pet_id, code),
            )).fetchone()
            if unit is None:
                return "Сначала постройте предприятие"
            row = await (await db.execute(
                "SELECT level FROM pet_tycoon_workers WHERE pet_id=? AND business=?",
                (pet_id, code),
            )).fetchone()
            level = int(row["level"]) if row else 0
            if expected_level != level:
                return "Работники изменились. Обновите экран"
            if level >= 2:
                return "Команда уже полностью улучшена"
            if level >= int(unit["level"]):
                return "Сначала улучшите оборудование"
            refusal = await self.database._business_deduct(db, pet_id, TYCOON_WORKER_COSTS[code][level])
            if refusal:
                return refusal
            await db.execute(
                "INSERT INTO pet_tycoon_workers(pet_id,business,level) VALUES(?,?,?) "
                "ON CONFLICT(pet_id,business) DO UPDATE SET level=excluded.level",
                (pet_id, code, level+1),
            )
            return "✅ Работник нанят! Новые партии будут производиться быстрее."

    async def tap_tycoon_job(self, pet_id, user_id, code, job_id, expected_taps, now):
        """One server-timed tap on an already paid batch; no direct goods or coins."""
        def response(message, job=None, accepted=False):
            return {"message": message, "job": job, "accepted": accepted}
        if (code not in BUSINESSES or type(job_id) is not int or job_id <= 0
                or type(expected_taps) is not int or not 0 <= expected_taps <= TYCOON_MAX_TAPS):
            return response("Неверные данные нажатия")
        async with self.database._game_transaction() as db:
            pet = await self.database._game_pet(db, pet_id, user_id)
            if pet is None or not int(pet["best_streak"]):
                return response("Питомец недоступен")
            row = await (await db.execute(
                "SELECT j.id,j.finish_at,j.output_qty,u.level,"
                "COALESCE(w.taps,0) AS taps,COALESCE(w.last_tap_at,0) AS last_tap_at "
                "FROM pet_business_jobs j JOIN pet_business_units u "
                "ON u.pet_id=j.pet_id AND u.business=j.business "
                "LEFT JOIN pet_tycoon_work w ON w.job_id=j.id "
                "WHERE j.pet_id=? AND j.business=? AND j.collected_at IS NULL",
                (pet_id, code),
            )).fetchone()
            if row is None:
                return response("Партия уже забрана или не найдена")
            job = self._tycoon_job(row)
            if job["id"] != job_id or job["taps"] != expected_taps:
                return response("Партия обновлена", job)
            if now >= job["finish_at"]:
                return response("Партия уже готова", job)
            if job["taps"] >= TYCOON_MAX_TAPS:
                return response("Лимит ручной работы исчерпан", job)
            if now < job["tap_ready_at"]:
                return response("Подождите немного", job)
            finish = max(now, job["finish_at"] - TYCOON_TAP_SECONDS[int(row["level"])-1])
            await db.execute(
                "UPDATE pet_business_jobs SET finish_at=? WHERE id=?",
                (finish, job_id),
            )
            await db.execute(
                "INSERT INTO pet_tycoon_work(job_id,taps,last_tap_at) VALUES(?,?,?) "
                "ON CONFLICT(job_id) DO UPDATE SET taps=excluded.taps,last_tap_at=excluded.last_tap_at",
                (job_id, expected_taps+1, now),
            )
            job.update(finish_at=finish, taps=expected_taps+1,
                       tap_ready_at=now+TYCOON_TAP_COOLDOWN)
            return response("✅ Партия готова!" if finish <= now else "✅ Работа выполнена", job, True)
