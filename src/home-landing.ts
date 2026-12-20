import {readFileSync} from 'node:fs';
import {registerDecorativeArtwork} from './decorative-artwork.js';
import {designerStatsCss} from './home-designer-art.js';
import {homePublicStatsHtml,homePublicStatsCss,homePublicStatsScript} from './home-public-stats.js';
import {brandLogoUrl} from './site-branding.js';

const mascot=registerDecorativeArtwork(readFileSync(new URL('../assets/home/mascot.webp',import.meta.url)),'webp');
const svg=(path:string)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const twitch=svg('<path d="M4 3h17v12l-5 5h-4l-3 3v-3H4V3zM8 3v15h4l3-3h3l3-3V3M13 7v5m4-5v5"/>');
const steps=[
 ['Войди через Twitch','Отдельный пароль не нужен.'],
 ['Добавь Steam Trade URL','Укажи ссылку на обмен в профиле, чтобы получить скин.'],
 ['Напиши в чат стрима','Оставь сообщение в текущем раунде розыгрыша.']
];
const winter='<a class="guest-winter" href="/winterfest"><span><strong>WINTERFEST 2026</strong>Новогодний розыгрыш · 30 призов</span><b>Подробнее →</b></a>';

export function homeLandingMarkup(now=Date.now()){
 const showWinter=now>=Date.parse('2026-12-06T21:00:00Z')&&now<Date.parse('2026-12-31T21:00:00Z');
 return `<div class="page dropso-landing">
 <header class="guest-top">
  <a class="guest-logo" href="/"><img src="${brandLogoUrl}" alt="" width="44" height="44">Dropso</a>
  <a href="#how">Как участвовать</a><a href="/rules">Правила</a>
  <a class="guest-enter" href="#login">${twitch} Войти</a>
 </header>
 <main class="guest-main">
  <section class="guest-hero">
   <div class="guest-badge">Розыгрыши на Twitch</div>
   <h1>Смотри стримы.<br><em>Выигрывай скины CS2</em></h1>
   <p>Участвуй в розыгрышах на стримах партнёров Dropso.</p>
   <button class="login" id="login" type="button">${twitch} Продолжить через Twitch ${svg('<path d="M4 12h15m-6-6 6 6-6 6"/>')}</button>
   <small>Впервые здесь? Создадим профиль при входе.</small>
  </section>
  <h2 class="guest-live">Лайв-статистика</h2>
  ${homePublicStatsHtml}
  <h2 id="how">Как участвовать</h2>
  <ol class="guest-steps">${steps.map(([title,text],i)=>`<li class="step"><span>${i+1}</span><div><b>${title}</b><p>${text}</p></div></li>`).join('')}</ol>
  ${showWinter?winter:''}
 </main>
 </div>${homePublicStatsScript}`;
}

