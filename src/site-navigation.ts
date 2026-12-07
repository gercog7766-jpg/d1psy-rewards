import {brandLogoUrl} from './site-branding.js';
import {accountFooterHtml,accountFooterStyles} from './account-footer-hotfix.js';

export const destinationGroups: ReadonlyArray<{label:string;links:ReadonlyArray<readonly [string,string]>}> = [
  {label:'Аккаунт', links:[['/account','Главная'], ['/level','Dropso LEVEL'], ['/bonuses','Бонусы'], ['/statistics','Статистика'], ['/profile/customize','Оформление профиля'], ['/referrals','Рефералы'], ['/savings','Накопления'], ['/account#inventory','Инвентарь'], ['/account#application','Приложение']]},
  {label:'Общение', links:[['/users','Пользователи'], ['/community','Сообщения'], ['/notifications','Уведомления']]},
  {label:'Игровые режимы', links:[['/shop','Магазин'], ['/upgrader','Апгрейдер'], ['/contracts','Контракты'], ['/games/three-doors','Три двери'], ['/games/pick','Pick'], ['/games','Игры'], ['/predict','Предикт'], ['/bosses','Боссы'], ['/challenges','Челленджи'], ['/streamers','Стримеры'], ['/suggestions','Предложения'], ['/clans','Кланы'], ['/black-box','Чёрный ящик'], ['/games/red-button','Красная кнопка']]},
  {label:'События', links:[['/predict/major-pickem','Major Pick’em'], ['/advent','Адвент-календарь'], ['/vault','THE VAULT'], ['/season','NIGHT SHIFT']]},
];
const destinations = destinationGroups.flatMap(group=>group.links);

