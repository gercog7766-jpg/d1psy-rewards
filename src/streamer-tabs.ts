export const streamerTabs=[
 ['overview','/streamer','Обзор'],
 ['wanted','/streamer/oversight/most-wanted','MOST WANTED'],
 ['challenges','/streamer/oversight/challenges','Челленджи'],
 ['boss','/streamer/live','LIVE BOSS'],
 ['center','/streamer/live?tab=center','LIVE CENTER'],
 ['connect','/streamer/connect','DROPSO Connect'],
 ['integrations','/streamer/live?tab=integrations','Интеграции'],
 ['bot','/streamer/dropso-bot','DROPSO BOT'],
 ['twitch-rewards','/streamer/twitch-rewards','Баллы Twitch'],
 ['faceit','/streamer/faceit','FACEIT · OBS']
] as const;
export type StreamerTab=typeof streamerTabs[number][0];
export const streamerTabsCss=String.raw`
.sn-page .streamer-tabs,.streamer-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 20px;align-items:center;justify-content:flex-start;padding:0;border:0}
.sn-page .streamer-tabs a,.streamer-tabs a{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:9px 14px;border:1px solid #8951b7;border-radius:10px;background:linear-gradient(160deg,#2c154b,#1a0e30);box-shadow:inset 0 0 10px #9852d524;color:#f5eaff;text-decoration:none;font-weight:650;font-size:13px;box-sizing:border-box}
.sn-page .streamer-tabs a[aria-current=page],.streamer-tabs a[aria-current=page]{background:linear-gradient(#b34ef1,#7119c7);border-color:#efbaff;box-shadow:inset 0 0 10px #e7a9ff80,0 0 12px #c34aff88;color:#fff}
.streamer-tabs a:focus-visible{outline:2px solid #e8b5ff;outline-offset:3px}
@media(max-width:600px){.sn-page .streamer-tabs,.streamer-tabs{gap:6px;margin:12px 0 16px}.sn-page .streamer-tabs a,.streamer-tabs a{padding:7px 10px;min-height:40px;font-size:12px}}
`;
export function streamerTabsHtml(active:StreamerTab){return '<nav class="streamer-tabs" aria-label="Разделы стримерской">'+streamerTabs.map(([key,url,label])=>'<a href="'+url+'"'+(key===active?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>'}
export function liveTab(value:unknown):'boss'|'center'|'integrations'{return value==='center'||value==='integrations'?value:'boss'}

