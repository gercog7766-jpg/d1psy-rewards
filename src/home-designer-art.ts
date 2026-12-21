import {readFileSync} from 'node:fs';
import {registerDecorativeArtwork} from './decorative-artwork.js';

// Original PNG files supplied by the designer. Do not crop, regenerate or draw over their headings.
const names=["season2","boss","winterfest","vault","streamers","stats-streamers","wanted","advent","doors","games","level","clans","red","black","savings","users","challenges","stats-drops","stats-connect","stats-winners"];
const urls=new Map(names.map(name=>[name,registerDecorativeArtwork(readFileSync(new URL('../assets/home/designer/'+name+'.png',import.meta.url)),'png')]));
export function designerHomeArt(name:string){if(name==='irl')return '/irl/route.svg';const url=urls.get(name);if(!url)throw Error('Unknown designer asset: '+name);return url}
export const designerDescriptions:Record<string,string>={
 irl:'vinishk1na · 5 ₽ за метр',season2:'Выполняй задания и открывай награды',winterfest:'Собирай билеты на розыгрыш',vault:'Открой сейф вместе с другими игроками',streamers:'Смотри стримы партнёров',boss:'Сразись с боссом на стриме',advent:'Забирай подарок каждый день',doors:'Оставишь выбор или сменишь?',games:'Выбери мини-игру',wanted:'Контракты на стримах',clans:'Найди свой клан',red:'Участвуй в недельной гонке',black:'Аукцион за тайный приз',level:'Повышай уровень и открывай привилегии',savings:'Копи монеты на свою цель',users:'Смотри рейтинг игроков',challenges:'Брось вызов стримеру'
};
export const designerHomeCss=String.raw`
/* The level frame belongs on individual cards, not the entire home layout. */
body[data-account-design="neon"][data-ds-home-profile="home"][data-level-frame] main:has(> .ds-new-home .ds-home-grid){box-shadow:none!important;background:transparent!important}
@media(min-width:971px){body[data-ds-home-profile=home] .ds-new-home{padding-inline:12px;box-sizing:border-box}}
@media(min-width:1180px) and (max-width:1299px){
 body[data-ds-home-profile=home]>.ds-new-header>.ds-brand{font-size:18px;gap:4px}
 body[data-ds-home-profile=home]>.ds-new-header>.ds-header-right{gap:4px}
 body[data-ds-home-profile=home]>.ds-new-header>.ds-header-right>.ds-header-balance{min-width:76px}
}
@media(min-width:1180px){
 body[data-ds-home-profile=home]>.ds-new-header{padding:9px 12px;gap:7px;min-height:60px}
 body[data-ds-home-profile=home]>.ds-new-header>nav{order:0;flex:1 1 0;gap:4px;flex-wrap:wrap;justify-content:center}
 body[data-ds-home-profile=home]>.ds-new-header :is(nav>a,.ds-more>summary,.ds-header-right>a:not(.ds-header-avatar)){padding:6px clamp(5px,.43vw,9px);min-height:34px;font-size:clamp(11px,.92vw,15px)}
}
body[data-ds-home-profile=home] .ds-home-grid:has(>[data-designer]){grid-auto-rows:auto;gap:8px;margin:12px 0 20px}
body[data-ds-home-profile=home] .ds-home-tile[data-designer]{display:block;position:relative;isolation:isolate;aspect-ratio:406/211;height:auto;min-width:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;overflow:visible}
body[data-ds-home-profile=home] .ds-home-tile[data-designer]::before,body[data-ds-home-profile=home] .ds-home-tile[data-designer]::after{display:none!important}
.ds-home-tile[data-designer] .ds-designer-art{display:block;width:100%;height:auto;aspect-ratio:406/211;object-fit:contain;pointer-events:none}
body[data-ds-home-profile=home] .ds-home-tile[data-designer] .ds-tile-copy{position:absolute;top:29%;left:6.4%;width:43%;padding:0;display:block}
.ds-home-tile[data-designer] .ds-tile-copy strong{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;margin:-1px;padding:0}
body[data-ds-home-profile=home] .ds-home-tile[data-designer] .ds-tile-copy span{display:block;padding:0;font-size:clamp(11px,.93vw,16px);font-weight:550;line-height:1.28;color:#f6eeff;text-shadow:0 1px 5px #080510,0 1px 3px #080510;overflow-wrap:normal}
body[data-ds-home-profile=home] .ds-home-tile[data-designer]>i{display:none}
body[data-ds-home-profile=home] .ds-home-tile[data-designer]:focus-visible{outline:2px solid #f0caff;outline-offset:3px;border-radius:14px}
@media(hover:hover){.ds-home-tile[data-designer]:hover .ds-designer-art{filter:brightness(1.09)}}
@media(min-width:701px) and (max-width:1024px){body[data-ds-home-profile=home] .ds-home-tile[data-designer] .ds-tile-copy span{font-size:11px}}
@media(max-width:700px){body[data-ds-home-profile=home] .ds-home-grid:has(>[data-designer]){gap:9px 7px}body[data-ds-home-profile=home] .ds-home-tile[data-designer]{aspect-ratio:auto;display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch}body[data-ds-home-profile=home] .ds-home-tile[data-designer] .ds-tile-copy{position:relative;top:auto;left:auto;width:auto;padding:2px 6px 6px}body[data-ds-home-profile=home] .ds-home-tile[data-designer] .ds-tile-copy span{font-size:11px;line-height:1.3;color:#d9c9eb}}
.ds-home-grid:has(>[data-designer])>h2{grid-column:1/-1;color:#faf8ff;font-size:clamp(22px,2.4vw,36px);line-height:1.15;font-weight:850;margin:6px 4px 0;letter-spacing:-.025em}
.ds-home-grid .ds-tile-action{display:inline-block;margin-top:1em;padding:.6em 1.15em;border-radius:10px;border:1px solid #ffffff50;background:linear-gradient(115deg,#9847f8,#6924cb);color:white;box-shadow:0 3px 14px #22074180;font-size:clamp(13px,1.35vw,22px);line-height:1.2}
.ds-home-grid [data-art=winterfest] .ds-tile-action{background:linear-gradient(#544483,#29275c);font-size:clamp(12px,1.13vw,18px)}
@media(min-width:701px){
 body[data-ds-home-profile=home] .ds-home-grid:has(>[data-designer]){grid-template-columns:repeat(12,minmax(0,1fr));gap:clamp(8px,.86vw,14px)}
 .ds-home-grid>[data-designer]{grid-column:span 3}
 .ds-home-grid>[data-designer]:is([data-art=doors],[data-art=games],[data-art=black]){grid-column:span 4}
 .ds-home-grid>[data-art=season2]{grid-column:span 7}
 .ds-home-grid>[data-art=winterfest]{grid-column:span 5}
 body[data-ds-home-profile=home] .ds-home-grid>[data-designer]:is([data-art=level],[data-art=savings]){grid-column:span 6;display:flex;flex-direction:row;align-items:center;aspect-ratio:auto;background:linear-gradient(120deg,#151328,#29154a,#161226);border-radius:16px;box-shadow:inset 0 0 0 1px #704f99;margin-top:6px}
 .ds-home-grid :is([data-art=level],[data-art=savings]) .ds-designer-art{width:40%}
 body[data-ds-home-profile=home] .ds-home-grid :is([data-art=level],[data-art=savings]) .ds-tile-copy{position:static;width:60%;padding:0 4%;display:flex;align-items:center;gap:8px;justify-content:space-between}
 body[data-ds-home-profile=home] .ds-home-grid :is([data-art=level],[data-art=savings]) .ds-tile-copy span{font-size:clamp(13px,1.25vw,21px)}
 .ds-home-grid :is([data-art=level],[data-art=savings]) .ds-tile-action{margin:0;padding:0;border:0;background:none;box-shadow:none;font-size:22px}
}
@media(min-width:701px) and (max-width:970px){
 .ds-home-grid>[data-designer],body[data-ds-home-profile=home] .ds-home-grid>[data-art=season2]{grid-column:span 6}
 .ds-home-grid .ds-tile-action{margin-top:.45em;padding:.4em .7em}
}
@media(max-width:700px){
 body[data-ds-home-profile=home] .ds-home-grid:has(>[data-designer]){grid-template-columns:repeat(2,minmax(0,1fr))}
 body[data-ds-home-profile=home] .ds-home-grid>[data-designer][data-art=black]{grid-column:1/-1}
 body[data-ds-home-profile=home] .ds-home-grid>[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]){grid-column:1/-1}
 .ds-home-grid .ds-tile-action{padding:.5em .8em;margin-top:.7em}
 .ds-home-grid :is([data-art=level],[data-art=savings]) .ds-tile-action{display:none}
}
/* Each original 406×211 illustration is a right-aligned layer. The title is live text. */
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]){
 --tone:#8222dc;position:relative;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;
 aspect-ratio:auto;min-height:213px;border-radius:18px;border:1px solid #9950cd;
 background:radial-gradient(ellipse at 84% 48%,color-mix(in srgb,var(--tone) 28%,transparent),transparent 44%),radial-gradient(ellipse at 32% 125%,color-mix(in srgb,var(--tone) 55%,transparent),transparent 60%),linear-gradient(112deg,#191030,#0d0722 56%,#1e0a37);
 box-shadow:inset 0 0 26px #ad42ff22,0 0 14px #8426d52b;overflow:hidden;
}
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer][data-art=winterfest]{--tone:#245bb9;border-color:#536fcc}
.ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-designer-art{
 position:absolute;inset:auto 0 0 auto;z-index:-1;width:min(100%,406px);max-width:406px;height:auto;object-fit:contain;
 mask-image:linear-gradient(to right,transparent 2%,black 42%,black 94%,transparent 99%),linear-gradient(to bottom,transparent 3%,black 13%,black 93%,transparent 99%),linear-gradient(to bottom,transparent 26%,black 42%),linear-gradient(to right,transparent 65%,black 72%);
 mask-composite:intersect,intersect,add;
}
.ds-home-grid>.ds-home-tile[data-designer][data-art=winterfest] .ds-designer-art{
 mask-image:linear-gradient(to right,transparent 2%,black 42%,black 94%,transparent 99%),linear-gradient(to bottom,transparent 3%,black 13%,black 93%,transparent 99%),linear-gradient(to bottom,transparent 26%,black 34%),linear-gradient(to right,transparent 60%,black 69%);
}
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-copy{
 position:relative;inset:auto;padding:16px 5%;width:100%;text-align:left;text-shadow:0 2px 6px #100821;
}
.ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-copy strong{
 position:static;display:block;width:auto;height:auto;clip-path:none;overflow:visible;margin:0 0 8px;
 font:950 italic clamp(26px,3.55vw,56px)/1.07 system-ui;letter-spacing:-.045em;color:white
}
.ds-home-grid>.ds-home-tile[data-designer][data-art=winterfest] .ds-tile-copy strong{font-size:clamp(23px,2.7vw,42px)}
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-copy span{width:53%;font-size:clamp(13px,1.14vw,18px);line-height:1.35;color:#eee6ff}
.ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-action{margin-top:14px;font-size:clamp(14px,1.1vw,17px)}
@media(max-width:1100px){
 body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]){min-height:min(51vw,213px)}
 .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-copy strong{font-size:clamp(20px,5.6vw,27px)}
}
@media(max-width:400px){
 .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-action{font-size:13px;margin-top:8px;padding:8px 12px}
}
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer][data-art=irl]{--tone:#b84b29;border-color:#e3a342}
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer][data-art=irl] .ds-designer-art{width:100%;height:100%;object-fit:cover;object-position:88% center;mask-image:linear-gradient(95deg,transparent 8%,#0003 44%,black 78%);mask-composite:add}
body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer][data-art=irl] .ds-tile-action{background:#ffda4b;color:#2d1635;text-shadow:none}
@media(min-width:701px){
 body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]){grid-column:span 4;min-height:clamp(170px,16vw,225px)}
 body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-copy strong{font-size:clamp(18px,2.1vw,36px)}
 body[data-ds-home-profile=home] .ds-home-grid>.ds-home-tile[data-designer]:is([data-art=season2],[data-art=winterfest],[data-art=irl]) .ds-tile-copy span{width:65%;font-size:clamp(12px,1vw,16px)}
}
`;
export const designerStatsCss=String.raw`
body[data-ds-home-profile=home] .ds-stats-grid{gap:8px}
body[data-ds-home-profile=home] .ds-stat-card{display:block;position:relative;padding:0;min-height:0;aspect-ratio:406/150;height:auto;border:0;background:transparent;box-shadow:none;border-radius:0;overflow:visible}
.ds-stat-card>.ds-stat-art{display:block;width:100%;height:auto;aspect-ratio:406/150;object-fit:contain;pointer-events:none}
body[data-ds-home-profile=home] .ds-stat-card>div{position:absolute;left:31%;right:5%;top:50%;transform:translateY(-50%);min-width:0}
body[data-ds-home-profile=home] .ds-stat-card strong{font-size:clamp(23px,2.4vw,42px);line-height:1.03;color:#f5e6ff;text-shadow:0 0 9px #ce90ff60}
body[data-ds-home-profile=home] .ds-stat-card span{font-size:clamp(11px,.94vw,14px);line-height:1.2;margin-top:3px;color:#f2e3ff}
@media(max-width:700px){body[data-ds-home-profile=home] .ds-stat-card strong{font-size:clamp(16px,4.7vw,28px)}body[data-ds-home-profile=home] .ds-stat-card span{font-size:clamp(8px,2.5vw,11px);margin-top:2px}body[data-ds-home-profile=home] .ds-stats-grid{gap:7px}}
`;
