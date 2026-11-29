/* createRoutesEvents: explicit state and controller dependencies; no module-level side effects. */
export function createRoutesEvents(env, dependencies = {}) {
  const {goBack,goToTab,openWorldLocation,selectWorldLocation,tap} = dependencies;
  async function handle(target){
    if (target.dataset.root) {tap();goToTab(target.dataset.root,true);return true;}
    if (target.dataset.tab) {tap();goToTab(target.dataset.tab);return true;}
    if (target.dataset.mapLocation) {selectWorldLocation(target.dataset.mapLocation);return true;}
    if (target.dataset.mapOpen) {openWorldLocation(target.dataset.mapOpen);return true;}
    if (target.dataset.click==="arcade-back") {tap();goBack();return true;}
    return false;
  }
  return {handle};
}
