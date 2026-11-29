/* createCollectionsEvents: explicit state and controller dependencies; no module-level side effects. */
export function createCollectionsEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,goToTab,loadLeague,loadSeason,loadStudio,perform,render,tap} = dependencies;
  async function handle(target){
    if (target.dataset.studioMode) {
      const mode=target.dataset.studioMode;
      if(["frames","stickers","album"].includes(mode)){
        ui.studioMode=mode;tap();render();
      }
      return true;
    }
    if (target.dataset.studioRefresh) {await loadStudio({force:true,quiet:false});return true;}
    if (target.dataset.studioEquip) {
      const slot=target.dataset.studioSlot,code=target.dataset.studioEquip;
      const source=slot==="frame"?ui.studio?.frames:
        slot==="sticker"?ui.studio?.stickers:[];
      const item=source?.find(x=>x.code===code);
      if(item?.unlocked&&!item.equipped) await perform("studio_equip",code,{slot});
      return true;
    }
    if (target.dataset.click==="season") {tap();goToTab("season");return true;}
    if (target.dataset.seasonRefresh) {await loadSeason({force:true,quiet:false});return true;}
    if (target.dataset.seasonClaim) {
      const item=ui.season?.challenges?.find(c=>c.code===target.dataset.seasonClaim);
      if(item?.ready&&!item.claimed) await perform("season_claim",item.code);
      return true;
    }
    if (target.dataset.seasonEquip) {
      const code=target.dataset.seasonEquip,start=target.dataset.seasonStart;
      const item=ui.season?.titles?.find(t=>t.code===code&&t.season_start===start);
      if(item&&!item.equipped) {
        confirmDialog("Надеть титул?",
          "Титул «"+item.title+"» появится на главной странице общего питомца для обоих хозяев.",
          ()=>perform("season_equip",code,{season_start:start}));
      }
      return true;
    }
    if (target.dataset.seasonClear) {
      confirmDialog("Снять титул?",
        "Титул останется в коллекции и его можно будет надеть снова.",
        ()=>perform("season_equip","",{season_start:""}));
      return true;
    }
    if (target.dataset.click==="league") {tap();goToTab("league");return true;}
    if (target.dataset.leagueRefresh) {await loadLeague({force:true,quiet:false});return true;}
    return false;
  }
  return {handle};
}
