// Player-facing Night Shift II: compact, responsive layout based on the approved season artwork.
export const s2LiveStyle=String.raw`<style id="s2LiveLayout">
body[data-s2-live]{--s2-border:#b66be8;--s2-violet:#bd5aff;--s2-muted:#c6b7d9;background:#0d0718!important;color:#f8f2ff;overflow-x:hidden}
body[data-s2-live] main,body[data-s2-live][data-ds-shared-header] main{max-width:1600px!important;width:100%!important;padding:10px clamp(14px,3.2vw,48px) 36px!important;background:linear-gradient(180deg,#10071d14 0,#10071d66 330px,#10071d 670px),url('/s2-night-shift.webp') center top/100% auto no-repeat,#10071d!important;border-radius:0}
body[data-s2-live] .hero{grid-template-columns:minmax(0,1.05fr) minmax(0,1.36fr) minmax(0,.98fr);gap:22px;padding:8px 10px 12px;min-height:188px;overflow:visible;background:transparent;box-shadow:none;border:0;align-items:center}
body[data-s2-live] .hero:before{display:block;position:absolute;inset:0;opacity:.8;clip-path:none;background:radial-gradient(ellipse at 51% 65%,#8c22d24a,transparent 58%),linear-gradient(133deg,transparent 48%,#ad50f020 49%,transparent 51%);pointer-events:none}
body[data-s2-live] .hero h1{font-size:clamp(43px,4.3vw,75px);line-height:.86;letter-spacing:-.055em;font-style:italic;font-weight:1000;margin:6px 0 15px;text-shadow:0 3px 20px #9d43e9a1;color:#fff}
body[data-s2-live] .hero h1 b{color:#c53bff;font-size:1.12em;text-shadow:0 0 18px #bf36ff99}
body[data-s2-live] .season-brand{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:950;letter-spacing:.04em}
body[data-s2-live] .season-brand img{width:28px;height:28px;object-fit:contain}
body[data-s2-live] .season-pill{margin-left:5px;border:1px solid #9252c2;color:#decbef;background:#39204d7a;border-radius:999px;padding:2px 10px;font-size:10px;white-space:nowrap;letter-spacing:.07em}
body[data-s2-live] .hero #dates,body[data-s2-live] .hero>div>.gold{font-size:12px;line-height:1.45;font-weight:670;color:#f3eaff;margin-top:3px}
body[data-s2-live] .hero-art{min-height:0;align-self:stretch;display:flex;justify-content:center;align-items:center;gap:0;position:relative;min-width:0}
body[data-s2-live] .hero-art img{height:clamp(126px,12.7vw,220px);max-width:100%;width:100%;transform:none;object-fit:contain;filter:drop-shadow(0 13px 15px #090311c0) drop-shadow(0 0 14px #b15fff38)}
body[data-s2-live] .hero-art strong{font-size:11px;font-weight:670;text-align:center;line-height:1.25;color:#f9edff;border:1px solid #be77eb;background:#241135c9;border-radius:999px;padding:5px 13px;max-width:100%;overflow-wrap:anywhere;box-shadow:0 0 12px #9f3fe855}
body[data-s2-live] .hero-art strong:before{content:'★ ';color:#ddadff}
body[data-s2-live] .hero-side{gap:12px;grid-template-columns:1fr}
body[data-s2-live] .clock{background:linear-gradient(180deg,#2c1248db,#180922e8);padding:10px 12px;border:1px solid #ca73fa;border-radius:17px;box-shadow:0 0 14px #b142ff77,inset 0 0 14px #b142ff38}
body[data-s2-live] .clock strong{font-size:clamp(19px,2.1vw,30px);font-variant-numeric:tabular-nums;white-space:nowrap;letter-spacing:0}
body[data-s2-live] #clockLabel:before{content:'◷ ';font-size:16px;color:#e3c9f8}
body[data-s2-live] #heroCta{min-height:43px;padding:9px 10px;border-radius:12px;border:1px solid #ffecad;background:linear-gradient(180deg,#fff1ad,#f7bc3a 75%,#e6a51c);box-shadow:0 0 14px #ffc44d88,inset 0 0 6px #fff3b1;color:#271a05;font-size:clamp(12px,1.25vw,17px)}
body[data-s2-live] #heroCta[aria-disabled=true]{opacity:.85}
body[data-s2-live] .notice{margin:3px 0 7px;padding:6px 12px;border:1px solid #a45adc;background:#21112edb;border-radius:10px;font-size:11px;line-height:1.4;color:#e8ddf5}
body[data-s2-live] .notice:before{content:'ⓘ';font-size:16px;color:#d4a3ff;margin-right:8px;vertical-align:-1px}
body[data-s2-live] .stats{min-width:0;grid-template-columns:repeat(6,minmax(0,1fr));gap:0;border:1px solid #c271fa;border-radius:13px;padding:7px 9px;margin:7px 0 4px;background:linear-gradient(180deg,#281343d9,#150b25ed);box-shadow:0 0 13px #b84dff8a,inset 0 0 10px #ba57ff4d}
body[data-s2-live] .stat{min-width:0;padding:0 8px 0 39px;border-right:1px solid #6b43855c;line-height:1.25}
body[data-s2-live] .stat:before{left:6px;font-size:23px}
body[data-s2-live] .stat:last-child{border:0}
body[data-s2-live] .stat small{font-size:10px;line-height:1.2;color:#dec9ee;display:block}
body[data-s2-live] .stat strong{font-size:clamp(15px,1.45vw,22px);line-height:1.32;white-space:nowrap;letter-spacing:-.02em;color:#fff;font-variant-numeric:tabular-nums}
body[data-s2-live] .progress-panel{display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:14px;align-items:center;margin:5px 7px 10px}
body[data-s2-live] .progress-panel .muted{font-size:11px;line-height:1.3}
body[data-s2-live] progress{border:0;border-radius:999px;height:5px;overflow:hidden;background:#3c2851;color:#b558f4;accent-color:#b558f4}
body[data-s2-live] progress::-webkit-progress-bar{background:#3c2851;border-radius:999px}
body[data-s2-live] progress::-webkit-progress-value{background:linear-gradient(90deg,#9436e8,#d78bff);border-radius:999px}
body[data-s2-live] progress::-moz-progress-bar{background:linear-gradient(90deg,#9436e8,#d78bff);border-radius:999px}
body[data-s2-live] #progress progress{margin:4px 0}
body[data-s2-live] .s2-sync{display:grid;justify-items:end;gap:3px;min-width:0}
body[data-s2-live] #sync{white-space:nowrap;border-radius:10px;padding:7px 11px;font-size:12px;min-height:34px}
body[data-s2-live] #sync:before{content:'⟳ ';font-size:16px;line-height:1}
body[data-s2-live] .status{font-size:10px;line-height:1.2;min-height:24px;margin:0;padding:0;color:#d9c9ed;text-align:right;font-weight:500;width:204px;max-width:100%;overflow-wrap:anywhere}
body[data-s2-live] .panel{border:1px solid #c373f5;border-radius:15px;padding:12px;margin:8px 0 14px;background:linear-gradient(150deg,#1d0e30ed,#13091fef);box-shadow:0 0 14px #a63cff83,inset 0 0 9px #a63cff45}
body[data-s2-live] .panel h2{font-size:19px;line-height:1.2;font-weight:850;margin:0 0 10px}
body[data-s2-live] #seasonRewards{--level-head:32px;--reward-height:112px;--reward-gap:6px}
body[data-s2-live] #seasonRewards>h2:before{content:'◇';color:#dd8aff;margin-right:10px;text-shadow:0 0 8px #b73cff}
body[data-s2-live] .reward-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(140px,158px);gap:7px;align-items:start}
body[data-s2-live] .track{grid-template-columns:77px minmax(0,1fr);gap:var(--reward-gap);min-width:0}
body[data-s2-live] .track>div{min-width:0}
body[data-s2-live] .track-labels,body[data-s2-live] .level{grid-template-rows:var(--level-head) repeat(2,var(--reward-height));gap:var(--reward-gap)}
body[data-s2-live] .track-label{font-size:12px;line-height:1.45;border-color:#c879f7;box-shadow:inset 0 0 12px #a43dee66,0 0 6px #a43dee44}
body[data-s2-live] .track-label .track-icon{font-size:23px;color:#e1a6ff;line-height:1.15}
body[data-s2-live] .track-label.premium{border-color:#ffd977;box-shadow:inset 0 0 12px #f4b43377,0 0 6px #e6b24c55}
body[data-s2-live] .track-label.premium .track-icon{color:#ffdc7f}
body[data-s2-live] .scroller{container-type:inline-size;scrollbar-color:#d25bff #321b4b;scrollbar-width:thin;padding-bottom:5px;scroll-padding-inline:0;scroll-snap-type:x proximity}
body[data-s2-live] .levels{gap:var(--reward-gap);align-items:start}
body[data-s2-live] .level{width:calc((100cqw - 7 * var(--reward-gap)) / 8);min-width:103px;flex-shrink:0;scroll-snap-align:start}
body[data-s2-live] .level-no{border-radius:8px;border-color:#8756b5;background:linear-gradient(180deg,#342046,#21142f);font-size:15px;line-height:1.08;box-shadow:inset 0 0 6px #b44dff33}
body[data-s2-live] .level-no small{font-size:10px}
body[data-s2-live] .reward{height:100%;min-height:0;min-width:0;padding:5px 4px 4px;gap:3px;border-radius:8px;overflow:hidden;background:linear-gradient(145deg,#2c163f,#190f28);border-color:#8856b4;box-shadow:inset 0 0 8px #a43cfa25}
body[data-s2-live] .reward.premium{background:linear-gradient(145deg,#38291f,#25192a);border-color:#ae8958;box-shadow:inset 0 0 8px #cda45c25}
body[data-s2-live] .reward.claimed{border-color:#529c62;background:linear-gradient(145deg,#1f342a,#17261f)}
body[data-s2-live] .reward.available{border-color:#da9dff;box-shadow:inset 0 0 8px #b458f844}
body[data-s2-live] .reward.premium.available{border-color:#f6cb70}
body[data-s2-live] .level .reward img,body[data-s2-live] .level .reward-icon,body[data-s2-live] .final .reward img,body[data-s2-live] .final .reward-icon{height:29px;min-height:28px;max-width:100%;flex-shrink:0;margin:0;object-fit:contain}
body[data-s2-live] .reward-icon.art.coins:before{width:25px;height:25px;box-shadow:0 2px 0 #431069,0 0 10px #c34aff88;transform:none}
body[data-s2-live] .reward-icon.art.coins:after{font-size:17px;transform:none}
body[data-s2-live] .reward-icon.art.frame:before{width:25px;height:25px;border-width:2px}
body[data-s2-live] .reward-icon.art.frame:after{width:8px;height:8px;box-shadow:0 8px 0 2px #8d47c7}
body[data-s2-live] .reward-icon.art.background:before{width:45px;height:25px}
body[data-s2-live] .reward .reward-name{font-size:10px;line-height:1.2;-webkit-line-clamp:3;max-height:37px;overflow-wrap:anywhere}
body[data-s2-live] .level .reward .muted,body[data-s2-live] .final .reward .muted{font-size:9px;line-height:1.1}
body[data-s2-live] .reward button{flex-shrink:0;font-size:9px;padding:5px 2px;min-height:21px;border-radius:5px;line-height:1.15;margin-top:auto}
body[data-s2-live] .reward button:disabled{opacity:.82}
body[data-s2-live] .final{grid-template-columns:1fr;grid-template-rows:var(--level-head) repeat(2,var(--reward-height));align-self:start;gap:var(--reward-gap);padding:6px;border-radius:11px;border-color:#f3cd71;background:linear-gradient(145deg,#39271b,#1d122d);box-shadow:0 0 11px #e6ad3b55,inset 0 0 9px #ffcf5f44}
body[data-s2-live] .final h2{font-size:14px;line-height:1.15;display:flex;align-items:center;justify-content:center;margin:0;color:#ffe9a7;white-space:nowrap}
body[data-s2-live] .final h2:before{content:'»';margin:0 5px}body[data-s2-live] .final h2:after{content:'«';margin:0 5px}
body[data-s2-live] .final .reward{min-height:0}
body[data-s2-live] .nav-row{margin-top:4px;font-size:11px;min-width:0;gap:6px}
body[data-s2-live] .nav-row .action{min-height:31px;min-width:32px;border-radius:8px;padding:2px 8px;font-size:20px;line-height:1}
body[data-s2-live] .lower{grid-template-columns:1fr;gap:0}
body[data-s2-live] .lower .panel{min-height:0}
body[data-s2-live] .tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:0 0 8px}
body[data-s2-live] .tabs button{padding:10px 6px;font-size:12px;line-height:1.25;border-radius:8px;min-height:38px;white-space:normal}
body[data-s2-live] .mission-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:31px;margin:0 0 10px}body[data-s2-live] .mission-heading h2{margin:0}body[data-s2-live] #missionAllowance{margin:0;padding:5px 9px;color:#e9d8fa;background:#281740;border-radius:7px;border:1px solid #6e4592;font-size:12px;line-height:1.3;white-space:nowrap}
body[data-s2-live] .tasks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;grid-auto-rows:1fr;align-items:stretch}
body[data-s2-live] .tasks>p{grid-column:1/-1}
body[data-s2-live] .task{padding:12px;gap:7px;height:100%;min-height:143px;border-radius:10px;background:linear-gradient(155deg,#2a1c3b,#22152f);border-color:#76548f;display:grid;grid-template-rows:auto minmax(31px,1fr) auto 5px 33px;min-width:0}
body[data-s2-live] .task strong{color:#dfbaff;font-size:13px;font-weight:850}
body[data-s2-live] .task p{font-size:13px;line-height:1.3;margin:0;overflow-wrap:anywhere}
body[data-s2-live] .task .muted{font-size:11px;line-height:1.3}
body[data-s2-live] .task .task-progress{min-height:5px;display:flex;align-items:center}
body[data-s2-live] .task .task-actions{min-height:33px;display:flex;align-items:flex-end}
body[data-s2-live] .task .action{font-size:12px;min-height:32px;padding:6px 12px;border-radius:8px}
body[data-s2-live] .task.done{background:linear-gradient(145deg,#233a28,#18291e);border-color:#589869}
body[data-s2-live] .task.done .muted{color:#bceac9}
body[data-s2-live] .task.done progress::-webkit-progress-value{background:#64c48c}
body[data-s2-live] .task.done progress::-moz-progress-bar{background:#64c48c}
body[data-s2-live] #seasonPremium .perks{display:flex;flex-wrap:wrap;gap:8px 20px;margin:10px 0 0}
body[data-s2-live] #seasonPremium .perks li{font-size:12px}
body[data-s2-live] #dropsoPassOffer{margin:7px 0!important}
@media(min-width:1500px){body[data-s2-live] #seasonRewards{--reward-height:128px;--level-head:36px}body[data-s2-live] .reward .reward-name{font-size:11px;max-height:41px}body[data-s2-live] .reward button{font-size:10px}body[data-s2-live] .level .reward img,body[data-s2-live] .level .reward-icon,body[data-s2-live] .final .reward img,body[data-s2-live] .final .reward-icon{height:35px}}
@media(max-width:1050px){body[data-s2-live] .hero{grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:12px}body[data-s2-live] .hero-side{grid-column:1/-1;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}body[data-s2-live] .stats{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:12px}body[data-s2-live] .stat:nth-child(3){border:0}body[data-s2-live] .reward-layout{grid-template-columns:minmax(0,1fr)}body[data-s2-live] .final{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto 112px;margin-top:6px}body[data-s2-live] .final h2{grid-column:1/-1}body[data-s2-live] .level{width:126px;min-width:126px}}
@media(max-width:620px){body[data-s2-live] main,body[data-s2-live][data-ds-shared-header] main{padding:8px 10px 30px!important;background-size:auto 100%,auto 440px!important}body[data-s2-live] .hero{gap:8px;padding:6px 2px 10px;min-height:0}body[data-s2-live] .hero h1{font-size:clamp(31px,8.5vw,47px);margin:7px 0 12px}body[data-s2-live] .season-brand{gap:4px;font-size:10px}body[data-s2-live] .season-brand img{width:20px;height:20px}body[data-s2-live] .season-pill{font-size:8px;padding:2px 5px;margin-left:1px}body[data-s2-live] .hero-art img{height:110px}body[data-s2-live] .hero-art strong{font-size:9px;padding:4px 7px}body[data-s2-live] .hero #dates,body[data-s2-live] .hero>div>.gold{font-size:10px}body[data-s2-live] .hero-side{grid-template-columns:1fr;gap:7px}body[data-s2-live] .clock{padding:7px 9px}body[data-s2-live] #heroCta{min-height:37px;font-size:13px}body[data-s2-live] .notice{font-size:10px}body[data-s2-live] .stat{padding:0 5px;border-color:#6b43855c}body[data-s2-live] .stat:before{display:none}body[data-s2-live] .stat small{font-size:9px}body[data-s2-live] .stat strong{font-size:15px}body[data-s2-live] .stats{padding:7px 6px;row-gap:9px}body[data-s2-live] .progress-panel{grid-template-columns:1fr;gap:5px;margin:7px 4px 11px}body[data-s2-live] .s2-sync{display:flex;justify-content:space-between;align-items:center}body[data-s2-live] .status{font-size:10px;max-width:42%}body[data-s2-live] .panel{padding:8px;border-radius:12px}body[data-s2-live] .panel h2{font-size:17px}body[data-s2-live] .track{grid-template-columns:51px minmax(0,1fr)}body[data-s2-live] .track-label{font-size:9px}body[data-s2-live] .track-label .track-icon{font-size:19px}body[data-s2-live] .level{width:113px;min-width:113px}body[data-s2-live] .tasks{grid-template-columns:1fr;grid-auto-rows:auto;gap:7px}body[data-s2-live] .task{grid-template-rows:auto auto auto 5px 33px;min-height:125px;padding:10px}body[data-s2-live] .tabs{gap:4px}body[data-s2-live] .tabs button{font-size:10px;min-height:40px;padding:7px 3px}body[data-s2-live] #missionAllowance{font-size:11px}}

/* Reserve the initial data slots and keep the horizontally scrolling track from anchoring the page. */
html:has(body[data-s2-live]){scrollbar-gutter:stable}
body[data-s2-live] .hero-art{min-height:calc(clamp(126px,12.7vw,220px) + 32px)}
body[data-s2-live] .hero-art strong{min-height:26px}
body[data-s2-live] .stats{min-height:55px}
body[data-s2-live] #progress{min-height:40px}
body[data-s2-live] .scroller{overflow-anchor:none}
body[data-s2-live] #levels{min-height:calc(var(--level-head) + 2 * var(--reward-height) + 2 * var(--reward-gap))}
body[data-s2-live] .tasks:has(>p){min-height:143px}
@media(max-width:1050px){body[data-s2-live] .stats{min-height:96px}}
@media(max-width:620px){body[data-s2-live] .hero-art{min-height:142px}body[data-s2-live] .stats{min-height:86px}body[data-s2-live] .s2-sync .status{width:42%;max-width:42%;min-height:24px}body[data-s2-live] .tasks:has(>p){min-height:125px}}
</style>`;
