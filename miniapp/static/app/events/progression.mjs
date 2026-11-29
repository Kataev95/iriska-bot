/* createProgressionEvents: explicit state and controller dependencies; no module-level side effects. */
export function createProgressionEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,goBack,perform,tap} = dependencies;
  async function handle(target){
    if(target.dataset.buy) {
      const item=ui.config.shop.find(i=>i.code===target.dataset.buy);
      if(item)confirmDialog('Купить '+item.name+'?','С баланса спишется '+item.price+' 🍬. '+item.info,
        ()=>perform("buy",item.code));return true;
    }
    if(target.dataset.click==="growth-back"){tap();goBack();return true;}
    if(ui.tab==="growth"&&target.dataset.skill&&!target.disabled){
      const code=target.dataset.skill,rank=Number(target.dataset.rank);
      const skill=ui.config.progression.skills.find(x=>x.code===code);
      if(skill)confirmDialog("Улучшить "+skill.name+"?","Потратить 1 общее очко навыков. Сброс пока недоступен.",()=>perform("skill_learn",code,{expected_rank:rank}));
      return true;
    }
    if(ui.tab==="growth"&&target.dataset.specialization&&!target.disabled){
      const spec=ui.config.progression.specializations.find(x=>x.code===target.dataset.specialization);
      if(spec)confirmDialog("Выбрать "+spec.name+"?","Общий постоянный выбор. Профессия сохранится.",()=>perform("specialization",spec.code));
      return true;
    }
    if(ui.tab==="growth"&&target.dataset.levelClaim&&!target.disabled){
      await perform("level_claim","",{level:Number(target.dataset.levelClaim)});return true;
    }
    if(target.dataset.profession) {
      const job=ui.config.professions.find(j=>j.code===target.dataset.profession);
      if(job)confirmDialog('Профессия '+job.name,'Выбор для двоих. Изменить пока нельзя.',
        ()=>perform("profession",job.code));return true;
    }
    if(target.dataset.action) {
      const kind=target.dataset.action,code=target.dataset.code||"";
      const handler=()=>perform(kind,code,
        kind==="claim"?{trip_id:Number(target.dataset.trip)}:
        kind==="chapter_start"?{chapter:target.dataset.chapter}:{});
      if(kind==="start" || kind==="chapter_start")confirmDialog("Отправить питомца в поход?",
        "Поход потратит сытость и энергию. Награда ждёт возвращения.",handler);
      else if(kind==="chapter_craft") confirmDialog(
        "Собрать указатель?", "Один материал спишется из общего рюкзака.", handler);
      else handler();
    }
    return false;
  }
  return {handle};
}
