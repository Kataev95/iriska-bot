/* createNavigation: explicit state and controller dependencies; no module-level side effects. */
export function createNavigation(env, dependencies = {}) {
  const {TG,app,duration,modal,motionHidden,navigation,online,safe,serverNow,ui} = env;
  const {
    loadLeague, loadMarket, loadSeason, loadStudio, refreshArcade,
    refreshCountryside, render, syncArcade, wakeScheduler
  } = dependencies;
  function syncBackButton() {
    try {
      if (ui.tab !== "home" || !modal.classList.contains("hidden")) TG?.BackButton?.show();
      else TG?.BackButton?.hide();
    } catch {}
  }

  function displayRoute(tab) {
    ui.tab=tab;
    ui.picker=false;
    render();
    syncBackButton();
    window.scrollTo(0,0);
    loadVisibleFeature();
    wakeScheduler();
  }

  function loadVisibleFeature(){
    const tab=ui.tab;
    if(motionHidden()||!online())return;
    if(tab==="market")loadMarket();
    if(tab==="league")loadLeague();
    if(tab==="season")loadSeason({quiet:false});
    if(tab==="studio")loadStudio({quiet:false});
    if(tab==="farm"||tab==="fishing")refreshCountryside();
    if(tab==="arcade"){syncArcade();refreshArcade();}
  }

  function goToTab(tab, root=false) {
    if(ui.busy) return;
    displayRoute(root ? navigation.select(tab) : navigation.open(tab));
  }

  function closeModal() {
    modal.classList.add("hidden");
    syncBackButton();
  }

  function goBack() {
    if (!modal.classList.contains("hidden")) closeModal();
    else if (!ui.busy && ui.pet) displayRoute(navigation.back());
  }

  function syncTimers() {
    if (!ui.pet || ui.busy) return;
    if(ui.tab==='league') loadLeague();
    if(ui.tab==='studio') loadStudio();
    if(ui.tab==='season') {
      const label=app.querySelector("[data-season-time]");
      if(label && ui.season?.season?.end_ts) {
        label.textContent=window.PetsSeason.remaining(
          Number(ui.season.season.end_ts)-serverNow());
      }
      loadSeason();
    }
    if(ui.tab==="market") {
      for(const badge of app.querySelectorAll("[data-market-expiry]")) {
        badge.textContent="⏳ "+window.PetsMarket.duration(Number(badge.dataset.marketExpires)-serverNow());
      }
      loadMarket();
    }
    if (ui.tab === "trips" && ui.pet.trip) {
      const remaining = Math.max(0, ui.pet.trip.finish_at - serverNow());
      const label = app.querySelector("[data-trip-countdown]");
      if (label) {
        label.textContent = remaining ? "⏳ "+duration(remaining)+" до возвращения" : "🎁 Поход завершён";
        if (remaining===0 && app.querySelector('[data-click="refresh"]')) render();
      }
    }
    if (ui.tab === "trips") {
      const countdown = app.querySelector("[data-chapter-countdown]");
      if (countdown && ui.pet.trip) {
        const left = ui.pet.trip.finish_at-serverNow();
        if (left<=0) render();
        else countdown.textContent = "⏳ "+duration(left)+" до возвращения";
      }
    }
    if (ui.tab === "home") {
      for (const btn of app.querySelectorAll('[data-action="care"]')) {
        const info = ui.pet.care_state?.[btn.dataset.code];
        if (!info) continue;
        const remaining = Math.max(0, (info.ready_at||0) - serverNow());
        const disabled = remaining>0 || Boolean(info.blocked_reason);
        btn.disabled = disabled;
        const hint = btn.querySelector("small");
        if (hint) hint.textContent = remaining>0 ? "через "+duration(remaining)
          : info.blocked_reason ? "Недоступно" : "Готово";
        btn.title = info.blocked_reason || (remaining>0 ? "Повтори позже" : "Можно сейчас");
      }
    }
  }

  function confirmDialog(title, info, handler) {
    if(ui.busy)return;
    const petId=ui.selected, route=ui.tab;
    modal.innerHTML='<div class="modal"><h3>'+safe(title)+'</h3><p>'+safe(info)+'</p>'+
      '<div class="modal-buttons"><button class="btn btn-quiet" id="cancel">Отмена</button>'+
      '<button class="btn btn-cyan" id="confirm">Подтвердить</button></div></div>';
    modal.classList.remove("hidden");
    syncBackButton();
    modal.querySelector("#cancel").addEventListener("click", closeModal);
    modal.querySelector("#confirm").addEventListener("click", async ()=>{
      closeModal();
      if(ui.busy||ui.selected!==petId||ui.tab!==route)return;
      await handler();
    });
  }
  return {syncBackButton,displayRoute,loadVisibleFeature,goToTab,closeModal,goBack,syncTimers,confirmDialog};
}
