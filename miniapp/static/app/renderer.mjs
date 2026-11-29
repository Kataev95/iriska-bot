/* createRenderer: explicit state and controller dependencies; no module-level side effects. */
export function createRenderer(env, dependencies = {}) {
  const {app,arcade,country,design,icon,life,nav,navigation,serverNow,syncClock,tabs,ui,wallet,worldMap} = env;
  const {
    clearPetReaction, club, games, goToTab, growth,
    hero, home, inventory, profile, quickAccess,
    renderPicker, shop, tap, tasks, trade,
    trips, wardrobe, world
  } = dependencies;
  function render() {
    if (!ui.pet) return;
    const p=ui.pet;
    const balanceMarkup=icon("candy")+'<b>'+p.balance+'</b>';
    if(wallet.innerHTML!==balanceMarkup) wallet.innerHTML=balanceMarkup;
    nav.classList.remove("hidden");
    const navMarkup=tabs.map(([id,_emoji,label])=>'<button class="nav-btn '+
      (navigation.activeRoot()===id?'active':'')+'" data-root="'+id+'"'+
      (navigation.activeRoot()===id?' aria-current="page"':'')+'><span class="nav-symbol">'+design.routeIcon(id)+'</span>'+label+'</button>').join("");
    if(nav.dataset.rendered!==navMarkup){nav.innerHTML=navMarkup;nav.dataset.rendered=navMarkup;}
    const tools='<div class="game-tools">'+renderPicker()+(ui.tab==="inventory"?"":quickAccess())+'</div>';
    if(ui.tab==="home"){
      // Keep an unchanged scene mounted: routine snapshots must not interrupt
      // breathing, clouds, keyboard focus on the pet, or an active reaction.
      if(!app.querySelector("[data-home-scene]")){
        clearPetReaction();
        app.innerHTML='<div data-home-tools></div><div data-home-scene></div><div data-home-body></div>';
      }
      const scene=app.querySelector("[data-home-scene]");
      const sceneMarkup=hero(p);
      life.patchScene(scene,sceneMarkup,clearPetReaction);
      patchHome("[data-home-tools]",tools);
      patchHome("[data-home-body]",home(p));
      return;
    }
    if(ui.tab==="world"){
      if(!app.querySelector("[data-world-scene]")){
        clearPetReaction();
        app.innerHTML='<div data-world-tools></div><div data-world-scene></div><div data-world-detail aria-live="polite"></div>';
        app.querySelector("[data-world-scene]").innerHTML=world(p);
      }
      patchHome("[data-world-tools]",tools);
      syncWorldMap();
      return;
    }
    if(!app.querySelector("[data-feature-screen]")){
      clearPetReaction();
      app.innerHTML='<div data-feature-tools></div><div data-feature-screen></div>';
    }
    patchHome("[data-feature-tools]",tools);
    const markup=({
      profile,games,trade,club,trips,tasks,shop,growth,wardrobe,inventory,
      house: p => window.PetsHouse.renderHouse(p,ui.config),
      farm: p => country.farm(p,ui.config.countryside,serverNow(),ui.seedCode),
      fishing: p => country.fishing(p,ui.config.countryside,serverNow()),
      arcade: p => arcade.render(p,ui.config.arcade,serverNow()),
      business: p => window.PetsBusiness.renderBusiness(p,ui.config,serverNow(),ui.businessCode),
      market: p => window.PetsMarket.renderMarket(
        ui.market,p,ui.config,ui.marketSelection,serverNow()),
      league: p => window.PetsLeague.renderLeague(ui.league,p,serverNow()),
      season: p => window.PetsSeason.renderSeason(ui.season,p,serverNow()),
      studio: p => window.PetsStudio.renderStudio(ui.studio,p,ui.studioMode)
    }[ui.tab]||home)(p);
    patchHome("[data-feature-screen]",markup);
  }

  function patchHome(selector,markup){
    const node=app.querySelector(selector);
    if(!node||node.dataset.markup===markup)return;
    node.innerHTML=markup;
    node.dataset.markup=markup;
  }

  function setPet(snapshot) {
    if(ui.pet?.id!==snapshot.id)ui.mapLocation=null;
    ui.pet = snapshot;
    syncClock(snapshot);
    ui.lastSync = Date.now();
    render();
  }

  function syncWorldMap() {
    if(ui.tab!=="world"||!ui.pet)return;
    const p=ui.pet, now=serverNow();
    if(!worldMap.valid(ui.mapLocation))ui.mapLocation=worldMap.recommended(p,now,ui.config);
    const scene=app.querySelector(".world-map");
    if(!scene)return;
    const phase="map-phase-"+design.phase(p.world_hour);
    if(!scene.classList.contains(phase)){
      scene.classList.remove("map-phase-morning","map-phase-day","map-phase-evening","map-phase-night");
      scene.classList.add(phase);
    }
    for(const button of scene.querySelectorAll("[data-map-location]")){
      const place=worldMap.get(button.dataset.mapLocation), status=worldMap.status(place,p,now,ui.config);
      const pressed=String(place.id===ui.mapLocation);
      if(button.getAttribute("aria-pressed")!==pressed)button.setAttribute("aria-pressed",pressed);
      const tone="tone-"+status.tone;
      if(!button.classList.contains(tone)){
        button.classList.remove("tone-open","tone-active","tone-reward","tone-future");
        button.classList.add(tone);
      }
      const label=place.name+" — "+status.text;
      if(button.getAttribute("aria-label")!==label)button.setAttribute("aria-label",label);
      const badge=button.querySelector("[data-map-status]");
      if(badge&&badge.textContent!==status.text)badge.textContent=status.text;
    }
    patchHome("[data-world-detail]",worldMap.renderDetail(ui.mapLocation,p,now,ui.config));
  }

  function selectWorldLocation(id) {
    if(ui.busy||ui.tab!=="world"||!worldMap.valid(id))return;
    ui.mapLocation=id;
    syncWorldMap();
    tap();
    // On small screens the detail may be just below the fold. Keep selection
    // visible and bring only the description/action into view on explicit taps.
    app.querySelector("[data-world-detail]")?.scrollIntoView?.({block:"nearest",behavior:"auto"});
  }

  function openWorldLocation(id) {
    if(ui.busy||ui.tab!=="world"||!worldMap.valid(id)||id!==ui.mapLocation)return;
    const place=worldMap.get(id);
    if(!place.route)return;
    const status=worldMap.status(place,ui.pet,serverNow(),ui.config);
    if(place.route==="business"&&status.businessCode&&ui.config.businesses.some(b=>b.code===status.businessCode)){
      ui.businessCode=status.businessCode;
    }
    tap();
    goToTab(place.route);
  }
  return {render,patchHome,setPet,syncWorldMap,selectWorldLocation,openWorldLocation};
}
