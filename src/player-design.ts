// Presentation only. Preserve the existing links, forms, data hooks and script contents.
const pages:Record<string,string>={
 '/account':'account','/battle-pass/season-2':'season','/winterfest':'winter',
 '/membership':'premium','/profile/customize':'editor','/collections':'collections'
};
const shared=String.raw`
body[data-player-ui]{
 --ui-bg:#0d0b14;--ui-card:#15121f;--ui-raised:#1c1829;--ui-line:#2a2438;
 --ui-text:#ece9f5;--ui-note:#9a93ad;--ui-violet:#8b5cf6;--ui-gold:#f5b83d;--ui-green:#22c55e;
 background:var(--ui-bg)!important;color:var(--ui-text)!important;font-family:Inter,system-ui,sans-serif!important;
 font-variant-numeric:tabular-nums;font-size:15px;line-height:1.45
}
body[data-player-ui][data-dropso-shell] main{box-sizing:border-box!important;width:100%!important;max-width:1440px!important;margin-inline:auto!important;padding:24px clamp(16px,3vw,48px) 96px!important}
body[data-player-ui] :focus-visible{outline:3px solid var(--ui-gold)!important;outline-offset:3px}
body[data-player-ui] :is(button,input,select,textarea,summary){font-family:inherit;border-radius:8px;touch-action:manipulation}
body[data-player-ui] main :is(input:not([type=checkbox],[type=radio],[type=range]),select,textarea){background:var(--ui-raised)!important;color:var(--ui-text)!important;border:1px solid var(--ui-line)!important;font-size:15px!important}
body[data-player-ui] main button:disabled{cursor:not-allowed;box-shadow:none!important}
body[data-player-ui] main :is(h1,h2,h3){font-family:inherit;letter-spacing:-.025em;text-shadow:none!important;text-transform:none!important;line-height:1.2}
body[data-player-ui] main h2{font-size:clamp(18px,1.5vw,23px)!important}
body[data-player-ui] :is(.ds-new-header,.ds-new-header nav,.ds-header-right){box-shadow:none!important;text-shadow:none!important}
body[data-player-ui][data-dropso-shell]>.ds-new-header{width:100%!important;max-width:1440px!important;margin:0 auto!important;padding:12px clamp(16px,3vw,48px)!important;border:0!important;border-bottom:1px solid var(--ui-line)!important;border-radius:0!important;background:var(--ui-card)!important;gap:12px!important;align-items:center!important;box-sizing:border-box}
body[data-player-ui] .ds-new-header :is(nav>a,.ds-more>summary,.ds-header-right>a:not(.ds-header-avatar)){
 font-size:14px!important;font-weight:600!important;background:transparent!important;box-shadow:none!important;
 border:0!important;color:var(--ui-text)!important;padding:8px!important;min-height:38px!important;white-space:nowrap;letter-spacing:normal!important
}
body[data-player-ui] .ds-new-header :is(nav>a,.ds-more>summary,.ds-header-right>a):is(:hover,[aria-current=page]){background:var(--ui-raised)!important;box-shadow:inset 0 -2px var(--ui-violet)!important}
body[data-player-ui] .ds-new-header :is(nav>a[href="/membership"],.ds-header-right>.ds-header-balance){color:var(--ui-gold)!important;background:color-mix(in srgb,var(--ui-gold) 8%,transparent)!important;border-radius:8px!important}
body[data-player-ui] .ds-new-header .ds-more-panel,.ui-account-menu>div{background:var(--ui-card)!important;border:1px solid var(--ui-line)!important;border-radius:12px!important}
.ui-account-menu{position:relative;flex:none}
.ui-account-menu summary{cursor:pointer;list-style:none;padding:8px;color:var(--ui-text);font-size:18px}
.ui-account-menu summary::-webkit-details-marker{display:none}
.ui-account-menu>div{position:absolute;right:0;top:100%;padding:8px;z-index:1000;width:220px}
.ui-account-menu #dropsoLogout{margin:0!important;display:block!important}
.ui-account-menu :is(button,a){display:block!important;text-align:left!important;width:100%;padding:12px!important;font-size:14px!important;text-decoration:none;box-sizing:border-box;color:var(--ui-text)}
.ui-account-menu :is(button,a):hover{background:var(--ui-raised)!important}
body[data-player-ui] #d1psyFooter{border-color:var(--ui-line)!important;color:var(--ui-note)!important}
body[data-player-ui] #d1psyFooter a{color:var(--ui-text)!important}
@media(min-width:761px) and (max-width:1320px){
 body[data-player-ui]>.ds-new-header{flex-wrap:wrap!important}
 body[data-player-ui]>.ds-new-header>nav{order:3;flex:1 0 100%!important;justify-content:center}
}
@media(max-width:760px){
 body[data-player-ui] .ds-new-header .ui-account-menu{grid-column:1/-1!important;justify-self:end!important;width:auto!important;order:99!important}
 body[data-player-ui] .ui-account-menu summary::before{content:"Аккаунт ";font-size:14px}
 body[data-player-ui][data-dropso-shell]>.ds-new-header{flex-wrap:wrap!important;gap:4px!important;padding:8px 12px!important}
 body[data-player-ui] .ds-new-header .ds-header-right{gap:4px!important;flex-wrap:wrap!important}
 body[data-player-ui] .ds-new-header>.ds-brand{font-size:19px!important}
 body[data-player-ui][data-dropso-shell] main{padding:16px 12px 110px!important}
 body[data-player-ui] main input{font-size:16px!important}
}
`;

