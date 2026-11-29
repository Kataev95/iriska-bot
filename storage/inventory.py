"""InventoryRepository: one domain, composed over the shared database connection."""

from pet_inventory import MATERIALS, RECIPES

from storage.base import Repository


class InventoryRepository(Repository):
    async def inventory_state(self, pet_id):
        """Read-only summary; the Mini App verifies ownership before calling."""
        db = self._require()
        resource_rows = await (
            await db.execute(
                "SELECT material,quantity FROM pet_materials WHERE pet_id=?",
                (pet_id,),
            )
        ).fetchall()
        craft_rows = await (
            await db.execute(
                "SELECT recipe FROM pet_crafts WHERE pet_id=? ORDER BY crafted_at",
                (pet_id,),
            )
        ).fetchall()
        # Fixed shape: old pets simply begin with an empty backpack.
        quantities = {code: 0 for code in MATERIALS}
        for row in resource_rows:
            if row["material"] in quantities:
                quantities[row["material"]] = int(row["quantity"])
        return quantities, [row["recipe"] for row in craft_rows]

    async def craft_trophy(self, pet_id, user_id, recipe_code, now):
        """Atomic craft shared by both owners. No coins involved."""
        recipe = RECIPES.get(recipe_code)
        if recipe is None:
            return "Неизвестный чертёж"
        async with self.database._game_transaction() as db:
            pet = await self.database._game_pet(db, pet_id, user_id)
            if pet is None or not int(pet["best_streak"]):
                return "Питомец недоступен"
            exists = await (
                await db.execute(
                    "SELECT 1 FROM pet_crafts WHERE pet_id=? AND recipe=?",
                    (pet_id, recipe_code),
                )
            ).fetchone()
            if exists:
                return "Эта вещь уже изготовлена"
            # Check every ingredient before making any deductions.
            stocks = {
                row["material"]: int(row["quantity"])
                for row in await (
                    await db.execute(
                        "SELECT material,quantity FROM pet_materials WHERE pet_id=?",
                        (pet_id,),
                    )
                ).fetchall()
            }
            missing = [
                f"{MATERIALS[code].icon} {MATERIALS[code].title}: "
                f"{quantity - stocks.get(code, 0)}"
                for code, quantity in recipe.ingredients
                if stocks.get(code, 0) < quantity
            ]
            if missing:
                return "Не хватает материалов: " + ", ".join(missing)
            for code, quantity in recipe.ingredients:
                cur = await db.execute(
                    "UPDATE pet_materials SET quantity=quantity-? "
                    "WHERE pet_id=? AND material=? AND quantity>=?",
                    (quantity, pet_id, code, quantity),
                )
                if cur.rowcount != 1:
                    raise RuntimeError("Материалы изменились — транзакция отменена")
            await db.execute(
                "INSERT INTO pet_crafts(pet_id,recipe,crafted_at) VALUES(?,?,?)",
                (pet_id, recipe_code, now),
            )
            return f"✅ {recipe.icon} Изготовлено: {recipe.title}. Сувенир общий для вас двоих!"
