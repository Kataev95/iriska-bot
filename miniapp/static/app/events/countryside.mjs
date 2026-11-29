/* createCountrysideEvents: explicit state and controller dependencies; no module-level side effects. */
export function createCountrysideEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,goBack,perform,render,tap} = dependencies;
  async function handle(target){
    if (target.dataset.click==="country-back") {tap();goBack();return true;}
    if (ui.busy && (ui.tab==="farm"||ui.tab==="fishing")) return true;
    if (target.dataset.countrySeed && ui.tab==="farm") {
      if(ui.config.countryside.crops.some(d=>d.code===target.dataset.countrySeed)){
        ui.seedCode=target.dataset.countrySeed;tap();render();
      }
      return true;
    }
    if (target.dataset.farmPlant && ui.tab==="farm") {
      const code=target.dataset.farmPlant, crop=ui.config.countryside.crops.find(d=>d.code===code);
      const slot=Number(target.dataset.slot), version=Number(target.dataset.version);
      if(crop&&Number.isSafeInteger(slot)&&Number.isSafeInteger(version)){
        confirmDialog("Посадить "+crop.name+"?","С твоего баланса спишется "+crop.price+" 🍬. Урожай будет общим.",
          ()=>perform("farm_plant",code,{slot,version}));
      }
      return true;
    }
    if ((target.dataset.farmWater||target.dataset.farmHarvest) && ui.tab==="farm") {
      await perform(target.dataset.farmWater?"farm_water":"farm_harvest","",{slot:Number(target.dataset.slot),version:Number(target.dataset.version)});
      return true;
    }
    if (target.dataset.fishCast!==undefined && ui.tab==="fishing") {
      await perform("fish_cast","",{expected_last:Number(target.dataset.fishCast)});return true;
    }
    if (target.dataset.fishReel && ui.tab==="fishing") {
      await perform("fish_reel","",{cast_id:Number(target.dataset.fishReel)});return true;
    }
    if (target.dataset.countryUpgrade && ["farm","fishing"].includes(ui.tab)) {
      const kind=target.dataset.countryUpgrade, level=Number(target.dataset.level);
      const tier=ui.config.countryside.upgrades[kind]?.[level-1];
      if(tier){
        const cost=tier.costs.map(x=>(ui.config.materials.find(m=>m.code===x.code)?.name||x.code)+": "+x.quantity).join(", ");
        confirmDialog("Улучшить до уровня "+(level+1)+"?","Общие материалы: "+cost+".",
          ()=>perform("country_upgrade",kind,{expected_level:level}));
      }
      return true;
    }
    if (target.dataset.countrySell && ["farm","fishing"].includes(ui.tab)) {
      const kind=target.dataset.goodsKind, code=target.dataset.countrySell, stock=Number(target.dataset.stock);
      const d=(kind==="crop"?ui.config.countryside.crops:ui.config.countryside.fish).find(x=>x.code===code);
      if(d){
        const qty=Math.min(stock,Math.floor(ui.pet.countryside.sales_remaining/d.sell));
        if(qty>0)confirmDialog("Продать "+d.name+"?","Со склада уйдёт до "+qty+" шт. Ты получишь до "+qty*d.sell+" 🍬 в пределах лимита.",
          ()=>perform("country_sell",code,{goods_kind:kind,expected_stock:stock}));
      }
      return true;
    }
    return false;
  }
  return {handle};
}