const styles = `<style id="dropsoSiteNavigationStyle">
body[data-dropso-shell]{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
body[data-dropso-shell] .dropso-home,body[data-dropso-shell] .dropso-site-header a,body[data-dropso-shell] .dropso-site-sidebar a,body[data-dropso-shell] .dropso-site-sidebar summary{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;text-decoration:none;letter-spacing:0;text-transform:none}
body[data-dropso-shell]>.dropso-site-header{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:16px;width:min(1440px,100%);min-height:72px;margin:0 auto;padding:12px clamp(14px,3vw,30px);position:relative;z-index:20}
body[data-dropso-shell]:not([data-ds-home-profile]):not([data-ds-shared-header])>.dropso-site-header{width:min(calc(100% - 24px),1720px);margin:12px auto 10px;border:1px solid #d88aff;border-radius:999px;background:radial-gradient(ellipse at 4% 125%,#a82df4b8,transparent 24%),radial-gradient(ellipse at 97% 129%,#bb39ffad,transparent 22%),linear-gradient(180deg,#2c124a,#10091c 60%,#241035);box-shadow:0 0 7px #c46affb0,0 0 19px #912bea65,inset 0 1px 5px #f0afff80,inset 0 -2px 9px #a532e8a0}
@media(max-width:760px){body[data-dropso-shell]:not([data-ds-home-profile]):not([data-ds-shared-header])>.dropso-site-header{width:calc(100% - 16px);margin:8px auto;border-radius:22px}}
body[data-dropso-shell] .dropso-home{display:inline-flex;align-items:center;flex:none;gap:9px;min-height:44px;color:#f6edff!important;background:transparent!important;border:0!important;padding:0!important;font-size:20px!important;font-weight:800!important;line-height:1.2!important;white-space:nowrap}
body[data-dropso-shell] .dropso-home img{display:block;width:32px!important;height:32px!important;object-fit:contain;flex:none;filter:drop-shadow(0 0 8px #9e2df533)}
body[data-dropso-shell] .dropso-site-shortcuts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
body[data-dropso-shell] .dropso-site-shortcuts a{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 13px;border:1px solid #70428f;border-radius:10px;background:#241431;color:#f2e6fc;font-size:13px;font-weight:650;line-height:1.3}
body[data-dropso-shell] .dropso-mobile-premium{display:none!important}
@media(max-width:1099px){body[data-dropso-shell] .dropso-site-shortcuts .dropso-mobile-premium{display:inline-flex!important;color:#ffe092;border-color:#9862d9;background:#251735;white-space:nowrap}}
body[data-dropso-shell] .bank-header-link[href="/bank"]{color:#ffe49e;background:linear-gradient(135deg,#6823a4,#28153d);border-color:#b65ce9}
@media(max-width:620px){body[data-dropso-shell]>.dropso-site-header{flex-wrap:wrap}body[data-dropso-shell] .dropso-site-shortcuts:has(.bank-header-link){order:3;flex:0 0 100%;justify-content:center}body[data-dropso-shell] .dropso-site-shortcuts .bank-header-link{font-size:12px;padding:8px 10px}}
body[data-dropso-shell] .dropso-nav-toggle{display:none;flex:none;width:44px;height:44px;align-items:center;justify-content:center;color:#f1dfff;border:1px solid #684481;border-radius:10px;background:#241431;cursor:pointer}
body[data-dropso-shell] .dropso-nav-toggle svg,#accountLogoMenuToggle svg{width:23px;height:23px;display:block;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
body[data-dropso-shell] .dropso-site-header a:focus-visible,body[data-dropso-shell] .dropso-site-sidebar :focus-visible{outline:2px solid #d7a4ff;outline-offset:3px}
body[data-dropso-shell] .dropso-site-sidebar{box-sizing:border-box;margin:0 14px 12px;padding:10px;border:1px solid #7945a360;border-radius:16px;background:linear-gradient(155deg,#251535,#120c1c 70%);box-shadow:0 16px 40px #0004;color:#f2e6fc;scrollbar-width:thin}
body[data-dropso-shell] .dropso-site-sidebar details{display:block}
body[data-dropso-shell] .dropso-site-sidebar summary{min-height:44px;padding:11px 12px;cursor:pointer;font-size:14px;font-weight:700}
body[data-dropso-shell] .dropso-site-sidebar nav{display:grid;gap:6px;flex-wrap:initial}
body[data-dropso-shell] .dropso-site-sidebar .dropso-nav-group{display:grid;gap:2px;min-width:0}
body[data-dropso-shell] .dropso-site-sidebar .dropso-nav-group+.dropso-nav-group{padding-top:6px;border-top:1px solid #8651a94f}
body[data-dropso-shell] .dropso-site-sidebar details:not([open])+nav{display:none}
body[data-dropso-shell] .dropso-site-sidebar nav a{display:flex;align-items:center;min-height:36px;padding:7px 9px;border:1px solid transparent;border-radius:8px;color:#f0e4fc;background:transparent;font-size:13px;font-weight:650;line-height:1.35;min-width:0;overflow-wrap:anywhere}
body[data-dropso-shell] .dropso-site-sidebar nav a:hover,body[data-dropso-shell] .dropso-site-sidebar nav a[aria-current]{background:#7539a535;border-color:#9254bd70;color:white}
body[data-dropso-shell] a.brand,body[data-dropso-shell] div.brand{display:none!important}
body[data-dropso-shell] #accountLogoMenuToggle{font-size:14px;letter-spacing:0}
body[data-dropso-shell] .desktop-account-sidebar .desktop-account-brand{display:none}
body[data-dropso-shell] .desktop-account-sidebar .desktop-account-group>a,body[data-dropso-shell] .desktop-account-sidebar .desktop-account-group>button{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
body[data-dropso-shell] #d1psyFooter{box-sizing:border-box;width:min(1380px,calc(100% - 28px));max-width:1380px;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
body[data-dropso-shell] #d1psyFooter .footer-brand{font-size:15px}
@media(min-width:1100px){
 body[data-dropso-shell] .dropso-site-layout{display:grid;grid-template-columns:210px minmax(0,1fr);gap:24px;align-items:start;width:min(1440px,100%);box-sizing:border-box;margin:0 auto;padding:0 24px}
 body[data-dropso-shell] .dropso-site-layout>.dropso-site-sidebar{position:sticky;top:16px;max-height:calc(100dvh - 32px);overflow-y:auto;margin:0}
 body[data-dropso-shell] .dropso-site-sidebar details{display:none}
 body[data-dropso-shell] .dropso-site-sidebar details:not([open])+nav{display:grid}
 body[data-dropso-shell] .dropso-site-layout>main{box-sizing:border-box;width:100%;min-width:0;max-width:100%;margin:0;padding-inline:clamp(0px,1vw,14px)}
}
@media(max-width:1099px){body[data-dropso-shell] .dropso-site-sidebar .dropso-nav-group{grid-template-columns:repeat(2,minmax(0,1fr))}body[data-dropso-shell] .dropso-site-sidebar nav a{min-height:44px}}
@media(max-width:1099px){body[data-dropso-shell] .dropso-nav-toggle{display:inline-flex}body[data-dropso-shell] .dropso-site-sidebar[data-mobile-nav-ready] details{display:none}body[data-dropso-shell] .dropso-site-sidebar[data-mobile-nav-ready]:not(:has(details[open])){display:none}body[data-dropso-shell]>.dropso-site-header{min-height:60px;padding-block:8px}}
@media(max-width:620px){body[data-dropso-shell]>.dropso-site-header #mobileMenuToggle{display:flex;margin-left:auto;flex:none}body[data-dropso-shell] .dropso-site-shortcuts:empty{display:none}body[data-dropso-shell] #accountLogoMenuToggle{display:none!important}}
@media(max-width:420px){body[data-dropso-shell]>.dropso-site-header{gap:10px}body[data-dropso-shell] .dropso-site-shortcuts a{padding:8px 10px}body[data-dropso-shell] .dropso-home{font-size:20px!important}}
</style>`;

