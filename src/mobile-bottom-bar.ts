import {pwaPanel} from './pwa-assets.js';
import {destinationGroups} from './site-navigation.js';

const entries = [
  ['/account','Главная','m3 10 9-7 9 7v11h-7v-7h-4v7H3z'],
  ['/games','Игры','M7 7h10a4 4 0 0 1 4 4l1 5a2 2 0 0 1-4 2l-3-3H9l-3 3a2 2 0 0 1-4-2l1-5a4 4 0 0 1 4-4Zm0 3v4m-2-2h4m6-1h.01m3 2h.01'],
  ['/upgrader','Апгрейдер','m4 12 8-8 8 8M4 20l8-8 8 8'],
  ['/shop','Магазин','M4 8h16l1 13H3L4 8zm4 0V6a4 4 0 0 1 8 0v2'],
] as const;
const groups = [
  {label:'Dropso',links:[['/steam-topup','Пополнение Steam'],['/membership','Dropso Premium'],['/bonuses','Бонусы'],['/collections','Коллекции'],['/community','Сообщения']]},
  {label:'Игровые режимы',links:[['/contracts','Контракты'],['/games/three-doors','Три двери'],['/games/pick','Pick'],['/predict','Предикт']]},
  {label:'Дополнительно',links:[['/suggestions','Предложения'],['/account#application','Приложение']]},
];
// Coverage of the bottom bar is independent of the compact menu's contents.
const supportedRoutes=[...entries.map(e=>e[0]),...destinationGroups.flatMap(g=>g.links.map(([href])=>href)),...groups.flatMap(g=>g.links.map(([href])=>href)),'/irl','/winterfest','/most-wanted','/bosses/partners','/battle-pass/season-2','/messages'];
const icon=(drawing:string)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${drawing}"/></svg>`;
const styles = `<style id="dropso-mobile-bar-style">
#dropso-mobile-bar,#dropsoMobileMenu{display:none}
@media(max-width:760px){
 body[data-dropso-mobile-bar]::after{content:"";display:block;height:calc(76px + env(safe-area-inset-bottom,0px));flex-shrink:0}
 body[data-dropso-mobile-bar]>.ds-new-header>nav,body[data-dropso-mobile-bar] .dropso-site-shortcuts,body[data-dropso-mobile-bar] #dropsoSiteSidebar,body[data-dropso-mobile-bar] #dropsoSiteMenuToggle,body[data-dropso-mobile-bar] #mobileMenuToggle,body[data-dropso-mobile-bar] #accountLogoMenuToggle{display:none!important}
 body[data-dropso-mobile-bar]:has(#dropsoMobileMenu[open]){overflow:hidden!important}
 body[data-dropso-mobile-bar] .dropso-shop-header-nav a[href="/upgrader"],body[data-dropso-mobile-bar] .dropso-shop-header-nav a[href="/account"]{display:none!important}
 body[data-dropso-mobile-bar]>.ds-new-header{flex-wrap:nowrap!important;gap:6px!important;padding:10px 12px!important}
 /* The streamer entry is intentionally kept in the header on phones, without restoring the rest of the old rows. */
 body[data-dropso-mobile-bar]>.ds-new-header:has(.ds-header-streamer){display:grid!important;grid-template-columns:minmax(0,1fr) repeat(3,auto);width:calc(100% - 16px)!important;margin:8px auto!important;border-radius:22px!important}
 body[data-dropso-mobile-bar]>.ds-new-header:has(.ds-header-streamer)>.ds-header-right{display:contents!important}
 body[data-dropso-mobile-bar]>.ds-new-header .ds-header-streamer{grid-column:1/-1;grid-row:2;justify-self:end;min-height:34px!important;padding:6px 12px!important;font-size:12px!important;color:#f5dcff;border-color:#9561c5;background:linear-gradient(130deg,#40205d,#221532)!important}
 body[data-dropso-mobile-bar]>.ds-new-header .ds-header-avatar{grid-column:4;grid-row:1}
 body[data-dropso-mobile-bar]>.ds-new-header .ds-brand img{width:30px;height:30px}
 body[data-dropso-mobile-bar] .dropso-site-shortcuts:has(>.dropso-streamer-entry){display:flex!important}
 body[data-dropso-mobile-bar] .dropso-site-shortcuts:has(>.dropso-streamer-entry)>:not(.dropso-streamer-entry){display:none!important}
 body[data-dropso-mobile-bar] .ds-brand{font-size:clamp(16px,5vw,22px)!important;gap:5px!important}
 body[data-dropso-mobile-bar] .ds-header-right{flex-wrap:nowrap!important;gap:5px!important}
 body[data-dropso-mobile-bar] .ds-header-right>a{padding:5px 7px!important;min-height:36px!important;white-space:nowrap}
 body[data-dropso-mobile-bar] .ds-header-right .ds-header-avatar{width:36px!important;height:36px!important;padding:0!important;flex:none}
 #dropso-mobile-bar{position:fixed;inset:auto 0 0;z-index:1000;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:2px;box-sizing:border-box;padding:6px max(4px,env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom)) max(4px,env(safe-area-inset-left));border-top:1px solid #68458b;border-radius:18px 18px 0 0;background:#160f22f7;box-shadow:0 -4px 20px #08051080}
 #dropso-mobile-bar :is(a,button){box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-width:0;min-height:52px;margin:0;padding:4px 0;color:#d4c2e6;text-decoration:none;text-transform:none;font:650 clamp(10px,2.7vw,13px)/1.2 system-ui;letter-spacing:0;white-space:nowrap;border:0;border-radius:11px;background:transparent;cursor:pointer}
 #dropso-mobile-bar svg{width:24px;height:24px;flex:none}
 #dropso-mobile-bar :is([aria-current],[aria-expanded=true]){color:#fff;background:#442369;box-shadow:inset 0 0 0 1px #a663e5}
 #dropso-mobile-bar :focus-visible,#dropsoMobileMenu :focus-visible{outline:2px solid #e6bbff;outline-offset:-2px}
 #dropsoMobileMenu[open]{display:block;position:fixed;inset:auto 0 0;margin:0;box-sizing:border-box;width:100%;max-width:none;max-height:85dvh;overflow:auto;overscroll-behavior:contain;border:1px solid #8050a8;border-radius:22px 22px 0 0;padding:16px 14px calc(18px + env(safe-area-inset-bottom));background:#191124;color:#f7efff;font:14px/1.35 system-ui;box-shadow:0 -12px 40px #03010599}
 #dropsoMobileMenu::backdrop{background:#080511ad}
 #dropsoMobileMenu .ds-mobile-menu-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
 #dropsoMobileMenu h2{font-size:20px;margin:0;color:#fff}
 #dropsoMobileMenu button{border:1px solid #775098;border-radius:11px;background:#302041;color:white;min-width:44px;min-height:44px;font-size:20px;cursor:pointer}
 #dropsoMobileMenu section{margin:0 0 14px;padding:0;border:0;background:none;box-shadow:none}
 #dropsoMobileMenu h3{margin:0 0 7px;color:#d6a5ff;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
 #dropsoMobileMenu .ds-mobile-menu-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
 #dropsoMobileMenu a{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:46px;box-sizing:border-box;padding:9px 10px;border:1px solid #553770;border-radius:11px;background:#251936;color:#f6edff;font:650 13px/1.35 system-ui;text-decoration:none;overflow-wrap:anywhere}
 #dropsoMobileMenu a[aria-current]{background:#442369;border-color:#a663e5}
 #dropsoMobileMenu a span:last-child{color:#b889e7;flex:none}
}
</style>`;

