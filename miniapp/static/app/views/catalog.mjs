/* createCatalogViews: explicit state and controller dependencies; no module-level side effects. */
export function createCatalogViews(env, dependencies = {}) {
  const {emoji,progression,resourceQuantity,safe,ui} = env;
  function shop(p) {
    const groups = [["food","🍪 Еда"],["wear","🎀 Аксессуары"],["extras","🏠 Улучшения"]];
    const category = group => group==="extras" ? ["freeze","house"] : [group];
    return '<div class="section-heading">🛍 Магазин</div>'+
      '<p class="section-lead">Покупки за ириски. Баланс: 🍬 '+p.balance+'</p>'+
      '<div class="tabs">'+groups.map(([g,t])=>'<button class="pill '+(ui.group===g?'active':'')+
        '" data-group="'+g+'">'+t+'</button>').join("")+'</div>'+
      ui.config.shop.filter(item=>category(ui.group).includes(item.kind)).map(item=>{
        const owned = item.kind==="wear"&&p.items.includes(item.code)||item.kind==="house"&&p.house;
        return '<div class="panel"><div class="card-row"><div class="card-icon">'+(emoji[item.kind]||'🎁')+
          '</div><div class="card-text"><strong>'+safe(item.name)+'</strong><small>'+
          safe(item.info)+'</small></div><div class="card-end">'+(owned?'✅':'🍬 '+item.price)+'</div></div>'+
          '<button class="btn btn-wide '+(owned?'btn-quiet':'btn-primary')+
          '" '+(owned||p.balance<item.price?'disabled':'')+
          ' data-buy="'+safe(item.code)+'">'+(owned?'Куплено':p.balance<item.price?'Не хватает ирисок':'Купить →')+'</button></div>';
      }).join("");
  }

  function growth(p) {
    return progression.render(p,ui.config);
  }

  function inventory(p) {
    const stock = p.materials || {};
    const owned = p.crafts || [];
    const total = ui.config.materials.reduce((count,m)=>count+resourceQuantity(p,m.code),0);
    const rows = ui.config.materials.map(m => {
      const count = resourceQuantity(p,m.code);
      return '<div class="resource-card '+safe(m.rarity)+'">'+
        '<div class="resource-icon">'+safe(m.icon)+'</div>'+
        '<div class="resource-title">'+safe(m.name)+'</div>'+
        '<div class="resource-stock">'+count+' шт.</div>'+
        '<small>'+safe(m.description)+'</small></div>';
    }).join('');
    const recipes = ui.config.recipes.map(r => {
      const done=owned.includes(r.code);
      const costs=r.ingredients.map(i=>{
        const m=ui.config.materials.find(x=>x.code===i.code);
        const have=resourceQuantity(p,i.code);
        return '<span class="material-cost '+(have>=i.quantity?'enough':'missing')+'">'+
          safe(m?.icon||'📦')+' '+have+'/'+i.quantity+'</span>';
      }).join('');
      const canMake = r.ingredients.every(i=>resourceQuantity(p,i.code)>=i.quantity);
      return '<div class="panel recipe-card"><div class="card-row">'+
        '<div class="card-icon craft-icon">'+safe(r.icon)+'</div>'+
        '<div class="card-text"><strong>'+safe(r.name)+'</strong><small>'+safe(r.description)+'</small></div>'+
        (done?'<span class="chip chip-green">✅ Готово</span>':'')+'</div>'+
        '<div class="recipe-costs">'+costs+'</div>'+
        '<button class="btn btn-wide '+(done?'btn-quiet':'btn-primary')+'" '+
        (!canMake||done?'disabled ':'')+'data-craft="'+safe(r.code)+'">'+
        (done?'В коллекции':canMake?'🛠 Создать':'🔒 Нужно больше материалов')+'</button></div>';
    }).join('');
    return '<div class="section-heading">🎒 Рюкзак '+safe(p.name)+'</div>'+
      '<p class="section-lead">Материалы и сувениры принадлежат двум хозяевам. '+
      'Находки появляются только после получения награды похода.</p>'+
      '<div class="panel inventory-total"><div><div class="eyebrow">СОБРАНО</div>'+
        '<div class="title">'+total+' материалов</div></div>'+
        '<span class="chip chip-purple">🏆 '+owned.length+' / '+ui.config.recipes.length+' сувениров</span></div>'+
      '<h2 class="h2 inventory-heading">📦 Материалы</h2>'+
      '<div class="resource-grid">'+rows+'</div>'+
      '<h2 class="h2 inventory-heading">🛠 Мастерская</h2>'+
      '<p class="section-lead">Создавайте коллекционные сувениры из найденных вещей. '+
        'Пока они не дают бонусов к XP или ирискам.</p>'+recipes+
      '<button class="btn btn-quiet btn-wide" data-click="inventory-back">← Назад</button>';
  }

  function wardrobe(p) {
    return '<div class="section-heading">🎀 Гардероб</div>'+
      '<p class="section-lead">Коллекция аксессуаров '+safe(p.name)+'. Изменения общие для пары.</p>'+
      (p.items.length?p.items.map(code=>{
        const item=ui.config.shop.find(x=>x.code===code);if(!item) return "";
        return '<div class="panel"><div class="card-row"><div class="card-icon">🎀</div>'+
          '<div class="card-text"><strong>'+safe(item.name)+'</strong>'+
          '<small>'+(p.worn.includes(code)?'✅ Надето':'Сейчас не надето')+'</small></div>'+
          '<button class="btn" data-action="wear" data-code="'+safe(code)+'">'+
          (p.worn.includes(code)?'Снять':'Надеть')+'</button></div></div>';
      }).join(""):'<div class="panel">Пока нет вещей. Загляни в магазин!</div>')+
      '<button class="btn btn-wide btn-quiet" data-click="wardrobe-back">← Назад</button>';
  }
  return {shop,growth,inventory,wardrobe};
}