const boot = `<script id="dropsoSiteNavigationScript">(()=>{
 function start(){
  const sidebar=document.getElementById('dropsoSiteSidebar');
  const main=document.querySelector('body>main');
  if(sidebar&&main){
   const layout=document.createElement('div');layout.className='dropso-site-layout';
   sidebar.before(layout);layout.append(sidebar,main);
  }
  const toggle=document.getElementById('accountLogoMenuToggle');
  if(toggle){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M4 6h16M4 12h16M4 18h16');svg.append(path);toggle.replaceChildren(svg)}
  const header=document.querySelector('.dropso-site-header'),mobileToggle=document.getElementById('mobileMenuToggle');
  if(header&&mobileToggle&&typeof matchMedia==='function'){
   const placeholder=document.createComment('mobile account menu position');mobileToggle.before(placeholder);
   const media=matchMedia('(max-width:620px)');const sync=()=>{if(media.matches)header.append(mobileToggle);else if(placeholder.parentNode)placeholder.after(mobileToggle)};media.addEventListener('change',sync);sync();
  }
  const siteToggle=document.getElementById('dropsoSiteMenuToggle'),details=sidebar?.querySelector('details');
  if(siteToggle&&details){sidebar.dataset.mobileNavReady='true';siteToggle.addEventListener('click',()=>{details.open=!details.open;siteToggle.setAttribute('aria-expanded',String(details.open))});details.addEventListener('toggle',()=>siteToggle.setAttribute('aria-expanded',String(details.open)))}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();</script>`;

