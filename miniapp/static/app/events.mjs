/* One delegated listener; ordered feature handlers preserve event precedence. */
export function registerEvents(env,handlers,goBack){
  const {ui,modal}=env;
  try {env.TG?.BackButton?.onClick(goBack);} catch {}
  document.addEventListener("keydown",e=>{if(e.key==="Escape")goBack();});
  document.addEventListener("click",async e=>{
    const target=e.target.closest("button");
    if(!target||target.disabled||ui.busy)return;
    if(!modal.classList.contains("hidden")&&!modal.contains(target))return;
    for(const handler of handlers){if(await handler(target))return;}
  });
}
