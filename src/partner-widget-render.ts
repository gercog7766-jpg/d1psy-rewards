// Shared CSS is active only with a validated, saved partner theme; stock owner CSS is untouched.
export const partnerWidgetThemeCss=String.raw`
html.partner-theme .box{background:var(--pw-bg);border-color:var(--pw-accent);transform:rotate(var(--pw-angle)) scale(var(--pw-scale,1));box-shadow:0 8px 24px #0007,0 0 16px var(--pw-glow)}
html.partner-theme .box:before{background:radial-gradient(circle at 15% 0,var(--pw-glow),transparent 45%),radial-gradient(circle at 90% 100%,var(--pw-glow2),transparent 42%)}
html.partner-theme .brand span,html.partner-theme .tag,html.partner-theme .connectBox .brand .brandText span{background:linear-gradient(90deg,var(--pw-accent),var(--pw-accent2));-webkit-background-clip:text;background-clip:text;color:transparent}
html.partner-theme .brand,html.partner-theme .main,html.partner-theme .roundTitle,html.partner-theme .activityName,html.partner-theme .connectBox .prize,html.partner-theme .connectBox .winner strong,html.partner-theme .connectBox .brand .brandText{color:var(--pw-text)}
html.partner-theme .sub,html.partner-theme .activityPrize,html.partner-theme .connectBox .winner,html.partner-theme .connectBox .event,html.partner-theme .connectBox .event strong{color:var(--pw-text)}
html.partner-theme #connectIcon rect{fill:var(--pw-accent);stroke:var(--pw-accent2)}
html.partner-theme #connectIcon path{stroke:var(--pw-text)}
html.partner-theme .fill,html.partner-theme .connectBox .brandMark{background:linear-gradient(90deg,var(--pw-accent),var(--pw-accent2));box-shadow:0 0 8px var(--pw-glow2)}
`;
export function partnerWidgetThemeScript(kind:'drops'|'connect'){return `(()=>{'use strict';const kind=${JSON.stringify(kind)};`+String.raw`
const params=new URLSearchParams(location.search),editor=params.get('preview')==='1'&&params.get('editor')==='1'&&window.parent!==window;
let channel='',busy=false,revision=0,activeTheme=null,observer=null;
function fit(){if(!activeTheme)return;const box=document.querySelector('.box');if(!box||!box.offsetWidth||!box.offsetHeight)return;const a=Math.abs(activeTheme.angle)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),w=box.offsetWidth,h=box.offsetHeight;const scale=Math.min(1,Math.max(1,innerWidth-16)/(w*c+h*s),Math.max(1,innerHeight-16)/(w*s+h*c));document.documentElement.style.setProperty('--pw-scale',String(scale))}
function valid(t){return t&&typeof t==='object'&&Object.keys(t).length===6&&['accent','accent2','background','text'].every(k=>typeof t[k]==='string'&&/^#[a-f0-9]{6}$/i.test(t[k]))&&Number.isFinite(t.angle)&&t.angle>=-15&&t.angle<=15&&Number.isInteger(t.opacity)&&t.opacity>=0&&t.opacity<=100}
function apply(t){const root=document.documentElement;if(!valid(t)){activeTheme=null;root.classList.remove('partner-theme');root.style.removeProperty('--pw-scale');return}activeTheme=t;
 const alpha=Math.round(t.opacity*255/100).toString(16).padStart(2,'0'),vars={'--pw-accent':t.accent,'--pw-accent2':t.accent2,'--pw-bg':t.background+alpha,'--pw-text':t.text,'--pw-angle':t.angle+'deg','--pw-glow':t.accent+'24','--pw-glow2':t.accent2+'24'};
 for(const [k,v] of Object.entries(vars))root.style.setProperty(k,v);root.classList.add('partner-theme');fit();if(!observer&&typeof ResizeObserver==='function'){const box=document.querySelector('.box');if(box){observer=new ResizeObserver(fit);observer.observe(box)}}
}
async function refresh(){if(editor||!channel||busy)return;busy=true;const current=channel,seq=revision;try{const r=await fetch('/api/public/partner-widget-theme?'+new URLSearchParams({kind,channel:current}),{cache:'no-store'});if(!r.ok)return;const d=await r.json();if(seq===revision&&current===channel)apply(d.theme)}catch{}finally{busy=false;if(seq!==revision)void refresh()}}
function setChannel(v){const pattern=kind==='drops'?/^[a-z0-9_]{1,25}$/:/^\d{1,30}$/;if(typeof v!=='string'||!pattern.test(v)||v===channel)return;channel=v;revision++;apply(null);void refresh()}
window.dropsoWidgetTheme={setChannel,fit};window.addEventListener('resize',fit);
if(editor){window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='dropso-widget-preview')return;if(e.data.theme!==null&&!valid(e.data.theme))return;apply(e.data.theme);window.dispatchEvent(new CustomEvent('dropso-widget-preview-state',{detail:{winner:e.data.winner===true}}))})}
else{setChannel(params.get('channel')||'');if(kind==='drops'||channel)setInterval(refresh,10000)}
})();`}