export const homeLandingCss=homePublicStatsCss+designerStatsCss.replaceAll('body[data-ds-home-profile=home]','.dropso-landing')+String.raw`
body[data-dropso-page=landing]{background:#0d0c20;color:#faf8ff}
body[data-dropso-page=landing] .dropso-landing{width:min(1450px,92%);margin:0 auto;min-height:0;padding:0 0 18px;font-family:Inter,system-ui,sans-serif}
.dropso-landing a{color:inherit;text-decoration:none}
.dropso-landing .guest-top,.guest-logo,.guest-enter,.guest-badge,.guest-live,.guest-winter{display:flex;align-items:center}
.dropso-landing .guest-top{gap:clamp(16px,2.4vw,40px);padding:6px 6px 9px;border-bottom:1px solid #9750b9;font-size:clamp(14px,1.08vw,18px);font-weight:620}
.guest-logo{margin-right:auto;gap:8px;font-size:clamp(22px,1.9vw,30px);font-style:italic;font-weight:950}
.guest-enter,.guest-badge{border:1px solid #d598ff;box-shadow:0 0 12px #b540f45e,inset 0 0 12px #b540f42e;border-radius:12px;padding:7px 20px;gap:10px;background:#1a102f}
.guest-enter svg{width:24px;height:24px}
.dropso-landing .guest-main{display:block;width:100%;margin:0;padding:0}
.guest-hero{position:relative;isolation:isolate;overflow:hidden;border:1px solid #9a62c7;border-radius:20px;margin-top:18px;padding:clamp(18px,1.55vw,25px) 4%;background:#13092b}
.guest-hero:before{content:'';position:absolute;inset:0;z-index:-1;background:url(${mascot}) 44% 51% / auto 135% no-repeat}
.guest-badge{width:fit-content;font-weight:750;border-radius:30px;font-size:clamp(13px,1.05vw,17px);padding:5px 16px}
.guest-badge:before,.guest-live:before{content:'';width:.58em;height:.58em;background:#00f7aa;border-radius:100%;box-shadow:0 0 12px #00ffa7}
.dropso-landing .guest-hero h1{margin:.16em 0;letter-spacing:-.046em;font-weight:950;font-size:min(3.82vw,60px);line-height:1.04;color:white;text-shadow:0 2px 6px #0f0527}
.guest-live:not(:has(+.ds-home-stats[data-state=live])):before{background:#aaa0c5;box-shadow:none}
.guest-hero h1 em{font-style:normal;color:#e099ff}
.dropso-landing .guest-hero p,.guest-hero small{display:block;margin:0;color:#e2d9f6;line-height:1.35;font-size:clamp(14px,1.25vw,20px)}
.dropso-landing .guest-hero .login,.guest-winter b{display:inline-flex;align-items:center;justify-content:center;gap:.65em;padding:.6em 1.25em;color:white;border:1px solid #c17bff;background:linear-gradient(115deg,#ab4aff,#7d20e9);box-shadow:0 0 20px #9a2cfd50,inset 0 0 12px #e0adff55;border-radius:14px;font:800 clamp(16px,1.42vw,23px)/1.3 system-ui;cursor:pointer;text-decoration:none}
.dropso-landing .guest-hero .login{margin:.85em 0 .4em}
.guest-hero .login svg{width:1.4em;height:1.4em;flex:none}
.guest-hero small{font-size:clamp(13px,1.04vw,17px)}
.dropso-landing :is(a,button):focus-visible{outline:3px solid #ffd583;outline-offset:3px}
.dropso-landing :is(a,button):hover{filter:brightness(1.16)}
.dropso-landing h2{margin:14px 4px 7px;font-size:clamp(21px,1.8vw,30px);font-weight:850;line-height:1.18;gap:12px;color:#faf8ff}
.dropso-landing .guest-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-radius:16px;border:1px solid #635880;background:linear-gradient(120deg,#211f40,#171734);margin:0;padding:18px 0;list-style:none}
.dropso-landing .guest-steps .step{display:flex;align-items:center;gap:1em;padding:0 6%;border:0;border-radius:0;background:none;margin:0;text-align:left}
.guest-steps .step+.step{border-left:1px solid #686389}
.guest-steps .step>span{display:grid;place-items:center;flex:none;width:2em;height:2em;border-radius:50%;background:linear-gradient(120deg,#d9a8ff,#aa65ff);color:#160827;font-size:clamp(18px,1.5vw,25px);font-weight:850}
.guest-steps b{font-size:clamp(16px,1.3vw,21px)}
.dropso-landing .guest-steps p{margin:4px 0 0;line-height:1.35;font-size:clamp(13px,.97vw,16px);color:#ddd9f1}
.guest-winter{justify-content:space-between;margin-top:16px;border-radius:18px;padding:1.4% 7%;border:1px solid #7168d5;background:linear-gradient(90deg,#0d1449e8,transparent 65%),url(/winterfest/art.webp) center 46%/cover;font-size:clamp(15px,1.4vw,23px);text-shadow:0 2px 5px #09052a}
.guest-winter strong{display:block;font-weight:950;font-size:clamp(26px,3.3vw,52px);font-style:italic;line-height:1.1}
.guest-winter b{font-size:clamp(15px,1.2vw,20px)}
@media(min-width:761px) and (max-width:1130px){
 .guest-hero:before{background-position:41% 51%}
 .guest-hero p{max-width:49%}
 .dropso-landing .guest-steps .step{padding:0 4%;gap:8px}
}
@media(max-width:760px){
 body[data-dropso-page=landing] .dropso-landing{width:94%}
 .dropso-landing .guest-top{padding:8px 0;gap:12px;font-size:13px;flex-wrap:wrap}
 .guest-logo{gap:3px;font-size:19px}.guest-logo img{width:30px;height:30px}
 .guest-enter{padding:6px 10px;gap:5px}
 .guest-hero{padding:calc(47vw + 8px) 5% 18px;margin-top:12px}
 .guest-hero:before{bottom:auto;height:49vw;background:linear-gradient(transparent 74%,#13092b),url(${mascot}) right 51%/204% auto no-repeat}
 .guest-badge{position:absolute;top:10px;left:10px;font-size:11px;padding:5px 9px}
 .dropso-landing .guest-hero h1{font-size:min(7vw,46px);margin:0 0 12px}
 .dropso-landing .guest-hero .login{width:100%;padding:13px 4px;font-size:clamp(14px,4vw,19px);gap:.4em}
 .guest-hero small{text-align:center;font-size:12px}
 .dropso-landing .guest-steps{grid-template-columns:1fr;padding:0 14px}
 .dropso-landing .guest-steps .step{padding:14px 0}
 .guest-steps .step+.step{border:0;border-top:1px solid #686389}
 .guest-winter{align-items:flex-start;flex-direction:column;gap:14px;padding:20px;background-image:linear-gradient(90deg,#090e3be8,#100b3980 72%,transparent),url(/winterfest/art.webp);background-position:60% center}
 .guest-winter b{padding:8px 14px}
 .guest-winter span{max-width:85%;text-shadow:0 1px 5px #09052a,0 1px 4px #09052a}
 .guest-winter strong{font-size:clamp(21px,6.6vw,32px)}
}
@media(max-width:490px){.guest-top a[href="/rules"]{display:none}}
@media(max-width:360px){.guest-enter svg{display:none}.guest-top a[href="#how"]{font-size:11px}}
`;
