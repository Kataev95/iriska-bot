/* createLifecycle: explicit state and controller dependencies; no module-level side effects. */
export function createLifecycle(env, dependencies = {}) {
  const {
    TG, app, arcade, icon, motionHidden,
    motionPreference, navigation, online, runtime, safe,
    serverNow, setInactive, ui
  } = env;
  const {
    api, clearPetReaction, loadPet, loadVisibleFeature, refreshArcade,
    refreshCountryside, refreshPet, showToast, stopEffects, syncArcade,
    syncBackButton, syncCountryside, syncTimers, syncTycoon, syncWorldMap
  } = dependencies;
  let nextFull=0,nextFeature=0,nextSlow=0,lastFeature="";
  function syncSafeArea() {
    if (!TG) return;
    const root = document.documentElement.style;
    const apply = (obj, side, name) => {
      const px = obj?.[side];
      if (Number.isFinite(px) && px >= 0 && px < 500) root.setProperty(name, px + "px");
    };
    apply(TG.safeAreaInset, "top", "--pets-sdk-safe-top");
    apply(TG.safeAreaInset, "bottom", "--pets-sdk-safe-bottom");
    apply(TG.contentSafeAreaInset, "top", "--pets-sdk-content-top");
    apply(TG.contentSafeAreaInset, "bottom", "--pets-sdk-content-bottom");
  }

  async function boot() {
    try {
      TG?.ready();
      TG?.expand();
      try {TG?.setHeaderColor?.("#213b33");TG?.setBackgroundColor?.("#101d20");TG?.setBottomBarColor?.("#172c27");}catch{}
      syncSafeArea();
      const brandMark=document.querySelector(".brand-mark");
      if(brandMark) brandMark.innerHTML=icon("paw");
      if(!TG?.initData) throw new Error("Открой Mini App через кнопку бота в Telegram.");
      ui.config=await api("/api/bootstrap");
      ui.pets=ui.config.pets;
      if(!ui.pets.length) {
        app.innerHTML='<div class="error-page"><div class="icon">🥚</div><h2>Питомцев пока нет</h2>'+
          '<p class="muted">Ответь другу словом «питомец» в групповом чате, чтобы завести вашего первого питомца.</p></div>';
        return;
      }
      const started=(TG.initDataUnsafe?.start_param||"").match(/^p_(\d+)$/);
      let id=started?Number(started[1]):ui.config.chapter_pet_id??ui.pets[0].id;
      if(!ui.pets.some(p=>p.id===id)) id=ui.pets[0].id;
      if (ui.config.chapter_pet_id===id && !started) {
        navigation.select("world");
        ui.tab=navigation.open("trips");
      }
      await loadPet(id);
      syncBackButton();
    } catch(e) {
      app.innerHTML='<div class="error-page"><div class="icon">🔒</div><h2>Не удалось открыть игру</h2>'+
        '<p class="muted">'+safe(e.message)+'</p>'+
        '<button class="btn btn-wide" id="retry">Повторить</button></div>';
      document.querySelector("#retry")?.addEventListener("click", boot);
    }
  }

  function runtimeCadence(){
    const now=serverNow(),run=ui.pet?.arcade?.active,cast=ui.pet?.countryside?.cast;
    const active=ui.tab==="arcade"?Boolean(run&&now<=run.expires_at):Boolean(cast&&now<=cast.expires_at);
    return runtime.cadence(ui.tab,active,Boolean(run?.mine),online());
  }

  function tick(){
    if(motionHidden()) return;
    if(!ui.pet||ui.busy)return;
    const now=Date.now(),cadence=runtimeCadence(),feature=ui.selected+":"+ui.tab;
    if(ui.tab==="business")syncTycoon();
    if(ui.tab==="world")syncWorldMap();
    if(ui.tab==="farm"||ui.tab==="fishing")syncCountryside();
    if(ui.tab==="arcade"&&ui.pet.arcade?.active)syncArcade();
    if(now>=nextSlow){
      nextSlow=now+15000;
      syncTimers();
    }
    if(!online())return;
    if(lastFeature!==feature){lastFeature=feature;nextFeature=now+(cadence.feature||15000);}
    else if(cadence.feature!==null){nextFeature=Math.min(nextFeature,now+cadence.feature);}
    if(now>=nextFull&&!ui.syncing){
      nextFull=now+15000;
      refreshPet();
    }
    if(cadence.feature!==null&&now>=nextFeature&&!ui.syncing){
      nextFeature=now+cadence.feature;
      if(ui.tab==="arcade")refreshArcade();
      else refreshCountryside();
    }
  }

  function wakeScheduler(){scheduler.wake();}

  function syncMotion(){
    document.documentElement.classList.toggle("motion-paused",motionHidden());
    if(motionHidden()){
      scheduler.stop();
      for(const item of app.querySelectorAll("[data-arcade-falling]"))arcade.pauseFalling(item);
      clearPetReaction();stopEffects();
    }else {syncArcade();wakeScheduler();}
  }

  function resume(){
    syncMotion();
    if(motionHidden())return;
    refreshPet({force:true});
    loadVisibleFeature();
  }

  function motionPreferenceChanged(){
    if(motionPreference.matches)clearPetReaction();
    const run=ui.pet?.arcade?.active;
    if(run?.mine&&run.game==="catch"){
      for(const item of app.querySelectorAll("[data-arcade-falling]")){
        arcade.syncFalling(item,run,serverNow(),motionPreference.matches);
        if(motionHidden())arcade.pauseFalling(item);
      }
    }
  }
  const scheduler=runtime.createScheduler({
    run:tick,delay:()=>runtimeCadence().tick,
    active:()=>!motionHidden()&&Boolean(ui.pet),
    schedule:(fn,ms)=>setTimeout(fn,ms),cancel:id=>clearTimeout(id)
  });
  function resetSyncSchedule(){nextFull=0;}
  function start(){
    for (const event of ["safeAreaChanged", "contentSafeAreaChanged", "fullscreenChanged", "viewportChanged"]) {
      try { TG?.onEvent?.(event, syncSafeArea); } catch { /* old Telegram WebView */ }
    }
    syncSafeArea();
    if(motionPreference.addEventListener)motionPreference.addEventListener("change",motionPreferenceChanged);
    else motionPreference.addListener?.(motionPreferenceChanged);
    try{
      TG?.onEvent?.("activated",()=>{setInactive(false);resume();});
      TG?.onEvent?.("deactivated",()=>{setInactive(true);syncMotion();});
    }catch{}
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden)syncMotion();else resume();
    });
    window.addEventListener("online",()=>{resume();});
    window.addEventListener("offline",()=>{showToast("Нет подключения к интернету");wakeScheduler();});
    syncMotion();
    boot();
  }
  return {start,wakeScheduler,resetSyncSchedule};
}
