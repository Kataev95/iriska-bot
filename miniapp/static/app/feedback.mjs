/* createFeedback: explicit state and controller dependencies; no module-level side effects. */
export function createFeedback(env, dependencies = {}) {
  const {TG,app,life,motionHidden,resourceQuantity,toast,ui} = env;
  const reactionGate = life.createGate();
  let reactionTimer = null;
  let reactionFadeTimer = null;
  const effects = document.getElementById("effects");
  const careSymbols = {feed:"🍖",play:"🎾",sleep:"💤"};
  let effectTimer = null;
  function haptic(type="light") {
    try {
      if(type==="success" || type==="error") TG?.HapticFeedback?.notificationOccurred(type);
      else TG?.HapticFeedback?.impactOccurred(type);
    } catch {}
  }

  function tap() { haptic("light"); }

  function showToast(text) {
    toast.textContent = String(text || "");
    toast.classList.add("visible");
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => toast.classList.remove("visible"), 3500);
  }

  function playEffect(label, type="sparkle") {
    if (motionHidden() || !effects) return;
    effects.replaceChildren();
    const card = document.createElement("div");
    card.className = "effect-card effect-"+type;
    card.textContent = String(label);
    effects.append(card);
    // Only twelve short-lived, compositor-friendly particles; no canvas loop.
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (let i=0; i<12; i++) {
        const particle = document.createElement("span");
        particle.className = "effect-particle";
        particle.textContent = (i%3===0 ? "✦" : i%3===1 ? "💖" : "✨");
        particle.style.setProperty("--particle-index", String(i));
        particle.style.setProperty("--particle-angle", (i*30)+"deg");
        particle.style.setProperty("--particle-distance", (72+(i%4)*16)+"px");
        effects.append(particle);
      }
    }
    clearTimeout(effectTimer);
    effectTimer = setTimeout(() => effects.replaceChildren(), 1900);
  }

  function clearPetReaction() {
    clearTimeout(reactionTimer);
    clearTimeout(reactionFadeTimer);
    reactionTimer=null;
    reactionGate.reset();
    const scene=app.querySelector(".pet-scene");
    if(!scene)return;
    delete scene.dataset.reaction;
    scene.querySelector(".pet-expression")?.remove();
    const layer=scene.querySelector(".pet-reaction-layer");
    if(layer)layer.replaceChildren();
    const speech=scene.querySelector(".pet-speech");
    if(speech)speech.textContent="";
  }

  function reactPet(p, kind, confirmed=false) {
    if(!p||motionHidden()||ui.tab!=="home"||ui.pet?.id!==p.id)return false;
    const scene=app.querySelector(".pet-scene");
    if(!scene)return false;
    const reaction=life.reaction(p,kind,confirmed);
    if(!reaction)return false;
    const token=reactionGate.begin(p.id,Date.now(),reaction.ms,confirmed);
    if(token===null)return false;
    clearTimeout(reactionTimer);
    clearTimeout(reactionFadeTimer);
    scene.querySelector(".pet-expression")?.remove();
    scene.dataset.reaction=reaction.motion;
    const layer=scene.querySelector(".pet-reaction-layer");
    const speech=scene.querySelector(".pet-speech");
    if(speech)speech.textContent=reaction.text;
    if(layer){
      const prop=document.createElement("span");
      prop.className="pet-reaction-prop";
      prop.textContent=reaction.symbol;
      layer.replaceChildren(prop);
    }
    const path=life.expressionPath(p,reaction.expression);
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(path&&path!==p.image&&!reduced){
      const img=new Image();
      img.className="pet-expression";
      img.alt="";
      img.setAttribute("aria-hidden","true");
      img.onload=()=>{
        if(reactionGate.current(token,p.id)&&!motionHidden()&&scene.isConnected){
          scene.querySelector(".pet-actor")?.append(img);
        }
      };
      // Broken/missing assets leave the authoritative portrait untouched.
      img.src=path;
    }
    reactionFadeTimer=setTimeout(()=>{
      if(reactionGate.current(token,p.id))scene.querySelector(".pet-expression")?.classList.add("is-leaving");
    },Math.max(0,reaction.ms-160));
    reactionTimer=setTimeout(()=>{
      if(reactionGate.finish(token))clearPetReaction();
    },reaction.ms);
    return true;
  }

  function petGreeting() {
    if(!ui.pet||ui.busy)return;
    if(reactPet(ui.pet,"pat"))haptic("soft");
  }

  function showActionEffect(kind, code, before, after, message) {
    if (!before || !after || before.id !== after.id) return;
    const careConfirmed=kind==="care"&&(message.startsWith("✅")||message.startsWith("💕"));
    const localCare=careConfirmed&&reactPet(after,code,true);
    if (after.level > before.level) {
      playEffect("🎉 Новый уровень! "+after.level+" / "+(after.max_level||ui.config.progression?.max_level||100), "level");
      haptic("success");
      return;
    }
    // Announce only changes confirmed in the authoritative DB snapshot.
    if (careConfirmed) {
      if(!localCare)playEffect((careSymbols[code]||"💗")+" Уход выполнен", "care");
      return;
    }
    if (kind === "buy" && after.balance < before.balance) {
      playEffect("🛍 Покупка успешна", "purchase");
      return;
    }
    if (kind === "wear" && before.worn.join(",") !== after.worn.join(",")) {
      playEffect("🎀 Образ обновлён", "care");
      return;
    }
    if (["skill_learn","specialization","level_claim"].includes(kind)&&message.startsWith("✅")) {
      playEffect(message,kind==="level_claim"?"reward":"level");return;
    }
    if (kind === "profession" && before.profession !== after.profession) {
      playEffect("🎓 Новая профессия!", "level");
      return;
    }
    if (kind === "craft" && !(before.crafts||[]).includes(code) && (after.crafts||[]).includes(code)) {
      const recipe = ui.config.recipes.find(x=>x.code===code);
      playEffect((recipe?.icon || "🎁")+" Новый сувенир!", "reward");
      return;
    }
    if (kind === "build_room" &&
        Number(after.house_rooms?.[code]||0) > Number(before.house_rooms?.[code]||0)) {
      const room = ui.config.house_rooms.find(r=>r.code===code);
      playEffect((room?.icon || "🏡")+" Комната улучшена!", "level");
      return;
    }
    if (kind === "room_use" && message.startsWith("✅") &&
        !(before.house_used||[]).includes(code) && (after.house_used||[]).includes(code)) {
      playEffect(message, "care");
      return;
    }
    if (kind==="business_build" &&
        (after.businesses?.units?.[code]?.level||0)>(before.businesses?.units?.[code]?.level||0)) {
      playEffect("🏪 Предприятие улучшено!", "level");
      return;
    }
    if (["farm_harvest","fish_reel","country_upgrade","country_sell"].includes(kind)&&message.startsWith("✅")) {
      playEffect(message,kind==="country_upgrade"?"level":"reward");return;
    }
    if (kind==="tycoon_hire" && (after.businesses?.units?.[code]?.workers||0)>(before.businesses?.units?.[code]?.workers||0)) {
      playEffect("🧑‍🔧 Новый работник!", "level");return;
    }
    if (kind==="business_start" && !before.businesses?.units?.[code]?.job &&
        after.businesses?.units?.[code]?.job) {
      playEffect("⚙️ Производство запущено", "care");
      return;
    }
    if (kind==="business_collect" &&
        (after.businesses?.units?.[code]?.stock||0)>(before.businesses?.units?.[code]?.stock||0)) {
      playEffect("📦 Товары на складе!", "reward");
      return;
    }
    if ((kind==="business_sell" || kind==="tycoon_order") && after.balance>before.balance) {
      playEffect("🍬 +"+(after.balance-before.balance)+" ирисок!", "reward");
      return;
    }
    if (kind==="studio_equip" && message.startsWith("✅")) {
      playEffect("🎨 Новый образ питомца!", "care");return;
    }
    if (kind==="season_claim" && message.startsWith("✅")) {
      playEffect("🎖 Новый титул в коллекции!", "reward");return;
    }
    if (kind==="season_equip" && message.startsWith("✅")) {
      playEffect("👑 Титул обновлён!", "care");return;
    }
    if (kind.startsWith("market_") && message.startsWith("✅")) {
      playEffect(kind==="market_create"?"📣 Объявление размещено":kind==="market_buy"?
         "🛍 Сделка совершена!":"↩️ Товары возвращены",kind==="market_buy"?"reward":"care");
      return;
    }
    let success = false;
    if (kind === "claim") {
      success = Boolean(before.trip && !after.trip);
    } else if (kind === "daily") {
      const previous = before.daily.filter(t => t.claimed).length;
      success = after.daily.filter(t => t.claimed).length > previous;
    }
    if (success) {
      const xp = Math.max(0,after.xp-before.xp);
      const coins = Math.max(0,after.balance-before.balance);
      const resources = ui.config.materials
        .filter(m => resourceQuantity(after,m.code)>resourceQuantity(before,m.code))
        .map(m => m.icon+" +"+(resourceQuantity(after,m.code)-resourceQuantity(before,m.code)));
      const gain = [xp>0?"⭐ +"+xp+" XP":"",coins>0?"🍬 +"+coins:"",...resources]
        .filter(Boolean).join("  ");
      playEffect(gain || "🎁 Награда получена!", "reward");
    }
  }
  function stopEffects(){clearTimeout(effectTimer);effects?.replaceChildren();}
  return {haptic,tap,showToast,playEffect,clearPetReaction,reactPet,petGreeting,showActionEffect,stopEffects};
}
