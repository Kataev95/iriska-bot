/* createMarketEvents: explicit state and controller dependencies; no module-level side effects. */
export function createMarketEvents(env, dependencies = {}) {
  const {ui} = env;
  const {confirmDialog,loadMarket,perform,render} = dependencies;
  async function handle(target){
    if (target.dataset.marketRefresh) {await loadMarket({force:true,quiet:false});return true;}
    if (target.dataset.marketKind) {
      const kind=target.dataset.marketKind;
      if(kind==="material"||kind==="good") {
        ui.marketSelection.kind=kind;
        ui.marketSelection.code=kind==="material"?ui.config.materials[0]?.code:
          ui.config.businesses[0]?.code;
        render();
      }
      return true;
    }
    if (target.dataset.marketCode) {
      const code=target.dataset.marketCode;
      if(window.PetsMarket.allItems(ui.config).some(i=>
         i.kind===ui.marketSelection.kind&&i.code===code)) {
        ui.marketSelection.code=code;render();
      }
      return true;
    }
    if (target.dataset.marketQuantity) {
      const qty=Number(target.dataset.marketQuantity);
      if([1,2,3,5].includes(qty)) {ui.marketSelection.quantity=qty;render();}
      return true;
    }
    if (target.dataset.marketPrice) {
      const price=Number(target.dataset.marketPrice);
      if([1,2,3,5,8,13,20].includes(price)) {ui.marketSelection.price=price;render();}
      return true;
    }
    if (target.dataset.marketPost) {
      const selected=window.PetsMarket.allItems(ui.config).find(i=>
        i.kind===ui.marketSelection.kind&&i.code===ui.marketSelection.code);
      if(selected) {
        const qty=ui.marketSelection.quantity,price=ui.marketSelection.price;
        confirmDialog("Разместить предложение?",
          selected.icon+" "+selected.name+" ×"+qty+" за "+(qty*price)+" 🍬. "+
          "Предметы будут зарезервированы на 48 часов. Ириски получит автор объявления.",
          ()=>perform("market_create",selected.code,
            {item_kind:selected.kind,quantity:qty,unit_price:price}));
      }
      return true;
    }
    if (target.dataset.marketCancel) {
      const id=Number(target.dataset.marketCancel);
      if(Number.isSafeInteger(id)&&id>0) {
        confirmDialog("Снять объявление?",
          "Все зарезервированные предметы вернутся на общий склад.",
          ()=>perform("market_cancel","",{listing_id:id}));
      }
      return true;
    }
    if (target.dataset.marketBuy) {
      const id=Number(target.dataset.marketBuy);
      const listing=ui.market?.listings?.find(l=>l.id===id);
      if(listing&&Number.isSafeInteger(id)&&id>0) {
        const info=window.PetsMarket.allItems(ui.config).find(i=>
          i.kind===listing.kind&&i.code===listing.code);
        confirmDialog("Купить предложение?",
          (info?.icon||"📦")+" "+(info?.name||"Предмет")+" ×"+listing.quantity+
          " за "+listing.total_price+" 🍬. Продавцу начислим ириски, "+
          "предметы попадут в рюкзак общего питомца.",
          ()=>perform("market_buy","",{listing_id:id}));
      }
      return true;
    }
    return false;
  }
  return {handle};
}