const account=String.raw`
body[data-player-ui=account] .ds-home-grid.ui-groups{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:16px!important;margin:0!important}
.ui-groups>h2{grid-column:1/-1;margin:12px 0 0;color:var(--ui-text)}
body[data-player-ui=account] .ui-groups .ds-home-tile{border:1px solid var(--ui-line)!important;border-radius:12px!important;box-shadow:none!important;background:var(--ui-card)!important;display:flex!important;aspect-ratio:auto!important;min-height:184px;height:auto!important;padding:16px!important;justify-content:flex-end!important;flex-direction:column}
body[data-player-ui=account] .ui-groups .ds-home-tile::before{display:block!important;content:''!important;inset:0!important;position:absolute;z-index:0!important;background-position:center!important;background-size:cover!important;opacity:.9!important}
body[data-player-ui=account] .ui-groups .ds-home-tile::after{display:block!important;content:'';position:absolute;inset:0;z-index:1;background:linear-gradient(0deg,var(--ui-bg),transparent 82%);pointer-events:none}
body[data-player-ui=account] .ui-groups .ds-tile-copy{position:relative!important;z-index:2;inset:auto!important;width:100%!important;display:grid!important;gap:6px;padding:0!important;text-shadow:none}
body[data-player-ui=account] .ui-groups .ds-tile-copy strong{clip-path:none!important;position:static!important;width:auto!important;height:auto!important;white-space:normal!important;overflow:visible!important;margin:0!important;font-size:18px!important;line-height:1.15!important;font-style:normal!important;font-weight:750!important;letter-spacing:-.025em}
body[data-player-ui=account] .ui-groups .ds-tile-copy span{font-size:13px!important;line-height:1.4!important;color:var(--ui-text)!important;padding:0!important}
body[data-player-ui=account] .ui-groups a:is([data-art=winterfest],[data-art=season2]){grid-column:span 2;min-height:270px;padding:24px!important}
body[data-player-ui=account] .ui-groups a:is([data-art=winterfest],[data-art=season2]) strong{font-size:clamp(26px,3vw,42px)!important}
body[data-player-ui=account] .ui-groups a:is([data-art=winterfest],[data-art=season2]) .ds-tile-copy:after{content:'Открыть →';background:var(--ui-violet);color:var(--ui-bg);font-size:14px;font-weight:750;padding:9px 16px;border-radius:8px;width:fit-content;margin-top:8px}
body[data-player-ui=account] .ui-groups .ds-home-tile:hover{border-color:var(--ui-violet)!important;box-shadow:0 6px 24px #8b5cf61f!important}
body[data-player-ui=account] :is(.ds-stat-card,.ds-inventory-panel,.trade-card,.ds-profile-hero,.collect-showcase,.ds-profile-tabs){border:1px solid var(--ui-line)!important;background-color:var(--ui-card)!important;box-shadow:none!important;border-radius:12px!important}
body[data-player-ui=account] .ds-profile-hero{min-height:150px;padding:24px!important}
body[data-player-ui=account] .ds-profile-tabs{display:flex;flex-wrap:wrap;gap:8px;padding:8px}
body[data-player-ui=account] :is(.ds-profile-tabs a,.inventory-filters button,.inv-item button,.ds-stat-card small){font-size:14px!important;box-shadow:none!important}
body[data-player-ui=account] .ds-profile-tabs a[aria-current=page]{background:var(--ui-raised)!important;box-shadow:inset 0 -2px var(--ui-violet)!important}
body[data-player-ui=account] .inventory-tools{gap:12px!important;flex-wrap:wrap}
body[data-player-ui=account] .ui-trade summary{cursor:pointer;padding:12px;background:var(--ui-raised);font-size:14px;margin:12px 0}
body[data-player-ui=account] #trade:not(:focus){-webkit-text-security:disc}
@media(min-width:1100px){
 body[data-player-ui=account] .ds-new-home:not([hidden]):has(.ui-groups){display:grid;grid-template-columns:minmax(0,3fr) minmax(260px,1fr);gap:20px;align-items:start}
 .ds-new-home #dsActiveRaids{grid-column:1/-1}
 body[data-player-ui=account] .ds-new-home:has(.ui-groups) .ds-home-stats{position:sticky;top:16px;margin:0;padding:16px;background:var(--ui-card);border:1px solid var(--ui-line);border-radius:12px;min-width:0}
 body[data-player-ui=account] .ds-new-home:has(.ui-groups) .ds-stats-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px}
 body[data-player-ui=account] .ds-stats-heading{flex-wrap:wrap}
 body[data-player-ui=account] .ds-stat-card{padding:12px!important;min-width:0;overflow-wrap:anywhere}
}
@media(max-width:920px){body[data-player-ui=account] .ds-home-grid.ui-groups{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important}}
@media(max-width:560px){body[data-player-ui=account] .ui-groups .ds-home-tile{min-height:160px;padding:12px!important}body[data-player-ui=account] .ui-groups a:is([data-art=winterfest],[data-art=season2]){min-height:190px;padding:16px!important}}
`;

