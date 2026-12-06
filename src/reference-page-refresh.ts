import {readFileSync} from 'node:fs';
import {registerDecorativeArtwork} from './decorative-artwork.js';

const pages:Record<string,string>={'/membership':'premium','/battle-pass/season-2':'s2','/games/wordly':'wordly','/games/checkers':'checkers','/games/defuse':'defuse','/games/tic-tac-toe':'tic-tac-toe','/games/night-run':'night-run','/games/minesweeper':'minesweeper','/community':'messages','/messages':'messages'};
const covers=Object.fromEntries(['wordly','checkers','defuse','tic-tac-toe','night-run','minesweeper'].map(k=>[k,registerDecorativeArtwork(readFileSync(new URL('../assets/games/covers/'+k+'-v1-480.webp',import.meta.url)),'webp')]));
// Decorative art is restricted to headers / lobby, never painted over a live board or canvas.
const sweep='linear-gradient(151deg,transparent 0 34%,#9c24ea12 35%,#bb47ef70 35.25%,#efc1ffb0 35.35%,#9228d525 36%,transparent 40%),linear-gradient(154deg,transparent 0 70%,#7930d928 70.2%,#ba44f788 70.4%,transparent 71.2%)';
const common=String.raw`
body[data-reference-refresh]{--rf-bg:#0d061e;--rf-border:#9b50c6;--rf-text:#f9f2ff;--rf-muted:#d6c4e7;background-color:var(--rf-bg)!important;background-image:radial-gradient(ellipse at 75% 0,#32105050,transparent 55%),${sweep}!important;background-position:center top!important;background-repeat:no-repeat!important;background-size:100% 420px!important;background-attachment:scroll!important;color:var(--rf-text)}
body[data-reference-refresh] main{color:var(--rf-text)}
body[data-reference-refresh] main :is(h1,.intro h1){font-weight:900;letter-spacing:-.04em;color:#fcf4ff}
body[data-reference-refresh] main :is(.eyebrow,.kicker){color:#e2a8ff;font-weight:750;letter-spacing:.09em}
body[data-reference-refresh] main :is(.muted,.note){color:var(--rf-muted)}
body[data-reference-refresh] main :is(a.back,nav>a[href='/games'],a.small[href='/games'],#lobbyLink){display:inline-flex;align-items:center;min-height:36px;border:1px solid #8653af;border-radius:10px;padding:7px 12px;color:#f4e4ff;background:#211036;text-decoration:none}
body[data-reference-refresh] main :is(button.primary,#msStart,#nrStart,#start,#create[type=button]){border-color:#d28aff;background:linear-gradient(180deg,#a842eb,#6816bc);color:#fff;font-weight:800}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard){border-color:#b86cf0;border-radius:16px;background:linear-gradient(145deg,#221036,#130a28);box-shadow:none;padding-block:16px}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) h2{color:#fff;font-size:clamp(18px,1.8vw,23px);line-height:1.2;font-weight:850;margin-bottom:12px}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) h2:before{content:'♜ ';color:#ffe28c}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) p{color:#e0d2f3}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) tbody tr:first-child{background:#ffcf5616;outline:1px solid #d5ab61;outline-offset:-1px}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) tbody tr:first-child td{color:#fff1b8;border-color:#a47c4690}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) tbody tr:nth-child(2){background:#b4a4e712}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) tbody tr:nth-child(3){background:#a95e3815}
body[data-reference-refresh] main :is(.game-rank-panel,.leaderboard) tbody tr.me{background:#a04ee642}
.reference-header-art{position:absolute;inset:0 0 0 auto;width:min(35%,350px);pointer-events:none;z-index:-1;background-repeat:no-repeat;background-size:cover;background-position:center 95%;opacity:.72;mask-image:linear-gradient(90deg,transparent 0%,#000 38%,#000 77%,transparent 100%);contain:paint}
body[data-reference-refresh] .reference-header{isolation:isolate;position:relative;min-width:0}
body[data-reference-refresh] .reference-header>.reference-header-art{max-height:160px}
@media(max-width:700px){body[data-reference-refresh]{background-size:100% 240px!important}body[data-reference-refresh] .reference-header-art{display:none}}
`;
const gameStyles:Record<string,string>={
 minesweeper:String.raw`
body[data-reference-refresh=minesweeper] .reference-header h1{font-style:italic}body[data-reference-refresh=minesweeper] .reference-header>.eyebrow,body[data-reference-refresh=minesweeper] .reference-header h1,body[data-reference-refresh=minesweeper] .reference-header>p:first-of-type{position:relative;z-index:1}
body[data-reference-refresh=minesweeper] .reference-header{margin-bottom:16px;padding-right:24%}
body[data-reference-refresh=minesweeper] .levels .level{border-color:#9356bc;background:#211034;box-shadow:none}body[data-reference-refresh=minesweeper] .levels .level.active{background:linear-gradient(150deg,#6e1fb4,#441078);border-color:#d69aff;box-shadow:none}
body[data-reference-refresh=minesweeper] .game-rank-play>.panel{border-color:#ac63e0;background:#160b2b;box-shadow:none}body[data-reference-refresh=minesweeper] .toolbar{border-color:#643d90}body[data-reference-refresh=minesweeper] .metrics strong{color:#ffe491}body[data-reference-refresh=minesweeper] .modes .on{background:#7022b1;border-color:#cf91ff}body[data-reference-refresh=minesweeper] .rules{border:1px solid #77479e;border-radius:12px;padding:14px;background:#1a102f}
/* Solid fills only, including 625-cell boards; no geometry, transitions or animated paint. */
body[data-reference-refresh=minesweeper] #msBoard .cell{background:#34204f;box-shadow:none;filter:none;border-color:#714c90}body[data-reference-refresh=minesweeper] #msBoard .cell.open{background:#140e24;border-color:#362748}body[data-reference-refresh=minesweeper] #msBoard .cell.mine{background:#63253e;border-color:#b9537c}body[data-reference-refresh=minesweeper] #msBoard .cell.hit{background:#a73761;border-color:#f18cb3}body[data-reference-refresh=minesweeper] #msBoard .cell.flag{color:#ffdc81}body[data-reference-refresh=minesweeper] #msBoard .cell:not(:disabled):hover:not(.open){background:#64388a;border-color:#b77ae3}
@media(max-width:700px){body[data-reference-refresh=minesweeper] .reference-header{padding-right:0}}
`,
 defuse:String.raw`
body[data-reference-refresh=defuse] .intro h1{font-style:italic}body[data-reference-refresh=defuse] .intro{padding-right:24%}
body[data-reference-refresh=defuse] .device{background:#1b112d;border-color:#ac64da;box-shadow:none}body[data-reference-refresh=defuse] .device.won{border-color:#69b88a}body[data-reference-refresh=defuse] .device.lost{border-color:#be4a60}body[data-reference-refresh=defuse] .device .module{background:#10091d;border-color:#8051ad}body[data-reference-refresh=defuse] .device .lcd{box-shadow:none}body[data-reference-refresh=defuse] .device.reveal .lcd{animation:none}
body[data-reference-refresh=defuse] .side{background:linear-gradient(145deg,#221137,#160b29);border-color:#a860d7;box-shadow:none}body[data-reference-refresh=defuse] .side .level{background:#1d102f;border-color:#7947a1}body[data-reference-refresh=defuse] .side .level.on{background:#512079;border-color:#c57af7;box-shadow:inset 3px 0 #c57af7}body[data-reference-refresh=defuse] .side .level-top b{color:#ffe18a}body[data-reference-refresh=defuse] .side .rules{border:1px solid #714296;border-radius:12px;padding:12px;background:#180e2b}
@media(max-width:700px){body[data-reference-refresh=defuse] .intro{padding-right:0}}
`,
 'night-run':String.raw`
body[data-reference-refresh=night-run] .intro{padding-right:24%}body[data-reference-refresh=night-run] .intro h1{font-style:italic}body[data-reference-refresh=night-run] .intro h1 span{color:#c25bff}
body[data-reference-refresh=night-run] .stage{border-color:#b16ae1;background:#100921;box-shadow:none}body[data-reference-refresh=night-run] .hud{background:#211035;border-bottom:1px solid #7644a0}body[data-reference-refresh=night-run] .side{border-color:#ae65df;background:linear-gradient(145deg,#24113a,#140b28);box-shadow:none}body[data-reference-refresh=night-run] .touch-controls button{border-color:#8c54b7;background:#27123e;box-shadow:none}
@media(max-width:700px){body[data-reference-refresh=night-run] .intro{padding-right:0}}
`,
 wordly:String.raw`
body[data-reference-refresh=wordly] .game{background:transparent;border:0;box-shadow:none}body[data-reference-refresh=wordly] .game h1{font-style:italic;color:#f5dcff;text-shadow:0 0 12px #9f38d955}body[data-reference-refresh=wordly] .game h1:before{content:'♛ ';color:#ffda6f}body[data-reference-refresh=wordly] .wordly-timer{display:flex;align-items:center;justify-content:center;gap:12px;width:max-content;max-width:100%;margin:16px auto 8px;padding:8px 18px;border:1px solid #a55fce;border-radius:999px;background:#28113f}body[data-reference-refresh=wordly] .wordly-timer strong{color:#ffe080}body[data-reference-refresh=wordly] .tile{border-color:#8a60a5;background-color:#241736}body[data-reference-refresh=wordly] .key{border-color:#8a60a5;background-color:#28163d}body[data-reference-refresh=wordly] .game form button{background:linear-gradient(180deg,#a73be5,#6d19b9);border-color:#ce8bff}
`,
 checkers:String.raw`
body[data-reference-refresh=checkers] main:has(#lobby:not([hidden])){max-width:1360px}body[data-reference-refresh=checkers] main>h1{font-style:italic}body[data-reference-refresh=checkers] main>h1:before{content:'♛ ';color:#ffdc83}body[data-reference-refresh=checkers] .pane{background:linear-gradient(145deg,#26123e,#160b29);border-color:#af62df;border-radius:16px;padding:20px;box-shadow:none}body[data-reference-refresh=checkers] #lobby{grid-template-columns:minmax(0,.8fr) minmax(0,1.25fr)}body[data-reference-refresh=checkers] #lobby form button{min-height:44px;width:100%;background:linear-gradient(180deg,#a13ee2,#6d19b4);border-color:#cb83fa;color:#fff;font-weight:800}body[data-reference-refresh=checkers] #lobby form :is(input,select){background:#1a0d2d;border-color:#9262b8}body[data-reference-refresh=checkers] #lobby>.pane:nth-child(2)::after{content:'';display:block;margin:12px -4px 0;height:clamp(120px,18vw,220px);border-radius:11px;background:linear-gradient(0deg,#170b2a25,#170b2a25),url(${covers.checkers}) center 98%/cover no-repeat;mask-image:linear-gradient(180deg,transparent,#000 22%);pointer-events:none}body[data-reference-refresh=checkers] #room .pane{padding:14px}body[data-reference-refresh=checkers] main>section.pane p{padding:6px 0;border-bottom:1px solid #7d539542}body[data-reference-refresh=checkers] main>section.pane p:last-child{border-bottom:0}@media(max-width:760px){body[data-reference-refresh=checkers] #lobby{grid-template-columns:1fr}}
`,
 'tic-tac-toe':String.raw`
body[data-reference-refresh=tic-tac-toe] .reference-header h1{font-style:italic}body[data-reference-refresh=tic-tac-toe] .reference-header{padding-right:22%}body[data-reference-refresh=tic-tac-toe] .panel{border-color:#ae64df;background:linear-gradient(145deg,#25113c,#170b29);box-shadow:none}body[data-reference-refresh=tic-tac-toe] .types button.on{background:#7020b1;border-color:#d197ff}body[data-reference-refresh=tic-tac-toe] .board .cell{border-color:#9159ba;background-color:#231136}body[data-reference-refresh=tic-tac-toe] .board .cell.o{color:#ffdb78}body[data-reference-refresh=tic-tac-toe] .board .cell.x{color:#d795ff}body[data-reference-refresh=tic-tac-toe] .history li{border-color:#6e4790}body[data-reference-refresh=tic-tac-toe] .help{border:1px solid #8652b0;border-radius:12px;background:#1d102f;padding:12px}
@media(max-width:700px){body[data-reference-refresh=tic-tac-toe] .reference-header{padding-right:0}}
`,
 messages:String.raw`
body[data-reference-refresh=messages].messenger-page main{max-width:1460px}body[data-reference-refresh=messages] main>h1{font-style:italic;font-size:clamp(30px,4vw,48px)}body[data-reference-refresh=messages] main>h1:before{content:'☏ ';color:#d5a5ff}body[data-reference-refresh=messages] .chat-tabs button{border-color:#9561c2;border-radius:11px;background:#241135;color:#f1ddff;font-weight:750;padding:10px 18px}body[data-reference-refresh=messages] .chat-tabs button[aria-pressed=true]{background:linear-gradient(180deg,#a13fe7,#6419ac);border-color:#db9bff;box-shadow:0 0 10px #a743d257}body[data-reference-refresh=messages] .community{gap:16px}body[data-reference-refresh=messages] .community aside,body[data-reference-refresh=messages] .conversation{border-color:#a960d8;border-radius:17px;background:#160b2b;box-shadow:none}body[data-reference-refresh=messages] .thread-head{background:#24123c;border-color:#7950a1}body[data-reference-refresh=messages] #inbox .social-person[aria-current]{background:#4b2074;border-color:#c178f1}body[data-reference-refresh=messages] .chat-avatar{border:1px solid #a46fd5;background:#402360}body[data-reference-refresh=messages] .bubble{border-color:#77509c;background:#301b47}body[data-reference-refresh=messages] .bubble.mine{background:#54218a;border-color:#ab65dc}body[data-reference-refresh=messages] #compose textarea{background:#231139;border-color:#9261c0}body[data-reference-refresh=messages] #compose button{background:linear-gradient(180deg,#a23ee6,#6516b0);border-color:#cb82f7;font-weight:800}body[data-reference-refresh=messages] #compose button:hover{background:#8738cf}body[data-reference-refresh=messages] details{border-color:#593477}
`,
 premium:String.raw`
body[data-reference-refresh=premium] .membership-main .membership-hero{background-color:#130824!important;}body[data-reference-refresh=premium] .membership-main .membership-hero:before{background:linear-gradient(90deg,#130824e8,#13082488 35%,transparent 62%),${sweep};opacity:.6}body[data-reference-refresh=premium] .membership-main .membership-plan{min-height:0}body[data-reference-refresh=premium] .membership-main .membership-plan.plus{border-color:#f0c568!important;box-shadow:inset 0 0 22px #efb83c2e,0 0 13px #dca64233!important}body[data-reference-refresh=premium] .membership-main .membership-plan.lite{border-color:#c175ff!important;box-shadow:inset 0 0 20px #b63df13b,0 0 13px #a22ce344!important}body[data-reference-refresh=premium] .membership-main .membership-current{border-color:#a464d2}
`,
 s2:String.raw`
body[data-reference-refresh=s2] main{background:#110821!important;background-image:${sweep}!important;background-size:100% 330px!important;background-repeat:no-repeat!important}body[data-reference-refresh=s2] .hero-art .reward.premium{border-color:#dca2ff!important}body[data-reference-refresh=s2] .panel{border-color:#c880f2!important;box-shadow:inset 0 0 12px #a53aff33,0 0 10px #a53aff44!important}body[data-reference-refresh=s2] .level .reward.premium{border-color:#b79153!important}body[data-reference-refresh=s2] .final{border-color:#e8c26a!important}body[data-reference-refresh=s2] .price{min-width:0}body[data-reference-refresh=s2] .scroller{overscroll-behavior-inline:contain;scrollbar-color:#c16aff #2c1644}
`
};

