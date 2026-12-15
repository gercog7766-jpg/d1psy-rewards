import {readFileSync} from 'node:fs';
import {registerDecorativeArtwork} from './decorative-artwork.js';

// Original PNG files supplied by the designer. Do not crop, regenerate or draw over their headings.
const names=["season2","boss","winterfest","vault","streamers","stats-streamers","wanted","advent","doors","games","level","clans","red","black","savings","users","challenges","stats-drops","stats-connect","stats-winners"];
const urls=new Map(names.map(name=>[name,registerDecorativeArtwork(readFileSync(new URL('../assets/home/designer/'+name+'.png',import.meta.url)),'png')]));
export function designerHomeArt(name:string){const url=urls.get(name);if(!url)throw Error('Unknown designer asset: '+name);return url}
export const designerDescriptions:Record<string,string>={
 season2:'Задания сезона и награды',winterfest:'30 призов · Собирай билеты',vault:'Эксклюзивные награды',streamers:'Трансляции и дропы партнёров',boss:'Сражайся с боссом в прямом эфире',advent:'31 день подарков до Нового года',doors:'Выбери дверь и открой награду',games:'Мини-игры и награды',wanted:'Контракты стримеров и награды',clans:'Объединяйся и побеждай',red:'Участвуй в недельной гонке',black:'Аукцион за скрытый приз',level:'Уровни и привилегии',savings:'Копи монеты на свою цель',users:'Рейтинги и достижения',challenges:'Челленджи стримеров и награды'
};
export const designerHomeCss=String.raw`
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
