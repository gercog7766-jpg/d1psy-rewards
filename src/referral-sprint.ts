const start=Date.parse('2026-12-22T00:00:00+03:00'),end=Date.parse('2026-12-28T00:00:00+03:00');
export function sprintActive(now:number){return now>=start&&now<end}
export function sprintBanner(details=false){
 const copy=details?
 'Только для новых друзей, которые впервые зарегистрируются в Dropso по твоей ссылке после запуска акции. Ранее зарегистрированные не участвуют, даже если ещё не выводили скины. Друг должен оформить вывод одного скина за 10–40 монет включительно с 22 по 27 декабря по Москве и принять обмен. После принятия обмена ты получишь за друга один скин только для апгрейдера. Сначала выбираем 40 монет, затем 39, затем 41. Повторные выводы того же друга не учитываются.':
 'Только за новых друзей. После запуска акции друг должен впервые зарегистрироваться по твоей ссылке, оформить вывод скина за 10–40 монет и принять обмен. До 27 декабря включительно по Москве.';
 return `<div id="rfSprint" ${details?'hidden':''} style="margin:12px 0 16px"><a href="${details?'#rfLink':'/referrals'}" style="box-sizing:border-box;display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:16px 20px;border:1px solid #bc61ff;border-radius:16px;background:radial-gradient(ellipse at 86% 135%,#9837bb,transparent 58%),linear-gradient(112deg,#27123f,#180c2b);color:white;text-decoration:none;box-shadow:inset 0 1px 9px #c784ff40">
 <div style="flex:1 1 270px"><div style="color:#ffdc61;font:800 12px system-ui;letter-spacing:.08em">РЕФЕРАЛЬНАЯ НЕДЕЛЯ · 22–27 ДЕКАБРЯ</div>
 <div style="font:900 clamp(18px,2vw,28px)/1.2 system-ui;margin:5px 0">Скин для апгрейдера за каждого нового друга</div>
 <div style="font:500 14px/1.45 system-ui;color:#eee1ff">${copy}</div></div>
 <div style="display:grid;gap:6px;text-align:center"><strong style="font:900 italic 22px system-ui;color:#ffe261">≈ 40 монет</strong><span style="background:#ffd948;color:#271533;padding:9px 16px;border-radius:10px;font:800 14px system-ui">Моя ссылка →</span></div></a></div>
 <script>(()=>{const el=document.getElementById('rfSprint');const tick=()=>{const t=Date.now();el.hidden=t<${start}||t>=${end};if(t<${end})setTimeout(tick,Math.min(86400000,(t<${start}?${start}:${end})-t+10))};tick()})()</script>`;
}
