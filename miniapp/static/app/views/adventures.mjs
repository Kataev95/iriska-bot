/* createAdventureViews: explicit state and controller dependencies; no module-level side effects. */
export function createAdventureViews(env, dependencies = {}) {
  const {duration,resourceQuantity,safe,serverNow,ui,value} = env;
  function weeklyChapter(p) {
    const chapter = p.chapter;
    if (!chapter) return "";
    const trip = p.trip;
    let action;
    if (chapter.stage === 3) {
      action = '<p>✅ Тропа открыта.'+(chapter.shared?" В альбоме есть отметка о совместном походе.":"")+'</p>'+
        '<button class="btn btn-quiet" data-click="studio">Открыть студию</button>';
    } else if (chapter.stage === 2) {
      action = '<button class="btn btn-primary" data-action="chapter_finish" data-code="'+safe(chapter.code)+'">Установить указатель</button>';
    } else if (chapter.stage === 1) {
      const material = ui.config.materials.find(item=>item.code===chapter.ingredient);
      const stocked = resourceQuantity(p, chapter.ingredient)>0;
      action = '<p class="subtitle">На указатель уйдёт 1 материал: '+safe(material?.name||"")+'.</p>'+
        (stocked
          ? '<button class="btn btn-primary" data-action="chapter_craft" data-code="'+safe(chapter.code)+'">Собрать в мастерской</button>'
          : '<p class="subtitle">Выберите поход за нужным материалом ниже.</p>');
    } else if (trip && trip.id === chapter.trip_id) {
      const left = Math.max(0,trip.finish_at-serverNow());
      action = left
        ? '<p class="subtitle" data-chapter-countdown>⏳ '+duration(left)+' до возвращения</p>'
        : '<button class="btn btn-primary" data-action="claim" data-trip="'+trip.id+'">Забрать добычу</button>';
    } else if (trip) {
      action = '<p class="subtitle">Сначала завершите текущий поход ниже.</p>';
    } else if (!p.best_streak) {
      action = '<p class="subtitle">Приключение откроется, когда питомец вылупится.</p>';
    } else {
      const routes = {park:"Короткий за древесиной",ruins:"Дальний за кристаллом"};
      action = '<div class="chapter-routes">'+ui.config.routes.filter(route=>route.code in routes).map(route=>{
        const energy = Math.max(1,route.energy-(p.progression?.effects.trip_energy??(p.profession==="artisan"?3:0)));
        const locked = p.trips_remaining===0 || p.food<20 || p.energy<energy;
        return '<button class="btn btn-primary" data-action="chapter_start" data-code="'+safe(route.code)+
          '" data-chapter="'+safe(chapter.code)+'" '+(locked?'disabled':'')+'>'+
          safe(routes[route.code])+' · '+duration(route.seconds)+'</button>';
      }).join("")+'</div>'+
        '<p class="subtitle">'+(p.trips_remaining===0?"Лимит походов на сегодня исчерпан.":"Для выхода нужно 20 сытости и достаточно энергии с учётом навыков.")+'</p>';
    }
    return '<section class="panel weekly-chapter"><div class="eyebrow">ПРИКЛЮЧЕНИЕ НЕДЕЛИ</div>'+
      '<h2 class="h2">🍂 '+safe(chapter.title)+'</h2>'+
      '<p class="subtitle">Помогите питомцу открыть старую тропу. Награда — рамка «Хранитель тропы» и запись в альбоме.</p>'+
      '<ol class="chapter-steps" aria-label="Ход приключения">'+
      ["Добыть материал","Собрать указатель","Открыть тропу"].map((label,index)=>
        '<li '+(index===chapter.stage?'aria-current="step"':'')+'>'+(index<chapter.stage?'✅ ':'')+label+'</li>').join("")+
      '</ol>'+action+'</section>';
  }

  function routeLoot(route, p) {
    if (!route) return '<span class="muted">Нет данных</span>';
    const loot = p?.house_route_loot?.[route.code] || route.loot || {};
    return ui.config.materials.filter(m => loot[m.code] > 0).map(m =>
      '<span class="chip material-chip '+safe(m.rarity)+'">'+safe(m.icon)+' +'+
      value(loot[m.code])+' '+safe(m.name)+'</span>'
    ).join("");
  }

  function trips(p) {
    return weeklyChapter(p)+tripRoutes(p);
  }

  function tripRoutes(p) {
    if (p.trip) {
      const r = ui.config.routes.find(x => x.code === p.trip.route);
      const left = Math.max(0,p.trip.finish_at-serverNow());
      const title = r ? r.name : "Экспедиция";
      const timeText = left ? Math.ceil(left/60)+' мин до возвращения' : 'Готово к получению';
      return '<div class="section-heading">🧭 Приключения</div><p class="section-lead">Каждый поход приносит опыт и ириски.</p>'+
        '<div class="panel"><div class="eyebrow">ТЕКУЩИЙ ПОХОД</div>'+
        '<div class="card-row"><div class="card-icon">🗺️</div><div class="card-text"><strong>'+safe(title)+'</strong>'+
        '<small data-trip-countdown>⏳ '+timeText+'</small></div></div>'+
        '<div class="route-info"><span class="chip">⭐ '+p.trip.xp+' XP</span><span class="chip">🍬 '+p.trip.coins+'</span></div>'+
        '<p class="route-loot-title">🎒 Материалы после возвращения</p>'+
        '<div class="route-loot">'+routeLoot(r,p)+'</div>'+
        (p.chapter?.trip_id===p.trip.id
          ? '<p class="subtitle">Награда этого похода доступна в карточке главы выше.</p>'
          : left ? '<button class="btn btn-wide" data-click="refresh">🔄 Обновить</button>' :
          '<button class="btn btn-primary btn-wide" data-action="claim" data-trip="'+p.trip.id+'">🎁 Забрать награду</button>')+
        '</div>';
    }
    return '<div class="section-heading">🧭 Приключения</div>'+
      '<p class="section-lead">Выбирай маршрут, собирай награды и повышай уровень питомца.</p>'+
      '<div class="notice">🎟 Походов осталось сегодня: <b>'+value(p.trips_remaining ?? 3)+'/3</b></div>'+

      ui.config.routes.map(r => {
        const bonusXp = Math.floor(r.xp*(p.progression?.effects.trip_xp_percent??(p.profession==="explorer"?120:100))/100);
        const energy = Math.max(1,r.energy-(p.progression?.effects.trip_energy??(p.profession==="artisan"?3:0)));
        const coins = r.coins+(p.progression?.effects.trip_coins??(p.profession==="merchant"?1:0));
        const time = r.seconds<3600 ? r.seconds/60+' мин' : r.seconds/3600+' ч';
        const limited = p.trips_remaining === 0;
        const locked = limited || p.food<20 || p.energy<energy;
        return '<div class="panel route"><div class="card-row"><div class="card-icon">'+
          safe(r.name.split(" ")[0])+'</div><div class="card-text"><strong>'+
          safe(r.name)+'</strong><small>Приключение · '+time+'</small></div></div>'+
          '<div class="route-info"><span class="chip">⚡ '+energy+'</span>'+
          '<span class="chip">⭐ '+bonusXp+' XP</span><span class="chip">🍬 '+coins+'</span></div>'+
          '<div class="route-loot">🎒 '+routeLoot(r,p)+'</div>'+
          '<button class="btn btn-primary" data-action="start" data-code="'+safe(r.code)+'" '+
          (locked?'disabled':'')+'>'+(limited?'🔒 Лимит походов на сегодня':locked?'🔒 Мало энергии или еды':'🧭 Отправиться')+'</button></div>';
      }).join("");
  }

  function tasks(p) {
    const claimable = p.daily.some(x=>x.done&&!x.claimed);
    const done = p.daily.filter(x=>x.done).length;
    const count = p.daily.length;
    return '<div class="section-heading">📋 Ежедневные задания</div>'+
      '<p class="section-lead">Выполняйте действия вдвоём. Опыт общий у питомца.</p>'+
      '<div class="panel task-summary"><div class="row"><strong>🌟 Прогресс дня</strong>'+
         '<span class="chip chip-green">'+done+' / '+count+'</span></div>'+
         '<progress class="game-progress task-progress" aria-label="Выполненные задания" max="'+Math.max(1,count)+'" value="'+done+'">'+done+' / '+count+'</progress>'+
         '<p class="subtitle">'+(done===count?'Все задания выполнены!':'Продолжай ухаживать и путешествовать')+'</p></div>'+
      p.daily.map(t=>'<div class="panel"><div class="card-row"><div class="card-icon">'+
        (t.claimed?'🎁':t.done?'✅':'▫️')+'</div><div class="card-text"><strong>'+
        safe(t.name)+'</strong><small>'+ (t.claimed?'Награда получена':t.done?'Готово к получению':'Ещё не выполнено')+
        '</small></div><div class="card-end">+'+t.xp+' XP</div></div></div>').join("")+
      (claimable?'<button class="btn btn-cyan btn-wide" data-action="daily">🎁 Забрать весь опыт</button>':
      '<div class="notice">'+(p.daily.every(t=>t.claimed)
        ? "✅ Все награды получены. Новые задания будут завтра."
        : "✨ Выполняй задания, чтобы получить опыт. Новые задания — завтра.")+'</div>');
  }
  return {weeklyChapter,routeLoot,trips,tripRoutes,tasks};
}
