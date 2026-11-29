/* createHomeViews: explicit state and controller dependencies; no module-level side effects. */
export function createHomeViews(env, dependencies = {}) {
  const {design,duration,icon,life,safe,serverNow,ui} = env;
  const {hubCard} = dependencies;
  function renderPicker() {
    if (ui.pets.length < 2) return "";
    const options = ui.picker ? '<div>'+ui.pets.map(p=>
      '<button class="picker-item" data-pet="'+p.id+'">🐾 '+safe(p.name)+' · 🔥 '+p.streak+'</button>'
    ).join("")+'</div>' : "";
    return '<div class="picker-container"><button class="picker" data-click="picker">🐾 '+
      safe(ui.pet?.name || "Питомцы")+' ▾</button>'+options+'</div>';
  }

  function hero(p) {
    const frameCodes=["classic","grove","neon","atelier","champion","cosmos","trailkeeper"];
    const stickerIcons={paw:"🐾",compass:"🧭",heart:"💞",medal:"🎯",crystal:"💎",crown:"👑"};
    const frame=frameCodes.includes(p.style?.frame)?p.style.frame:"classic";
    const sticker=stickerIcons[p.style?.sticker]||"🐾";
    const phase=design.phase(p.world_hour);
    const pose=life.pose(p), state=life.state(p);
    return '<section class="hero pet-scene phase-'+phase+' pose-'+pose+'" data-pet-id="'+p.id+'" aria-label="Долина питомца">'+design.landscape()+
      '<div class="scene-top"><span class="scene-badge">'+icon(phase==="night"?"sleep":"sun")+
      safe(design.phaseLabel(p.world_hour))+'</span><span class="scene-badge scene-level">'+icon("star")+
      'Ур. '+p.level+' / '+(p.max_level||100)+'</span></div>'+
      '<div class="pet-portrait studio-frame studio-frame-'+frame+'">'+
      '<div class="pet-motion"><div class="pet-actor"><img class="pet-art" src="'+safe(p.image)+'" alt="Питомец '+safe(p.name)+'" decoding="async" fetchpriority="high"></div></div>'+
      '<span class="studio-hero-sticker" aria-hidden="true">'+sticker+'</span>'+
      '<button type="button" class="pet-touch" data-click="pet-greet" aria-label="Поздороваться с питомцем — визуальный эффект, без затрат ирисок">'+
      '<span class="pet-hint" aria-hidden="true">'+safe(state.hint)+' ✨</span></button></div>'+
      '<div class="pet-idle-prop" aria-hidden="true">'+state.symbol+'</div>'+
      '<div class="pet-reaction-layer" aria-hidden="true"></div>'+
      '<div class="pet-speech" role="status" aria-live="polite"></div>'+
      '<div class="scene-caption">'+icon("paw")+' '+safe(state.label)+'</div></section>';
  }

  function petDashboard(p){
    const target=p.next_xp??p.xp;
    const prior=Number.isFinite(p.level_start_xp)?p.level_start_xp:25*p.level*(p.level-1);
    const progress=p.next_xp==null?100:design.percent((p.xp-prior)/Math.max(1,target-prior)*100);
    return '<section class="panel pet-dashboard"><div class="pet-identity"><div class="pet-identity-main">'+
      '<div class="hero-title">'+safe(p.name)+'</div><div class="pet-partner">'+icon("heart")+
      'Вместе с '+safe(p.partner)+'</div>'+
      (p.progression?.evolution?'<div class="chip chip-green">'+safe(p.progression.evolution.icon+" "+p.progression.evolution.name)+'</div>':'')+
      (p.season_title?'<div class="chip chip-purple season-name-tag">'+safe(p.season_title)+'</div>':'')+
      '</div><div class="streak-pill" aria-label="Серия '+p.streak+' дней">'+icon("flame")+p.streak+' дн.</div></div>'+
      '<div class="need-grid">'+design.needs(p.food,"Сытость","feed")+design.needs(p.joy,"Настроение","heart")+
      design.needs(p.energy,"Энергия","bolt")+'</div>'+
      '<div class="xp-hud"><b>'+icon("star")+p.xp+' XP</b><small>'+
      (p.next_xp==null?"Макс. уровень":"До следующего: "+Math.max(0,target-p.xp)+' XP')+'</small>'+
      '<progress class="game-progress" max="100" value="'+progress+'" aria-label="Опыт текущего уровня">'+progress+'%</progress></div>'+
      '<p class="mood-caption">'+safe(life.pose(p)==="egg"?life.state(p).idle:p.mood||"У питомца всё хорошо")+'</p></section>';
  }

  function home(p) {
    const actions = ui.config.actions.map(action => {
      const state = p.care_state?.[action.code] || {};
      const wait = Math.max(0,(state.ready_at||0)-serverNow());
      const blocked = Boolean(state.blocked_reason);
      const disabled = blocked || wait>0;
      const hint = wait>0 ? "через "+duration(wait) : (blocked ? "Недоступно" : "Можно сейчас");
      return '<button class="btn care-button" data-action="care" data-code="'+safe(action.code)+'" '+
        (disabled?'disabled ':'')+'title="'+safe(state.blocked_reason||hint)+'">'+
        '<span class="care-emblem" aria-hidden="true">'+icon(action.code)+'</span>'+
      '<span class="care-name">'+safe(({feed:"Покормить",play:"Поиграть",sleep:"Уложить"})[action.code]||action.name)+'</span>'+
      '<small>'+(disabled?safe(hint):'Готово')+'</small></button>';
    }).join("");
    return petDashboard(p)+'<section class="care-dock"><div class="care-dock-title"><strong>Ежедневный уход</strong><small>Забота для двоих</small></div>'+
      '<div class="buttons">'+actions+'</div></section>'+
      '<div class="pair-status'+(p.today_fed?' pair-complete':'')+'">'+icon(p.today_fed?"check":"heart")+
      '<span>'+(p.today_fed?"Сегодня вы уже поддержали серию!":
        p.partner_wrote_today?"Партнёр уже написал сегодня. Ответь в чате, чтобы поддержать серию.":
        p.user_cared?"Ты уже написал сегодня. Ждём ответа партнёра.":
        "Напишите друг другу в чате, чтобы поддержать серию.")+'</span></div>'+
      '<div class="home-shortcuts">'+
      hubCard("tasks","📋","Задания дня",p.daily.filter(t=>t.done&&!t.claimed).length
        ? "Есть награды к получению" : "Три совместных задания")+
      hubCard("profile","✨","Профиль","Развитие, внешний вид и альбом")+
      ((p.trip || (p.chapter && p.chapter.stage<3))
        ? hubCard("trips","🧭","Приключения",p.trip
          ? (p.trip.finish_at<=serverNow()?"Награда ждёт вас":"Питомец в пути")
          : "Продолжить лесную тропу") : "")+
      '</div>';
  }
  return {renderPicker,hero,petDashboard,home};
}