/** Shared document navigation runs after page-specific HTML decorations. */
export function withSiteNavigation(html:string,path:string){
 path=path.replace(/\/+$/,'')||'/';
 if(!/^\s*(?:<!doctype html|<html\b)/i.test(html)||!/<body\b/i.test(html)||!/<\/body>/i.test(html)
   ||/^\/(?:obs|streamer\/obs|auth|api|desktop)(?:\/|$)/.test(path)
   ||html.includes('id="dropsoSiteNavigationStyle"'))return html;
 const wide=path==='/shop'||path==='/upgrader';
 const sidebar=!wide&&path!=='/account'&&path!=='/'&&!/^\/(?:admin|privacy|rules|terms)(?:\/|$)/.test(path);
 const current=destinations.filter(([href])=>path===href||path.startsWith(href+'/')).sort((a,b)=>b[0].length-a[0].length)[0]?.[0];
 const links=destinationGroups.map(group=>`<div class="dropso-nav-group" role="group" aria-label="${group.label}">${group.links.map(([href,label])=>`<a href="${href}"${href===current?' aria-current="page"':''}>${label}</a>`).join('')}</div>`).join('');
 const menu=sidebar?`<aside id="dropsoSiteSidebar" class="dropso-site-sidebar"><details><summary>Меню Dropso</summary></details><nav aria-label="Меню Dropso">${links}</nav></aside>`:'';
 const brand=`<a class="dropso-home" href="/account" aria-label="Dropso — на главную"><img src="${brandLogoUrl}" alt="" width="32" height="32"><span>Dropso</span></a>`;
 const shortcut=path==='/shop'?'<a href="/upgrader">Апгрейдер</a>':path==='/upgrader'?'<a href="/shop">Магазин</a>':path.startsWith('/admin/bosses')?'<a href="/admin">Админка</a>':'';
 const header=`<header class="dropso-site-header">${brand}<nav class="dropso-site-shortcuts" aria-label="Переходы">${shortcut}<a class="dropso-contracts-entry" href="/contracts">Контракты</a><a class="dropso-streamer-entry" href="/streamer">Стримерская</a>${path==='/account'?'<a class="bank-header-link" href="/battle-pass/season-2">Battle Pass</a><a class="bank-header-link" href="/bank">Dropso Bank</a><a class="dropso-mobile-premium" href="/membership">♕ Premium</a>':''}</nav>${sidebar?'<button type="button" id="dropsoSiteMenuToggle" class="dropso-nav-toggle" aria-label="Открыть меню" aria-controls="dropsoSiteSidebar" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>':''}</header>${menu}`;
 // Process static markup without touching script templates, selectors or strings.
 html=html.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi).map((part,index)=>index%2?part:part
   .replace(/<(?:button|a)\b[^>]*\bid=["']promoOpen["'][^>]*>[\s\S]*?<\/(?:button|a)>/gi,'<a id="bonusesLink" class="shoplink" href="/bonuses">Бонусы</a>')
   .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi,'')
   .replace(/(<a\b[^>]*href=["'])\/account(["'][^>]*>\s*(?:Мой профиль|Личный кабинет)\s*(?:↗)?\s*<\/a>)/gi,'$1/account?view=profile$2')
   .replace(/<a\b[^>]*href=["'](?:\/account|\/)["'][^>]*>\s*(?:←\s*)?(?:На главную|На главный экран|Главная|Домой)\s*<\/a>/gi,'')
 ).join('');
 const footer=accountFooterHtml.replace(/D1PSY Rewards/g,'Dropso').replace('<strong>Dropso</strong>',`<img src="${brandLogoUrl}" alt="" width="30" height="30"><strong>Dropso</strong>`);
 html=html.replace(/<body\b([^>]*)>/i,(_match,attrs)=>`<body${attrs} data-dropso-shell>${header}`);
 const addStyles=(value:string)=>{html=/<\/head>/i.test(html)?html.replace(/<\/head>/i,value+'</head>'):html.replace(/<body\b/i,value+'<body')};
 if(!html.includes('id="d1psyFooterStyles"'))addStyles(accountFooterStyles);
 addStyles(styles);
 return html.replace(/<\/body>/i,()=>footer+boot+'</body>');
}