export function referenceRefreshHtml(html:string,path:string){
 const kind=pages[path.replace(/\/$/,'')];if(!kind||!/<html\b/i.test(html)||!/<\/head>/i.test(html)||html.includes('id="referencePageRefresh"'))return html;
 // Only markup for static heading areas; all game DOM and scripts remain byte-identical.
 if(['minesweeper','defuse','night-run','tic-tac-toe'].includes(kind)){
  const art=`<span class="reference-header-art" aria-hidden="true" style="background-image:url('${covers[kind]}')"></span>`;
  if(kind==='defuse'||kind==='night-run')html=html.replace('<header class="intro">','<header class="intro reference-header">'+art);
  else if(kind==='minesweeper')html=html.replace(/(<div class="eyebrow">[\s\S]*?<p>[^<]*<\/p>)/,`<div class="reference-header">${art}$1</div>`);
  else html=html.replace(/(<h1>Крестики-нолики<\/h1>\s*<p class="subtitle">[\s\S]*?<\/p>)/,`<div class="reference-header">${art}$1</div>`);
 }
 return html.replace(/<body\b([^>]*)>/i,`<body$1 data-reference-refresh="${kind}">`).replace('</head>',`<style id="referencePageRefresh">${common}${gameStyles[kind]||''}</style></head>`);
}
