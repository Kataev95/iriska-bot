/* createHubViews: explicit state and controller dependencies; no module-level side effects. */
export function createHubViews(env, dependencies = {}) {
  const {design,icon,safe,serverNow,ui,worldMap} = env;
  function hubCard(route, icon, title, detail) {
    return '<button type="button" class="hub-card" data-tab="'+safe(route)+'">'+
      '<span class="hub-icon" aria-hidden="true">'+design.routeIcon(route)+'</span>'+
      '<span class="hub-copy"><strong>'+safe(title)+'</strong><small>'+safe(detail)+'</small></span>'+
      '<span class="hub-arrow" aria-hidden="true">'+design.icon("arrow")+'</span></button>';
  }

  function hub(title, description, cards) {
    return '<div class="section-heading">'+safe(title)+'</div><p class="section-lead">'+
      safe(description)+'</p><div class="hub-list">'+cards.join("")+'</div>';
  }

  function profile(p) {
    return hub("✨ Профиль питомца","Всё о вашем общем питомце",[
      hubCard("growth","⭐","Развитие","Уровень "+p.level+" · профессия и серия"),
      hubCard("wardrobe","🎀","Гардероб","Аксессуары · "+p.items.length+" вещей"),
      hubCard("studio","🎨","Студия и альбом","Рамки, значки и история")
    ]);
  }

  function world(p) {
    return worldMap.renderMap(p,serverNow(),ui.config,design.phase(p.world_hour));
  }

  function games(p) {
    return hub("🎮 Игры","Развивайтесь вместе и выполняйте задания",[
      hubCard("arcade","🎮","PETS Arcade","Четыре мини-игры, рекорды и опыт"),
      hubCard("business","🏪","PETS Tycoon","Ручная работа, команда, склад и заказы"),
      hubCard("tasks","📋","Задания дня",p.daily.filter(t=>t.claimed).length+" / "+p.daily.length+" наград получено")
    ]);
  }

  function trade(p) {
    return hub("🛒 Торговля","Покупки и обмен в вашем чате",[
      hubCard("shop","🛍","Магазин","Еда, аксессуары и улучшения"),
      hubCard("market","🏪","Рынок","Предложения игроков и ваши объявления")
    ]);
  }

  function club(p) {
    return hub("🏆 Клуб","Коллекции и соревнования питомцев",[
      hubCard("league","🏅","Лига","Достижения и рейтинг недели"),
      hubCard("season","🎟","Сезон","Испытания, титулы и рейтинг сезона")
    ]);
  }

  function quickAccess() {
    return '<div class="quick-access"><button type="button" class="btn btn-quiet" data-tab="inventory">'+icon("bag")+' Рюкзак</button></div>';
  }
  return {hubCard,hub,profile,world,games,trade,club,quickAccess};
}
