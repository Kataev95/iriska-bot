/* createInventoryEvents: explicit state and controller dependencies; no module-level side effects. */
export function createInventoryEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,goToTab,perform,refreshPet,tap} = dependencies;
  async function handle(target){
    if (target.dataset.buildRoom) {
      const room=ui.config.house_rooms.find(r=>r.code===target.dataset.buildRoom);
      if (room) {
        const tier=room.tiers[Number(ui.pet.house_rooms?.[room.code]||0)];
        if (tier) {
          const costText=tier.costs.map(c=>{
            const material=ui.config.materials.find(m=>m.code===c.code);
            return (material?.icon||'📦')+' '+c.quantity;
          }).join(', ');
          confirmDialog('Улучшить '+room.name+'?',
            'Общие материалы будут потрачены: '+costText+'. Улучшение для двоих.',
            ()=>perform("build_room",room.code,
              {expected_level:Number(ui.pet.house_rooms?.[room.code]||0)}));
        }
      }
      return true;
    }
    if (target.dataset.click==="inventory") {tap();goToTab("inventory");return true;}
    if (target.dataset.craft) {
      const recipe=ui.config.recipes.find(x=>x.code===target.dataset.craft);
      if (recipe) {
        const needed=recipe.ingredients.map(i=>{
          const item=ui.config.materials.find(m=>m.code===i.code);
          return (item?.icon||'📦')+' '+i.quantity;
        }).join(", ");
        confirmDialog('Создать '+recipe.name+'?',
          'Будут потрачены общие материалы: '+needed+'. Сувенир один на двоих.',
          ()=>perform("craft",recipe.code));
      }
      return true;
    }
    if (target.dataset.click==="refresh") {await refreshPet({force:true,quiet:false});return true;}
    return false;
  }
  return {handle};
}
