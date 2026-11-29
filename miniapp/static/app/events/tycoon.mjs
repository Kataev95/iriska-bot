/* createTycoonEvents: explicit state and controller dependencies; no module-level side effects. */
export function createTycoonEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,perform,performTycoonTap,render,tap} = dependencies;
  async function handle(target){
    if (target.dataset.tycoonSelect) {
      if(!ui.busy&&ui.config.businesses.some(b=>b.code===target.dataset.tycoonSelect)){
        ui.businessCode=target.dataset.tycoonSelect;tap();render();
      }
      return true;
    }
    if (target.dataset.tycoonTap) {
      const job=Number(target.dataset.jobId);
      if(Number.isSafeInteger(job)&&job>0)await performTycoonTap(target.dataset.tycoonTap,job);
      return true;
    }
    if (target.dataset.tycoonHire) {
      const unit=ui.config.businesses.find(b=>b.code===target.dataset.tycoonHire);
      if(unit){
        const level=Number(ui.pet.businesses?.units?.[unit.code]?.workers||0);
        const tier=unit.worker_tiers?.[level];
        if(tier){
          const cost=tier.costs.map(item=>{
            const m=ui.config.materials.find(x=>x.code===item.code);
            return (m?.icon||"📦")+" "+item.quantity;
          }).join(", ");
          confirmDialog("Нанять работника?","Общие материалы: "+cost+". Новые партии станут быстрее; текущая не изменится.",
            ()=>perform("tycoon_hire",unit.code,{expected_level:level}));
        }
      }
      return true;
    }
    if (target.dataset.tycoonOrder) {
      const unit=ui.config.businesses.find(b=>b.code===target.dataset.tycoonOrder);
      if(unit){
        const qty=ui.config.tycoon_rules?.order_quantity||2;
        const expectedStock=Number(ui.pet.businesses?.units?.[unit.code]?.stock||0);
        confirmDialog("Выполнить заказ?","С общего склада спишется "+qty+" шт. Ты получишь "+(qty*unit.sell_price)+" 🍬 в пределах дневного лимита.",
          ()=>perform("tycoon_order",unit.code,{expected_stock:expectedStock}));
      }
      return true;
    }
    if (target.dataset.businessBuild) {
      const unit=ui.config.businesses.find(b=>b.code===target.dataset.businessBuild);
      if(unit) {
        const level=Number(ui.pet.businesses?.units?.[unit.code]?.level||0);
        const tier=unit.tiers[level];
        if(tier) {
          const cost=tier.costs.map(item=>{
            const m=ui.config.materials.find(x=>x.code===item.code);
            return (m?.icon||"📦")+" "+item.quantity;
          }).join(", ");
          confirmDialog(level===0?"Построить "+unit.name+"?":"Улучшить "+unit.name+"?",
            "Будут списаны общие ресурсы: "+cost+". Ириски не тратятся.",
            ()=>perform("business_build",unit.code,{expected_level:level}));
        }
      }
      return true;
    }
    if (target.dataset.businessStart) {
      const unit=ui.config.businesses.find(b=>b.code===target.dataset.businessStart);
      if(unit) {
        const cost=unit.inputs.map(item=>{
          const m=ui.config.materials.find(x=>x.code===item.code);
          return (m?.icon||"📦")+" "+item.quantity;
        }).join(", ");
        confirmDialog("Запустить производство?",
          "Ресурсы с общего склада: "+cost+". Товары можно забрать через "+
          window.PetsBusiness.duration(window.PetsBusiness.workerDuration(unit,ui.pet.businesses?.units?.[unit.code]||{},ui.config.tycoon_rules||{},ui.pet.progression?.effects.production_percent??100))+". Можно ускорить партию нажатиями.",
          ()=>perform("business_start",unit.code));
      }
      return true;
    }
    if (target.dataset.businessCollect) {
      const code=target.dataset.businessCollect;
      const job=Number(target.dataset.jobId);
      if(Number.isSafeInteger(job)&&job>0) await perform("business_collect",code,{job_id:job});
      return true;
    }
    if (target.dataset.businessSell) {
      const unit=ui.config.businesses.find(b=>b.code===target.dataset.businessSell);
      if(unit) confirmDialog("Продать товары?",
        "Сервер продаст максимум из доступных товаров в пределах дневного лимита. "+
        "Ириски начисляются лично тому, кто продаёт, без вывода из бота.",
        ()=>perform("business_sell",unit.code));
      return true;
    }
    return false;
  }
  return {handle};
}
