/* createSync: explicit state and controller dependencies; no module-level side effects. */
export function createSync(env, dependencies = {}) {
  const {TG,app,modal,motionHidden,online,readGate,serverNow,syncClock,ui} = env;
  const {api,loadVisibleFeature,render,setPet,showToast,syncArcade,syncCountryside,wakeScheduler} = dependencies;
  async function loadPet(id) {
    if (ui.busy) {showToast("Сначала заверши текущее действие"); return;}
    ui.busy=true;app.classList.add("is-busy");
    const serial = ++ui.syncSerial, ticket=readGate.begin();
    ui.syncing = true;
    try {
      const pet = await api('/api/pet/'+id);
      if (serial !== ui.syncSerial) return;
      ui.selected = id;
      ui.picker = false;
      ui.market=null; ui.marketLoading=false; ui.marketFetchedAt=0; ++ui.marketRequest;
      ui.league=null; ui.leagueLoading=false; ui.leagueFetchedAt=0; ++ui.leagueRequest;
      ui.season=null; ui.seasonLoading=false; ui.seasonFetchedAt=0; ++ui.seasonRequest;
      ui.studio=null; ui.studioLoading=false; ui.studioFetchedAt=0; ++ui.studioRequest;
      setPet(pet);
    } finally {
      readGate.finish(ticket);ui.syncing=readGate.busy();
      ui.busy=false;app.classList.remove("is-busy");
      wakeScheduler();
    }
    if(ui.selected===id)loadVisibleFeature();
  }

  async function refreshPet({force=false,quiet=true} = {}) {
    if (!ui.selected || !TG?.initData || ui.busy || ui.syncing || motionHidden() || !online() ||
        !modal.classList.contains("hidden")) return;
    if(!force&&ui.tab==="arcade"&&ui.pet?.arcade?.active?.mine&&serverNow()<=ui.pet.arcade.active.expires_at)return;
    if (!force && Date.now()-ui.lastSync < 55000) return;
    const id = ui.selected, serial = ++ui.syncSerial, ticket=readGate.begin();
    ui.syncing = true;
    try {
      const pet = await api('/api/pet/'+id);
      if (serial === ui.syncSerial && ui.selected === id && !ui.busy) {
        setPet(pet);
      }
    } catch(e) {if(!quiet) showToast(e.message);}
    finally {readGate.finish(ticket);ui.syncing=readGate.busy();}
  }

  async function refreshCountryside(){
    if(!ui.selected||!TG?.initData||ui.busy||ui.syncing||motionHidden()||!online()||
       !modal.classList.contains("hidden")||!["farm","fishing"].includes(ui.tab))return;
    const id=ui.selected,serial=++ui.syncSerial,ticket=readGate.begin();
    ui.syncing=true;
    try{
      const result=await api("/api/countryside/"+id);
      if(serial!==ui.syncSerial||ui.selected!==id||ui.busy||!["farm","fishing"].includes(ui.tab))return;
      if(JSON.stringify(ui.pet.countryside)!==JSON.stringify(result.countryside)){
        ui.pet={...ui.pet,countryside:result.countryside};
        syncClock(result);
        render();
      }else syncClock(result);
      syncCountryside();
    }catch{/* The next refresh retries; do not interrupt a fishing session with a toast. */}
    finally{readGate.finish(ticket);ui.syncing=readGate.busy();}
  }

  async function refreshArcade(){
    if(!ui.selected||!TG?.initData||ui.busy||ui.syncing||motionHidden()||!online()||
       !modal.classList.contains("hidden")||ui.tab!=="arcade")return;
    const id=ui.selected,serial=++ui.syncSerial,ticket=readGate.begin();
    ui.syncing=true;
    try{
      const result=await api("/api/arcade/"+id);
      if(serial!==ui.syncSerial||ui.selected!==id||ui.busy||ui.tab!=="arcade")return;
      syncClock(result);
      if(JSON.stringify(ui.pet.arcade)!==JSON.stringify(result.arcade)){
        ui.pet={...ui.pet,arcade:result.arcade};render();
      }
      syncArcade();
    }catch{/* Retry on next entry or refresh. */}
    finally{readGate.finish(ticket);ui.syncing=readGate.busy();}
  }

  async function loadMarket({force=false,quiet=true}={}) {
    if(!ui.selected || !TG?.initData || motionHidden() || !online() || (ui.marketLoading&&!force)) return;
    if(!force && ui.market && Date.now()-ui.marketFetchedAt<60000) return;
    const id=ui.selected, serial=++ui.marketRequest;
    ui.marketLoading=true;
    try {
      const result=await api('/api/market/'+id);
      if(serial===ui.marketRequest && ui.selected===id) {
        ui.market=result; ui.marketFetchedAt=Date.now();
        if(ui.tab==="market") render();
      }
    } catch(e) {
      if(!quiet) showToast(e.message);
    } finally {if(serial===ui.marketRequest)ui.marketLoading=false;}
  }

  async function loadLeague({force=false,quiet=true}={}) {
    if(!ui.selected || !TG?.initData || motionHidden() || !online() || (ui.leagueLoading&&!force)) return;
    if(!force && ui.league && Date.now()-ui.leagueFetchedAt<60000) return;
    const id=ui.selected, serial=++ui.leagueRequest;
    ui.leagueLoading=true;
    try {
      const data=await api('/api/league/'+id);
      if(serial===ui.leagueRequest&&ui.selected===id) {
        ui.league=data;ui.leagueFetchedAt=Date.now();
        if(ui.tab==='league') render();
      }
    } catch(e) {
      if(!quiet) showToast(e.message);
    } finally {if(serial===ui.leagueRequest)ui.leagueLoading=false;}
  }

  async function loadSeason({force=false,quiet=true}={}) {
    if(!ui.selected || !TG?.initData || motionHidden() || !online() || (ui.seasonLoading&&!force)) return;
    if(!force && ui.season && Date.now()-ui.seasonFetchedAt<60000) return;
    const id=ui.selected,serial=++ui.seasonRequest;
    ui.seasonLoading=true;
    try {
      const data=await api('/api/season/'+id);
      if(serial===ui.seasonRequest && ui.selected===id) {
        ui.season=data;ui.seasonFetchedAt=Date.now();
        if(ui.tab==='season') render();
      }
    } catch(e) {
      if(!quiet) showToast(e.message);
    } finally {if(serial===ui.seasonRequest)ui.seasonLoading=false;}
  }

  async function loadStudio({force=false,quiet=true}={}) {
    if(!ui.selected || !TG?.initData || motionHidden() || !online() || (ui.studioLoading&&!force)) return;
    if(!force && ui.studio && Date.now()-ui.studioFetchedAt<60000) return;
    const id=ui.selected,serial=++ui.studioRequest;
    ui.studioLoading=true;
    try {
      const data=await api('/api/studio/'+id);
      if(serial===ui.studioRequest && ui.selected===id) {
        ui.studio=data;ui.studioFetchedAt=Date.now();
        if(ui.tab==="studio") render();
      }
    } catch(e) {
      if(!quiet) showToast(e.message);
    } finally {if(serial===ui.studioRequest)ui.studioLoading=false;}
  }
  return {loadPet,refreshPet,refreshCountryside,refreshArcade,loadMarket,loadLeague,loadSeason,loadStudio};
}
