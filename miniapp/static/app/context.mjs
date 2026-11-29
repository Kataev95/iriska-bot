/* Shared UI state; create once per Mini App instance. */
export function createContext(){
  const TG = window.Telegram?.WebApp;
  const app = document.getElementById("app");
  const nav = document.getElementById("bottom-nav");
  const wallet = document.getElementById("wallet");
  const modal = document.getElementById("modal");
  const toast = document.getElementById("toast");
  const ui = { config: null, pet: null, pets: [], selected: null, tab: "home",
               group: "food", businessCode: "florist", mapLocation: null, seedCode: "wheat", busy: false, syncing: false, lastSync: 0,
               syncSerial: 0, clockDelta: 0, toastTimer: 0, picker: false,
               studioMode:"frames",
               studio:null, studioLoading:false, studioFetchedAt:0, studioRequest:0,
               season:null, seasonLoading:false,
               seasonFetchedAt:0, seasonRequest:0,
               league: null, leagueLoading:false, leagueFetchedAt:0, leagueRequest:0,
               market: null, marketLoading:false, marketFetchedAt:0,
               marketRequest:0, marketSelection:{kind:"material",code:"leaf",quantity:1,price:2} };
  const navigation = window.PetsNavigation.create();
  const tabs = window.PetsNavigation.tabs;
  const design = window.PetsWorldUI;
  const worldMap = window.PetsMap;
  const country = window.PetsCountryside;
  const arcade = window.PetsArcade;
  const progression = window.PetsProgression;
  const runtime = window.PetsRuntime;
  const readGate = runtime.createReadGate();
  const icon = design.icon;
  const life = window.PetsLife;
  let inactive = false;
  const motionHidden = () => document.hidden || inactive;
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const online = () => window.navigator?.onLine !== false;
  const emoji = {food:"🍪",wear:"🎀",freeze:"🧊",house:"🏠"};
  const resourceQuantity = (p, code) => Math.max(0,Number(p.materials?.[code] || 0));
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
  const value = n => Math.max(0, Math.round(Number(n || 0)));
  const serverNow = () => (Date.now() + ui.clockDelta) / 1000;
  const syncClock = p => {if(Number.isFinite(Number(p.server_time))) ui.clockDelta = p.server_time*1000-Date.now();};
  function duration(seconds) {
    const total = Math.max(0,Math.ceil(seconds/60));
    if (total>=60) return Math.floor(total/60)+' ч '+(total%60)+' мин';
    return Math.max(1,total)+' мин';
  }
  function setInactive(value){inactive=value;}
  return {TG,app,nav,wallet,modal,toast,ui,navigation,tabs,design,worldMap,country,arcade,progression,runtime,readGate,icon,life,motionHidden,motionPreference,online,emoji,resourceQuantity,safe,value,serverNow,syncClock,duration,setInactive};
}