const season=String.raw`
body[data-player-ui=season] main>*{min-width:0}
body[data-player-ui=season] main :is(.panel,.stats,.notice,.clock,.track-label,.task,.tabs button,.reward,.final){background:var(--ui-card)!important;border:1px solid var(--ui-line)!important;box-shadow:none!important;border-radius:12px!important}
body[data-player-ui=season] .hero{border-radius:16px;isolation:isolate;border:1px solid var(--ui-line);padding:20px!important}
body[data-player-ui=season] .hero h1{font-size:clamp(32px,3.8vw,56px)!important;font-style:normal!important;line-height:1!important}
body[data-player-ui=season] main .clock{padding:16px!important}
body[data-player-ui=season] #seasonRewards{--reward-height:174px!important;--level-head:44px!important;--reward-gap:8px!important;padding:14px!important}
body[data-player-ui=season] #seasonRewards .level{min-width:134px!important}
body[data-player-ui=season] #seasonRewards :is(.reward .muted,.reward-name,.reward button,.level>div:first-child,.level small,.track-label,.nav-row){font-size:13px!important;line-height:1.25!important}
body[data-player-ui=season] #seasonRewards .reward-name{max-height:50px!important}
body[data-player-ui=season] #seasonRewards .reward button{min-height:32px!important;white-space:normal!important}
body[data-player-ui=season] #seasonRewards .reward:not(.available) button:disabled{background:var(--ui-raised)!important;box-shadow:none!important;color:var(--ui-text)!important;border:0!important}
body[data-player-ui=season] #seasonRewards .premium{border-color:color-mix(in srgb,var(--ui-gold) 43%,var(--ui-line))!important;color:var(--ui-gold)}
body[data-player-ui=season] #seasonRewards .reward.available{border-color:var(--ui-violet)!important;box-shadow:0 0 12px #8b5cf636!important}
body[data-player-ui=season] main :is(.task.done,.reward.claimed){border-color:var(--ui-green)!important}
body[data-player-ui=season] main :is(.tabs button[aria-selected=true],.tabs button.active,.task .action,.reward.available button){background:var(--ui-violet)!important;color:var(--ui-bg)!important;font-weight:750!important;box-shadow:none!important}
body[data-player-ui=season] main :is(.tabs button,.task .action,.task .muted,.task strong,.progress-panel,.stats small,.notice,#status,.mission-heading){font-size:13px!important;line-height:1.4!important}
body[data-player-ui=season] .task p{font-size:15px!important}
body[data-player-ui=season] .tasks>:not(.task){grid-column:1/-1}
@media(min-width:1200px){
 body[data-player-ui=season] main{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(330px,28%);column-gap:20px;align-items:start;grid-template-rows:repeat(6,max-content) 1fr}
 body[data-player-ui=season] main>*{grid-column:1}
 body[data-player-ui=season] main>.lower{grid-column:2;grid-row:1/span 7;margin:0!important}
 body[data-player-ui=season] main .tasks{grid-template-columns:minmax(0,1fr);grid-auto-rows:auto;gap:12px}
 body[data-player-ui=season] .task{min-height:auto;padding:14px!important;background:var(--ui-raised)!important}
 body[data-player-ui=season] .tabs button{white-space:normal;padding:8px 4px!important;overflow-wrap:anywhere}
}
`;
const winter=String.raw`
body[data-player-ui=winter] main .wf-hero{box-shadow:none!important;border:1px solid var(--ui-line)!important;border-radius:16px!important}
body[data-player-ui=winter] main :is(.wf-countdown,.wf-panel,.wf-card,.wf-task,.wf-history,.wf-stats div){background:var(--ui-card)!important;border-radius:12px!important;border:1px solid var(--ui-line)!important;box-shadow:none!important}
body[data-player-ui=winter] .wf-layout>div{display:flex;flex-direction:column;gap:16px;min-width:0}
body[data-player-ui=winter] .wf-layout>div>.wf-panel{margin:0!important}
body[data-player-ui=winter] .wf-panel:has(#wfTasks){order:-1}
body[data-player-ui=winter] main :is(.wf-muted,.wf-task-reward,.wf-tag,.wf-card strong,.wf-footnote,.wf-partner-link,.wf-eligibility,.wf-task,.wf-history){font-size:14px!important;line-height:1.45!important}
body[data-player-ui=winter] main .wf-task-reward{color:var(--ui-gold)!important;white-space:nowrap}
body[data-player-ui=winter] main .wf-task{background:var(--ui-raised)!important;padding:12px!important}
body[data-player-ui=winter] main .wf-gold-button{background:var(--ui-violet)!important;color:var(--ui-bg)!important;box-shadow:none!important;border-radius:8px!important;border:0!important}
@media(min-width:1051px){body[data-player-ui=winter] main .wf-layout{grid-template-columns:minmax(0,2.5fr) minmax(300px,1fr)!important;gap:20px!important;align-items:start}}
`;
const premium=String.raw`
body[data-player-ui=premium] main :is(.membership-hero,.membership-plan,.membership-table,.membership-section,.membership-current){border-radius:12px!important;border:1px solid var(--ui-line)!important;background:var(--ui-card)!important;box-shadow:none!important}
body[data-player-ui=premium] main :is(.membership-hero,.membership-current){background:radial-gradient(ellipse at 86% 0,#f5b83d21,transparent 58%),var(--ui-card)!important}
body[data-player-ui=premium] main #plan-plus{border-color:var(--ui-gold)!important}
body[data-player-ui=premium] main #plan-lite .plan-name{color:var(--ui-text)!important}
body[data-player-ui=premium] main .membership-section{padding:clamp(12px,2vw,24px)}
body[data-player-ui=premium] main :is(.membership-plan li,.membership-table th,.membership-table td,.closed-label,.membership-disclaimer,.payment-note){font-size:14px!important;line-height:1.5!important}
body[data-player-ui=premium] .membership-plan{display:flex;flex-direction:column;gap:12px}
body[data-player-ui=premium] .membership-plan ul{flex:1}
body[data-player-ui=premium] .membership-table{overflow-x:auto!important}
body[data-player-ui=premium] .membership-table table{min-width:610px}
body[data-player-ui=premium] .membership-table tr:hover{background:var(--ui-raised)}
body[data-player-ui=premium] .membership-table :is(th,td){border-color:var(--ui-line)!important}
body[data-player-ui=premium] main .membership-cta:disabled{background:var(--ui-raised)!important;color:var(--ui-text)!important;border-color:var(--ui-line)!important}
`;
const editor=String.raw`
body[data-player-ui=editor] main :is(.panel,.product,.profile-selects>div,.profile-bio-field){background:var(--ui-card)!important;border:1px solid var(--ui-line)!important;border-radius:12px!important;box-shadow:none!important}
body[data-player-ui=editor] main .profile-selects>div,body[data-player-ui=editor] main .profile-bio-field{background:var(--ui-raised)!important;padding:12px}
body[data-player-ui=editor] main :is(.field,.muted,.product,.product button,.profile-subtitle,.profile-filters button,.profile-kind button,.cosmetic-title){font-size:14px!important;line-height:1.4!important}
body[data-player-ui=editor] main .style-preview{border-radius:12px!important}
body[data-player-ui=editor] #catalog .catalog{grid-template-columns:repeat(auto-fill,minmax(min(158px,100%),1fr))!important;gap:12px!important}
@media(min-width:1024px){
 body[data-player-ui=editor] main :is(.editor-layout,.membership-inline-layout){display:grid;grid-template-columns:minmax(0,2fr) minmax(300px,1fr)!important;gap:24px;align-items:start}
 body[data-player-ui=editor] main :is(.editor-layout>div,.membership-inline-preview){position:sticky;top:24px}
}
`;
const collections=String.raw`
body[data-player-ui=collections] main :is(.collect-hero,.collect-overview,.collect-card,.collect-section,.collect-filters,.collect-tabs,.collect-rarity-bar){background:var(--ui-card)!important;border:1px solid var(--ui-line)!important;border-radius:12px!important;box-shadow:none!important}
body[data-player-ui=collections] main .collect-hero{min-height:135px!important;padding:20px!important;background:radial-gradient(ellipse at 86% 20%,#8b5cf624,transparent 52%),var(--ui-card)!important}
body[data-player-ui=collections] main .collect-hero h1{font-size:clamp(24px,2.4vw,36px)!important}
body[data-player-ui=collections] #collectContent .collect-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:12px!important}
body[data-player-ui=collections] #collectContent .collect-card{background:var(--ui-raised)!important;padding:12px!important;gap:8px!important;min-width:0}
body[data-player-ui=collections] #collectContent .collect-card h3{font-size:15px!important;line-height:1.35!important;overflow-wrap:anywhere}
body[data-player-ui=collections] main :is(.collect-tabs button,.collect-group,.collect-muted,.collect-stock,.collect-button,.collect-rarity,.collect-actions button,.collect-page-controls){font-size:13px!important;line-height:1.4!important}
body[data-player-ui=collections] #collectContent .collect-price{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:5px;color:var(--ui-gold)!important;font-size:15px!important;white-space:normal!important}
body[data-player-ui=collections] #collectContent .collect-price>*{white-space:nowrap!important;overflow-wrap:normal!important}
body[data-player-ui=collections] main .collect-card .collect-actions button{white-space:normal;min-height:36px;box-shadow:none!important;border-radius:8px!important}
body[data-player-ui=collections] main .collect-card .collect-actions .collect-primary:enabled{background:var(--ui-violet)!important;color:var(--ui-bg)!important;border:none!important}
body[data-player-ui=collections] .collect-card:focus-within{border-color:var(--ui-violet)!important}
@media(max-width:1099px){body[data-player-ui=collections] #collectContent .collect-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important}}
@media(max-width:840px){body[data-player-ui=collections] #collectContent .collect-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}}
@media(max-width:620px){body[data-player-ui=collections] #collectContent .collect-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important}body[data-player-ui=collections] #collectContent .collect-actions{grid-template-columns:1fr!important}}
@media(max-width:355px){body[data-player-ui=collections] #collectContent .collect-grid{grid-template-columns:1fr!important}}
`;
const themes:Record<string,string>={account,season,winter,premium,editor,collections};
const groups=[
 ['','winterfest','season2'],
 ['События','advent','boss','red','black'],
 ['Игры','games','doors','vault'],
 ['Сообщество','streamers','wanted','clans','users'],
 ['Мой прогресс','level','savings','challenges']
];
function accountLayout(html:string){
 const form=html.match(/<form method="post" action="\/logout" id="dropsoLogout"[^>]*>[\s\S]*?<\/form>/)?.[0];
 const avatar=/<a [^>]*class="ds-header-avatar"[^>]*>[\s\S]*?<\/a>/;
 if(form&&avatar.test(html)){
  html=html.replace(form,'').replace(avatar,a=>a+'<details class="ui-account-menu"><summary aria-label="Меню аккаунта">⌄</summary><div><a href="/account?view=profile">Мой профиль</a>'+form+'</div></details>');
 }
 html=html.replace(/<div class="trade-row"><input id="trade"[^>]*>[\s\S]*?<\/div>/,row=>'<details class="ui-trade"><summary>Изменить Steam Trade URL</summary>'+row+'</details>');
 const marker='<div class="ds-home-grid">',start=html.indexOf(marker);
 const end=html.indexOf('</div><section class="ds-home-stats"',start);
 if(start<0||end<0)return html;
 const original=html.slice(start+marker.length,end);
 const links=new Map<string,string>();
 for(const [a,id] of original.matchAll(/<a class="ds-home-tile" data-designer data-art="([\w-]+)"[^>]*>[\s\S]*?<\/a>/g)){
  links.set(id,a.replace(/<img class="ds-designer-art"[^>]*>/,''));
 }
 // Keep the original grid intact if a live event changes the set of destinations.
 if([...links.values()].length!==groups.flatMap(g=>g.slice(1)).length||groups.some(g=>g.slice(1).some(id=>!links.has(id)))||original.split('<a ').length!==links.size+1)return html;
 const content=groups.map(([label,...ids])=>(label?'<h2>'+label+'</h2>':'')+ids.map(id=>links.get(id)).join('')).join('');
 return html.slice(0,start)+'<div class="ds-home-grid ui-groups">'+content+html.slice(end);
}
export function playerDesign(html:string,path:string){
 const kind=pages[path];
 if(!Object.hasOwn(pages,path)||!html.includes('</head>')||!html.includes('<body')||html.includes('id="playerDesign"'))return html;
 if(kind==='season'&&!html.includes('data-s2-live'))return html;
 if(kind==='account')html=accountLayout(html);
 return html.replace('<body','<body data-player-ui="'+kind+'"').replace('</head>',()=>'<style id="playerDesign">'+shared+themes[kind]+'</style></head>');
}
