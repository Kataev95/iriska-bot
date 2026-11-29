/* Composition root. Controllers are created once; only lifecycle.start() starts work. */
import {createContext} from "./app/context.mjs?v=1";
import {registerEvents} from "./app/events.mjs?v=1";
import {createApi} from "./app/api.mjs?v=1";
import {createFeedback} from "./app/feedback.mjs?v=1";
import {createHubViews} from "./app/views/hubs.mjs?v=1";
import {createHomeViews} from "./app/views/home.mjs?v=1";
import {createAdventureViews} from "./app/views/adventures.mjs?v=1";
import {createCatalogViews} from "./app/views/catalog.mjs?v=1";
import {createRenderer} from "./app/renderer.mjs?v=1";
import {createSync} from "./app/sync.mjs?v=1";
import {createNavigation} from "./app/navigation.mjs?v=1";
import {createGameplay} from "./app/gameplay.mjs?v=1";
import {createRoutesEvents} from "./app/events/routes.mjs?v=1";
import {createArcadeEvents} from "./app/events/arcade.mjs?v=1";
import {createCountrysideEvents} from "./app/events/countryside.mjs?v=1";
import {createPetEvents} from "./app/events/pet.mjs?v=1";
import {createCollectionsEvents} from "./app/events/collections.mjs?v=1";
import {createMarketEvents} from "./app/events/market.mjs?v=1";
import {createTycoonEvents} from "./app/events/tycoon.mjs?v=1";
import {createInventoryEvents} from "./app/events/inventory.mjs?v=1";
import {createProgressionEvents} from "./app/events/progression.mjs?v=1";
import {createLifecycle} from "./app/lifecycle.mjs?v=1";

const env=createContext();
const api=createApi(env);
const feedback=createFeedback(env);
const hubs=createHubViews(env);
const views={...hubs,...createHomeViews(env,hubs),...createAdventureViews(env),...createCatalogViews(env)};
let routes,gameplay,lifecycle;
const renderer=createRenderer(env,{...views,...feedback,goToTab:(...args)=>routes.goToTab(...args)});
const sync=createSync(env,{...api,...feedback,...renderer,
 syncArcade:(...args)=>gameplay.syncArcade(...args),
 syncCountryside:(...args)=>gameplay.syncCountryside(...args),
 wakeScheduler:()=>lifecycle.wakeScheduler(),
 loadVisibleFeature:()=>routes.loadVisibleFeature()});
gameplay=createGameplay(env,{...api,...feedback,...renderer,...sync,
 wakeScheduler:()=>lifecycle.wakeScheduler(),resetSyncSchedule:()=>lifecycle.resetSyncSchedule()});
routes=createNavigation(env,{...renderer,...feedback,...sync,...gameplay,wakeScheduler:()=>lifecycle.wakeScheduler()});
lifecycle=createLifecycle(env,{...api,...feedback,...renderer,...sync,...gameplay,...routes});
const actions={...feedback,...renderer,...sync,...gameplay,...routes};
registerEvents(env,[
 createRoutesEvents(env,actions).handle,
 createArcadeEvents(env,actions).handle,
 createCountrysideEvents(env,actions).handle,
 createPetEvents(env,actions).handle,
 createCollectionsEvents(env,actions).handle,
 createMarketEvents(env,actions).handle,
 createTycoonEvents(env,actions).handle,
 createInventoryEvents(env,actions).handle,
 createProgressionEvents(env,actions).handle,
],routes.goBack);
lifecycle.start();
