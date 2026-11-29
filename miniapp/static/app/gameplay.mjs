/* createGameplay: explicit state and controller dependencies; no module-level side effects. */
export function createGameplay(env, dependencies = {}) {
  const {app,arcade,country,motionHidden,motionPreference,online,serverNow,syncClock,ui} = env;
  const {
    api, haptic, loadMarket, loadSeason, loadStudio,
    playEffect, refreshArcade, refreshPet, render, resetSyncSchedule,
    setPet, showActionEffect, showToast, tap, wakeScheduler
  } = dependencies;
  function syncTycoon(message="", accepted=false) {
    if(ui.tab!=="business"||motionHidden()||!ui.pet)return;
    for(const machine of app.querySelectorAll("[data-tycoon-machine]")){
      const code=machine.dataset.tycoonMachine;
      const job=ui.pet.businesses?.units?.[code]?.job;
      const button=machine.querySelector("[data-tycoon-tap]");
      if(!job||!button||Number(button.dataset.jobId)!==job.id)continue;
      const state=window.PetsBusiness.workState(job,ui.config.tycoon_rules||{},serverNow());
      machine.classList.toggle("tycoon-ready",state.ready);
      button.disabled=ui.busy||!state.canTap;
      const caption=button.querySelector("b");
      if(caption)caption.textContent=state.ready?"Партия готова":state.taps>=state.max?"Лимит работы":"РАБОТАТЬ";
      const label=machine.querySelector("[data-business-countdown]");
      if(label)label.textContent=state.ready?"Готово!":window.PetsBusiness.duration(state.left);
      const meter=machine.querySelector("[data-tycoon-taps]");
      if(meter)meter.textContent=state.taps+" / "+state.max;
      const progress=machine.querySelector("[data-tycoon-progress]");
      if(progress)progress.value=state.taps;
      const collect=machine.querySelector("[data-business-collect]");
      if(collect){
        collect.disabled=ui.busy||!state.ready;
        collect.textContent=state.ready?"📦 Забрать партию":"Производится…";
      }
      const status=machine.querySelector("[data-tycoon-status]");
      if(status&&(message||state.ready)){
        const text=message||(state.ready?"Можно забрать партию":"");
        if(status.textContent!==text)status.textContent=text;
      }
      if(accepted){
        machine.classList.remove("tycoon-hit");
        machine.classList.add("tycoon-hit");
        setTimeout(()=>machine.classList.remove("tycoon-hit"),300);
      }
    }
  }

  async function performTycoonTap(code, jobId) {
    if(ui.busy||motionHidden()||!online()||ui.tab!=="business")return;
    const id=ui.selected, unit=ui.pet?.businesses?.units?.[code], job=unit?.job;
    if(!job||job.id!==jobId||!window.PetsBusiness.workState(job,ui.config.tycoon_rules||{},serverNow()).canTap)return;
    ui.busy=true;
    ++ui.syncSerial;
    syncTycoon();
    let refresh=false, message="", accepted=false;
    try {
      const result=await api("/api/tycoon/tap",{pet_id:id,code,job_id:job.id,expected_taps:job.taps||0});
      if(ui.selected!==id)return;
      syncClock(result);
      if(result.job?.id===job.id){
        unit.job=result.job;
        message=result.message;
        accepted=Boolean(result.accepted);
        if(accepted)haptic("light");
      } else {
        refresh=true;
        showToast(result.message);
      }
    } catch(e) {
      refresh=true;
      showToast(e.message);
    } finally {
      ui.busy=false;
      syncTycoon(message,accepted);
      if(refresh)await refreshPet({force:true,quiet:false});
      else if(unit.job?.tap_ready_at){
        const wait=Math.max(0,Math.ceil((unit.job.tap_ready_at-serverNow())*1000));
        setTimeout(()=>syncTycoon(),Math.min(wait+30,2000));
      }
    }
  }

  function syncCountryside(){
    if(ui.busy||motionHidden()||!ui.pet?.countryside)return;
    const s=ui.pet.countryside, now=serverNow();
    if(ui.tab==="farm"){
      for(const node of app.querySelectorAll("[data-country-plot]")){
        const plot=s.plots.find(x=>x.slot===Number(node.dataset.countryPlot));
        if(!plot?.crop)continue;
        const state=country.plotState(plot,now),ready=state==="ready";
        node.classList.toggle("plot-ready",ready);
        node.classList.toggle("plot-growing",state==="growing");
        node.classList.toggle("plot-watered",state==="watered");
        const badge=node.querySelector("[data-plot-status]");
        const text=ready?"Готово":plot.watered?"Полита":"Растёт";
        if(badge&&badge.textContent!==text)badge.textContent=text;
        const clock=node.querySelector("[data-plot-clock]");
        if(clock)clock.textContent=ready?"Можно собирать":country.duration(plot.ready_at-now);
        const art=node.querySelector("[data-plot-art]");
        if(art&&ready)art.textContent=ui.config.countryside.crops.find(x=>x.code===plot.crop)?.icon||"🌾";
        const water=node.querySelector("[data-farm-water]"),harvest=node.querySelector("[data-farm-harvest]");
        if(water)water.disabled=ready||Boolean(plot.watered)||!ui.pet.best_streak;
        if(harvest)harvest.disabled=!ready||!ui.pet.best_streak;
      }
    }
    if(ui.tab==="fishing"){
      const node=app.querySelector("[data-fish-game]");
      if(!node)return;
      const state=country.castState(s.cast,now);
      for(const name of ["idle","waiting","bite","missed"])node.classList.toggle("fish-"+name,state===name);
      const heading=node.querySelector("[data-fish-heading]");
      const title=state==="waiting"?"Ждём клёва…":state==="bite"?"КЛЮЁТ!":state==="missed"?"Рыба сорвалась":"Забросьте удочку";
      if(heading&&heading.textContent!==title){heading.textContent=title;if(state==="bite")haptic("medium");}
      const clock=node.querySelector("[data-fish-clock]");
      if(clock)clock.textContent=state==="waiting"?"Не подсекайте слишком рано":state==="bite"?country.duration(s.cast.expires_at-now)+" до схода":state==="missed"?"Можно начать заново":"Заброс бесплатный";
      const reel=node.querySelector("[data-fish-reel]"),cast=node.querySelector("[data-fish-cast]");
      if(reel)reel.disabled=state!=="bite"||!ui.pet.best_streak;
      if(cast)cast.disabled=!ui.pet.best_streak||s.casts_remaining<=0||state==="waiting"||state==="bite";
    }
  }

  function syncArcade(){
    if(ui.tab!=="arcade"||ui.busy||motionHidden()||!ui.pet?.arcade)return;
    const run=ui.pet.arcade.active, now=serverNow();
    const node=app.querySelector("[data-arcade-run]");
    if(!run||!node||Number(node.dataset.arcadeRun)!==run.id)return;
    const phase=arcade.phase(run,now);
    if(phase==="expired"){render();refreshArcade();return;}
    const timer=node.querySelector("[data-arcade-time]");
    const text=arcade.seconds(run.expires_at-now);
    if(timer&&timer.textContent!==text)timer.textContent=text;
    if(!run.mine||!run.state)return;
    const s=run.state,status=node.querySelector("[data-arcade-status]"),message=arcade.status(run,now);
    if(status&&status.textContent!==message)status.textContent=message;
    if(run.game==="memory"){
      const memory=node.querySelector("[data-arcade-memory]");
      if(phase==="recall"&&memory&&memory.dataset.hidden!=="yes"){
        for(const tile of memory.children)tile.textContent="?";
        memory.dataset.hidden="yes";
      }
      for(const key of node.querySelectorAll("[data-arcade-move]"))key.disabled=phase!=="recall";
    }else if(run.game==="catch"){
      const item=node.querySelector("[data-arcade-falling]");
      if(item){
        arcade.syncFalling(item,run,now,motionPreference.matches);
        item.hidden=phase==="late";
      }
      for(const key of node.querySelectorAll("[data-arcade-move]")){
        key.disabled=key.dataset.arcadeMove==="-1"?phase!=="late":phase!=="ready";
      }
    }else if(run.game==="reaction"){
      const key=node.querySelector("[data-arcade-move]");
      if(key&&!key.classList.contains("signal-"+phase)){
        for(const name of ["waiting","ready","late"])key.classList.toggle("signal-"+name,name===phase);
        key.querySelector("[data-arcade-signal]").textContent=phase==="ready"?"⚡":phase==="late"?"↻":"●";
        key.querySelector("[data-arcade-signal-label]").textContent=phase==="ready"?"ЖМИ!":phase==="late"?"ДАЛЬШЕ":"ЖДИ";
      }
    }
  }

  async function performArcade(action,game="",move=null){
    if(ui.busy||motionHidden()||!online()||ui.tab!=="arcade"||!ui.pet?.arcade)return;
    const id=ui.selected,state=ui.pet.arcade,run=state.active;
    const payload={pet_id:id,action,game};
    if(action==="start"){
      if(!ui.config.arcade.games.some(d=>d.code===game))return;
      payload.expected_last=state.last_id;
    }else{
      if(!run?.mine||serverNow()>run.expires_at){syncArcade();return;}
      payload.run_id=run.id;payload.version=run.version;
      if(action==="move")payload.move=move;
    }
    ui.busy=true;++ui.syncSerial;app.classList.add("is-busy");
    const before=ui.pet;
    let refresh=false;
    try{
      const result=await api("/api/arcade/action",payload);
      if(ui.selected!==id)return;
      syncClock(result);
      if(result.pet){
        setPet(result.pet);
        showActionEffect("arcade",game,before,result.pet,result.message);
        if(result.pet.level<=before.level&&result.arcade.result?.xp)playEffect("⭐ +"+result.arcade.result.xp+" XP","reward");
        haptic("success");
      }else{
        ui.pet={...ui.pet,arcade:result.arcade};render();
      }
      const feedback=app.querySelector("[data-arcade-feedback]");
      if(action==="move"&&feedback&&!result.pet)feedback.textContent=result.message;
      else showToast(result.message);
    }catch(e){refresh=true;showToast(e.message);}
    finally{
      ui.busy=false;app.classList.remove("is-busy");syncArcade();
      if(refresh)refreshArcade();
    }
  }

  async function perform(kind, code="", extra={}) {
    if (ui.busy||motionHidden()) return;
    if(!online()){showToast("Нет подключения к интернету");return;}
    const id = ui.selected;
    let refresh=false;
    ui.busy = true;
    // Invalidate a pending background GET before making changes.
    ++ui.syncSerial;
    app.classList.add("is-busy");
    tap();
    try {
      const before = ui.pet;
      const result = await api('/api/action', {pet_id:id,kind,code,...extra});
      if (ui.selected === id) {
        ++ui.leagueRequest; ui.league=null; ui.leagueLoading=false; ui.leagueFetchedAt=0;
        if(kind.startsWith("season_")) {
          ++ui.seasonRequest; ui.season=null; ui.seasonLoading=false; ui.seasonFetchedAt=0;
        }
        if(kind==="studio_equip" || kind==="chapter_finish") {
          ++ui.studioRequest; ui.studio=null; ui.studioLoading=false; ui.studioFetchedAt=0;
        }
        setPet(result.pet);
        showActionEffect(kind, code, before, result.pet, result.message);
        if(kind.startsWith("market_")) {
          ++ui.marketRequest;ui.market=null;ui.marketLoading=false;ui.marketFetchedAt=0;
          await loadMarket({force:true,quiet:false});
        }
        if(kind.startsWith("season_")) await loadSeason({force:true,quiet:false});
        if(kind==="studio_equip") await loadStudio({force:true,quiet:false});
      }
      showToast(result.message);
      if (result.message.startsWith("✅") || result.message.startsWith("💕")) haptic("success");
    } catch(e) {
      refresh=true;
      haptic("error");
      showToast(e.message);
    } finally {
      ui.busy = false;
      app.classList.remove("is-busy");
      wakeScheduler();
      if(refresh){
        ui.lastSync=0;resetSyncSchedule();
        await refreshPet({force:true});
      }
    }
  }
  return {syncTycoon,performTycoonTap,syncCountryside,syncArcade,performArcade,perform};
}
