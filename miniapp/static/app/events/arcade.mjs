/* createArcadeEvents: explicit state and controller dependencies; no module-level side effects. */
export function createArcadeEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,performArcade,refreshArcade} = dependencies;
  async function handle(target){
    if(ui.tab==="arcade"){
      if(ui.busy)return true;
      if(target.dataset.arcadeStart){await performArcade("start",target.dataset.arcadeStart);return true;}
      if(target.dataset.arcadeRefresh){await refreshArcade();return true;}
      if(target.dataset.arcadeCancel){
        confirmDialog("Завершить игру?","Попытка будет потрачена, награды не будет.",()=>performArcade("cancel"));return true;
      }
      if(target.dataset.arcadeMove!==undefined&&!target.disabled){
        const move=target.dataset.arcadeType==="number"?Number(target.dataset.arcadeMove):target.dataset.arcadeMove;
        await performArcade("move","",move);return true;
      }
    }
    return false;
  }
  return {handle};
}