export function withMobileBottomBar(html:string,path:string){
 path=path.replace(/\/+$/,'')||'/';
 const supported=supportedRoutes.some(href=>path===href||path.startsWith(href+'/'))||path==='/streamer'||path==='/streamer/live'||path==='/streamer/widgets'||path==='/streamer/connect'||path==='/streamer/challenges'||path==='/streamer/most-wanted'||path==='/streamer/dropso-bot'||path.startsWith('/streamer/oversight/');
 if(!supported||html.includes('id="dropso-mobile-bar"')||!/^\s*(?:<!doctype html|<html\b)/i.test(html)||!/<body\b[^>]*>/i.test(html)||!/<\/body>/i.test(html))return html;
 const active=entries.find(([href])=>path===href||path.startsWith(href+'/'))?.[0];
 const links=entries.map(([href,label,drawing])=>`<a href="${href}"${href===active?' aria-current="page"':''}>${icon(drawing)}<span>${label}</span></a>`).join('');
 const menu=groups.map(g=>`<section><h3>${g.label}</h3><div class="ds-mobile-menu-links">${g.links.map(([href,label])=>`<a href="${href}"${href===path?' aria-current="page"':''}><span>${label}</span><span aria-hidden="true">›</span></a>`).join('')}</div></section>`).join('');
 const bar=`<nav id="dropso-mobile-bar" aria-label="Мобильная навигация">${links}<button id="dropsoMobileMenuToggle" type="button" aria-controls="dropsoMobileMenu" aria-haspopup="dialog" aria-expanded="false"${!active?' aria-current="location"':''}>${icon('M4 6h16M4 12h16M4 18h16')}<span>Меню</span></button></nav><dialog id="dropsoMobileMenu" aria-labelledby="dropsoMobileMenuTitle"><div class="ds-mobile-menu-head"><h2 id="dropsoMobileMenuTitle">Меню Dropso</h2><button type="button" id="dropsoMobileMenuClose" aria-label="Закрыть меню">×</button></div>${menu}</dialog><script id="dropsoMobileMenuScript">(()=>{const d=document.getElementById('dropsoMobileMenu'),b=document.getElementById('dropsoMobileMenuToggle');const media=typeof matchMedia==='function'?matchMedia('(max-width:760px)'):null;b.onclick=()=>{if(!d.open){d.showModal();b.setAttribute('aria-expanded','true')}};document.getElementById('dropsoMobileMenuClose').onclick=()=>d.close();d.addEventListener('close',()=>{b.setAttribute('aria-expanded','false');if((!media||media.matches)&&!document.getElementById('d1PwaPanel')?.open)b.focus()});d.addEventListener('click',e=>{if(e.target===d&&e.clientY<d.getBoundingClientRect().top)d.close()});media?.addEventListener?.('change',()=>{if(!media.matches&&d.open)d.close()})})();</script>`;
 const styled=/<\/head>/i.test(html)?html.replace(/<\/head>/i,styles+'</head>'):html.replace(/<body\b/i,styles+'<body');
 return styled.replace(/<body\b/i,'<body data-dropso-mobile-bar').replace(/<\/body>/i,()=>bar+(path!=='/account'&&!html.includes('id="d1PwaPanel"')?pwaPanel:'')+'</body>');
}
