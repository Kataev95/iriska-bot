/* createPetEvents: explicit state and controller dependencies; no module-level side effects. */
export function createPetEvents(env, dependencies = {}) {
  const {ui} = env;
  const {goBack,goToTab,loadPet,petGreeting,render,showToast,tap} = dependencies;
  async function handle(target){
    if (["house-back","business-back","market-back","studio-back","season-back",
         "league-back","inventory-back","wardrobe-back"].includes(target.dataset.click)) {
      tap();goBack();return true;
    }
    if (target.dataset.group) {ui.group=target.dataset.group;tap();render();return true;}
    if (target.dataset.pet) {try{await loadPet(Number(target.dataset.pet));}catch(err){showToast(err.message);}return true;}
    if (target.dataset.click==="picker") {ui.picker=!ui.picker;render();return true;}
    if (target.dataset.click==="pet-greet") {petGreeting();return true;}
    if (target.dataset.click==="wardrobe") {tap();goToTab("wardrobe");return true;}
    if (target.dataset.click==="house") {tap();goToTab("house");return true;}
    if (target.dataset.click==="business") {tap();goToTab("business");return true;}
    if (target.dataset.click==="market") {tap();goToTab("market");return true;}
    if (target.dataset.click==="studio") {tap();goToTab("studio");return true;}
    return false;
  }
  return {handle};
}
