import { swissBracketScript } from './major-pickem-swiss.js';
import { majorMatchResults } from './major-pickem-results.js';
import { majorMedals } from './major-medals.js';
import { majorPickemShopCss, majorBronzeCaseSection, majorBronzeCaseCss } from './major-pickem-shop.js';

export const majorPickemPage = `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Major Pick’em · Dropso</title>
<style>
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:radial-gradient(ellipse at 69% 0,#321a4c,#110d19 66%);color:#f8efff;font:16px/1.5 system-ui}
main{width:min(1330px,100%);margin:auto;padding:24px clamp(12px,3vw,28px) 56px}a{color:#e7c4ff}
nav{display:flex;gap:18px;flex-wrap:wrap}.heading{margin:28px 0 16px}h1{font-size:clamp(38px,7vw,70px);letter-spacing:-.055em;line-height:1.05;margin:0 0 8px}h2{font-size:21px;margin:0 0 10px}.muted{color:#cfbdde}
.panel{background:#211630;border:1px solid #654684;border-radius:15px;padding:14px;margin:12px 0}
.tracker,.tabs,.actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.tracker>span{background:#2d1c41;border:1px solid #725294;border-radius:9px;padding:7px 12px}
.tracker{align-items:stretch}.tracker-item{display:inline-flex;align-items:center;gap:8px;min-height:58px}.tracker-item img{width:42px;height:42px;object-fit:contain;flex:none}
button{font:inherit;color:#fbf0ff;min-height:42px;border:1px solid #9567c5;background:#33204d;border-radius:9px;padding:7px 12px}
button{cursor:pointer;font-weight:700}button:disabled{cursor:default;opacity:.65}button[aria-pressed=true],.primary{background:#793cba}
button:focus-visible,a:focus-visible{outline:2px solid white;outline-offset:3px}
#notice:not(:empty){margin:12px 0 0;color:#ead4ff}#notice:empty{margin:0}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;border:1px solid #78589c;border-radius:12px;overflow:hidden;background:#281c38}
.tabs button{border:0;border-radius:0;padding-inline:4px;background:transparent}.tabs button+button{border-left:1px solid #78589c}
.tabs button[aria-pressed=true]{background:#65329d}.tabs button:focus-visible{outline-offset:-4px}
.bracket-panel{background:linear-gradient(150deg,#241a32,#1a1426);padding:clamp(12px,2vw,22px)}
.bracket-head{display:flex;justify-content:space-between;gap:14px;align-items:baseline;flex-wrap:wrap}
.bracket-head p{margin:0}.bracket-hint{font-size:14px;margin:6px 0 16px}
.round-nav{display:none;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.round-nav button{min-width:42px}
.bracket-scroll{overflow:auto;overscroll-behavior-inline:contain;scroll-snap-type:x proximity;scroll-padding-inline:4px;padding:4px 4px 16px}
.bracket{display:grid;grid-template-columns:repeat(5,minmax(170px,1fr));gap:16px;min-width:914px}
.round{min-width:0;display:flex;flex-direction:column;scroll-snap-align:start}
.round h3{font-size:16px;text-align:center;margin:0 0 12px;color:#f0dcff}
.round-flow{display:flex;flex:1;flex-direction:column;justify-content:center;gap:15px}
.group{display:grid;gap:5px}.group h4{margin:0;color:#dcc5ef;font-size:14px;font-variant-numeric:tabular-nums}
.match{display:grid;grid-template-columns:minmax(0,1fr) 34px minmax(0,1fr);align-items:stretch;padding:3px;background:#322640;border:1px solid #614975;border-radius:9px}
.match>small{align-self:center;text-align:center;font-size:11px;color:#ddc9ee;font-variant-numeric:tabular-nums}
.match .team{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:3px;min-width:0;min-height:65px;padding:4px 2px;background:#433151;border:1px solid transparent;border-radius:6px;font-size:12px;line-height:1.15;text-align:center;overflow-wrap:anywhere}
.match .team[aria-pressed=true]{background:#194835;border-color:#7ad3a9;color:#e0ffef}.match .team.lost{color:#dccbe5;background:#372a44}.match .team.lost .logo{opacity:.6}
.match .team:hover:not(:disabled){border-color:#c49afa}.match .team:disabled{opacity:1}.match .placeholder{color:#bdaacb;background:#352740}
.logo{width:30px;height:30px;object-fit:contain}.match .logo[hidden]{display:block!important;visibility:hidden}
.result-group{display:grid;gap:5px}.result-card{min-width:0;min-height:76px;border:1px solid #519474;background:#1c432f;border-radius:8px;padding:6px;font-size:11px;text-align:center}
.result-card.out{border-color:#ac6073;background:#542739}.result-card h4{font-size:15px;font-variant-numeric:tabular-nums;margin:0 0 4px}
.result-roster{display:flex;justify-content:center;gap:3px}.result-team{flex:0 1 33%;min-width:0;display:flex;gap:3px;flex-direction:column;align-items:center;overflow-wrap:anywhere;font-weight:600;line-height:1.15}
.result-team img{width:26px;height:26px}.result-empty{align-self:center;color:#e0cce9}
#pickemConfirm{background:#231731;color:#f7efff;border:1px solid #976ac0;border-radius:16px;padding:18px;width:min(420px,calc(100% - 28px));max-height:calc(100% - 32px)}
#pickemConfirm::backdrop{background:#0d0717b8}#pickemConfirm .actions{justify-content:flex-end}
@media(max-width:1020px){.round-nav{display:flex}}
@media(max-width:600px){.bracket{grid-template-columns:repeat(5,clamp(185px,65vw,270px));min-width:max-content;gap:12px}.round-flow{justify-content:flex-start}.bracket-head{gap:4px}}

/* Playoffs: independent single-elimination layout, not Swiss match columns. */
.playoff-grid.bracket{--playoff-gap:clamp(24px,3vw,48px);--playoff-card:112px;--playoff-row-gap:18px;grid-template-columns:repeat(3,minmax(210px,1fr));gap:var(--playoff-gap);min-width:690px;isolation:isolate}
.playoff-grid .round h3{margin:0 0 16px;font-size:15px;line-height:20px;letter-spacing:.02em}
.playoff-grid .round-flow{display:grid;grid-template-rows:repeat(4,var(--playoff-card));gap:var(--playoff-row-gap);align-items:center;justify-content:stretch;min-height:0}
.playoff-grid .round[data-round="1"] .match{grid-row:span 2}
.playoff-grid .round[data-round="2"] .match{grid-row:span 4}
.playoff-grid .match{position:relative;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:24px repeat(2,minmax(0,1fr));gap:3px;height:var(--playoff-card);width:100%;padding:5px;border:1px solid #73548b;border-radius:10px;background:#281d36;overflow:visible}
.playoff-grid .match>small{display:flex;align-items:center;justify-content:space-between;gap:8px;align-self:stretch;text-align:left;padding:0 8px;font-size:11px;white-space:nowrap;color:#c7b0db}
.playoff-grid .match>small .playoff-format{color:#f3e5ff;font-weight:700;letter-spacing:.04em}
.playoff-grid .match .team{display:grid;grid-template-columns:25px minmax(0,1fr) 12px;align-items:center;justify-content:stretch;gap:9px;min-height:0;width:100%;padding:4px 8px;border-radius:5px;font-size:13px;font-weight:650;text-align:left;overflow-wrap:normal;word-break:normal;line-height:1.2}
.playoff-grid .match .team>span{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.playoff-grid .match .team .logo{width:24px;height:24px;flex:none}
.playoff-grid .match .team[data-team=""]{color:#a899b8;background:#30243c}
.playoff-grid .match .team[data-team=""] .logo{visibility:hidden}
.playoff-grid .match .team[aria-pressed=true]::after{content:'✓';font-size:12px;color:#a8f4c9}
.playoff-grid .team:has(.map-score)::after{display:none}
.playoff-grid .match .team:disabled{cursor:default}
.playoff-grid .round:not(:last-child) .match::after,.playoff-grid .round:not(:first-child) .match::before{content:'';position:absolute;pointer-events:none;width:calc(var(--playoff-gap)/2 + 1px);border-color:#8c6ba7;border-style:solid;border-width:0;z-index:-1}
.playoff-grid .round:not(:last-child) .match::after{left:100%;height:calc((var(--playoff-card) + var(--playoff-row-gap))/2);border-right-width:1px}
.playoff-grid .round:not(:last-child) .match:nth-child(odd)::after{top:50%;border-top-width:1px}
.playoff-grid .round:not(:last-child) .match:nth-child(even)::after{bottom:50%;border-bottom-width:1px}
.playoff-grid .round[data-round="1"] .match::after{height:calc(var(--playoff-card) + var(--playoff-row-gap))}
.playoff-grid .round:not(:first-child) .match::before{right:100%;top:50%;border-top-width:1px}
@media(max-width:600px){.playoff-grid.bracket{--playoff-gap:24px;grid-template-columns:repeat(3,minmax(215px,1fr));min-width:693px}.playoff-grid .round h3{font-size:14px}.playoff-grid .match .team{font-size:12px}}
${majorPickemShopCss}${majorBronzeCaseCss}</style></head><body><main>
<nav><a href="/predict">← Предикты</a><a href="/account">Главная</a><a href="#majorCases">Кейсы Pick’em</a></nav>
<header class="heading"><h1>Major Pick’em</h1><p class="muted">PGL Major Singapore 2026 · три стадии швейцарки и плей-офф</p></header>
<div class="tracker"><span class="tracker-item"><img id="tokenIcon" src="/predict/major-token.webp" width="42" height="42" alt=""><span id="tokens">Жетоны Major Dropso: —</span></span><span id="medal" class="tracker-item"><img width="42" height="42" alt="" hidden><span id="medalName">Медаль: —</span></span></div>
<section class="panel" aria-label="Участие"><div class="actions"><button class="primary" type="button" id="enter" disabled>Войти за 250 монет</button><span id="entryStatus" class="muted"></span></div><p id="notice" role="status"></p><button type="button" id="retryPickem" hidden>Повторить загрузку</button></section>
<div class="tabs" id="tabs" aria-label="Стадии турнира"></div>
<section class="panel bracket-panel">
<div class="bracket-head"><h2 id="stageTitle">Stage 1</h2><p class="muted" id="stageInfo" role="status">Загружаем сетку…</p></div>
<p class="muted bracket-hint" id="bracketHint" hidden>Выбирай победителя в каждом матче. Пары следующего раунда появятся, когда заполнится текущий.</p>
<div class="actions" id="resultModes" hidden><button type="button" id="actualMode">Реальные результаты</button><button type="button" id="predictionMode">Мой прогноз</button></div><div id="actualProgress" class="muted bracket-hint" hidden></div>
<div class="round-nav" id="roundNav" role="group" aria-label="Перейти к раунду" hidden><span class="muted">Раунды</span></div>
<div class="bracket-scroll" id="bracketScroll" tabindex="0" aria-label="Сетка матчей"><div id="grid" class="bracket"></div></div>
<div class="actions"><button class="primary" id="save" type="button" hidden>Сохранить прогноз</button><button id="reset" type="button" hidden>Сбросить сетку</button><span id="saved" class="muted" role="status"></span></div></section>
<dialog id="pickemConfirm" aria-labelledby="pickemConfirmTitle">
<h2 id="pickemConfirmTitle">Купить пропуск?</h2><p>250 монет за участие во всех стадиях турнира. Бронзовая медаль появится в профиле сразу после оплаты.</p>
<div class="actions"><button id="cancelPass" type="button" autofocus>Отмена</button><button id="buyPass" class="primary" type="button">Купить за 250 монет</button></div></dialog>
<section class="panel"><h2>Как засчитывается прогноз</h2>
<p>В швейцарке жетон даётся за точный счёт по сериям. Для медали 3:1 и 3:2 взаимозаменяемы, как и 1:3 и 2:3. Счёт 3:0 и 0:3 должен совпасть точно.</p>
<p>Бронза появляется в профиле сразу после покупки пропуска. Шесть верных прогнозов за стадию швейцарки повышают медаль на одну ступень. В плей-офф для следующей ступени нужны минимум два верных четвертьфинала, один полуфинал и верный победитель финала.</p>
<p>Бронза → Серебро → Золото → Бриллиант → Бриллиант внутри.</p>
</section>
${majorBronzeCaseSection}
</main><script defer src="/predict/major-pickem.js"></script></body></html>`;

export const majorPickemScript = String.raw`(() => {
  ${swissBracketScript}
  const actualResults=${JSON.stringify(majorMatchResults)};
  const el=id=>document.getElementById(id);
  const medals=${JSON.stringify(majorMedals)};
  const errors={
    entry_closed:'Сейчас вход закрыт. Следи за открытием следующей стадии.',
    entry_required:'Для сохранения прогноза нужен пропуск.',
    stage_locked:'Прогнозы для этой стадии закрыты.',
    invalid_picks:'Выбери победителя в каждом матче.',
    insufficient_coins:'Для входа нужно 250 монет.',
    user_unavailable:'Для твоего аккаунта участие недоступно.'
  };
  const drafts=new Map();
  const localDateTime=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short'});
  const localTime=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
  let state,stageId=1,busy=false,offset=0,showActual=true;

  const activeStage=()=>state?.stages.find(item=>item.id===stageId);
  const open=item=>item?.status==='open' && Date.parse(item.lockAt)>Date.now()+offset;
  const canSave=item=>open(item) && state.eligible && state.entered;
  const draftKey=item=>'major-pickem-swiss-v1:'+state.draftKey+':'+item.id;
  function draft(item) {
    if(!drafts.has(item.id)){
      let saved=null;
      if(state.draftKey)try{saved=JSON.parse(localStorage.getItem(draftKey(item)));}catch{}
      drafts.set(item.id,saved && typeof saved==='object' && !Array.isArray(saved) ? saved : {});
    }
    return drafts.get(item.id);
  }
  function updateDraft(item,choices){
    drafts.set(item.id,choices);
    if(state.draftKey)try{localStorage.setItem(draftKey(item),JSON.stringify(choices));}catch{}
  }
  function node(tag,value,cls){
    const element=document.createElement(tag);
    if(value!==undefined)element.textContent=value;
    if(cls)element.className=cls;
    return element;
  }
  function logo(team){
    const img=node('img',undefined,'logo');
    img.alt='';
    if(team?.logo){
      img.referrerPolicy='no-referrer';img.decoding='async';img.src=team.logo;
    }else img.hidden=true;
    return img;
  }
  function setup(item){
    if(!item || item.id===4 || item.teams.length!==16 || item.pairs.length!==8)return null;
    const participants=new Map(item.teams.map(team=>[team.id,team]));
    const paired=item.pairs.flatMap(({a,b})=>[a,b]);
    if(new Set(paired).size!==16 || paired.some(id=>!participants.has(id)))return null;
    const seeds=item.id===1 ? stageOneSeeds : [...item.pairs.map(match=>match.a),...item.pairs.map(match=>match.b)];
    if(seeds.length!==16 || new Set(seeds).size!==16 || seeds.some(id=>!participants.has(id)))return null;
    const order=new Map(seeds.map((id,i)=>[id,i]));
    const firstRound=[...item.pairs].sort((a,b)=>order.get(a.a)-order.get(b.a));
    return {participants,firstRound,seeds};
  }

  function resultGroup(scores,displayed,participants){
    const group=node('div',undefined,'result-group');
    for(const score of scores){
      const card=node('section',undefined,'result-card'+(score.startsWith('3:')?'':' out'));
      card.dataset.result=score;
      card.append(node('h4',score));
      const roster=node('div',undefined,'result-roster');
      const teams=Object.keys(displayed).filter(id=>displayed[id]===score && participants.has(id));
      if(!teams.length)roster.append(node('span','—','result-empty'));
      for(const id of teams){
        const team=participants.get(id),tile=node('div',undefined,'result-team');
        tile.append(logo(team),node('span',team.name));
        roster.append(tile);
      }
      card.append(roster);
      group.append(card);
    }
    return group;
  }
  function showRound(round,target){
    const scroller=el('bracketScroll');
    target.focus({preventScroll:true});
    scroller.scrollLeft+=round.getBoundingClientRect().left-scroller.getBoundingClientRect().left-4;
  }

  function playoffMatches(item,choices){
    const pairs=item.pairs||[],teams=new Set((item.teams||[]).map(t=>t.id)),rounds=[[],[],[]],valid={};
    if(pairs.length!==4||teams.size!==8||new Set(pairs.flatMap(p=>[p.a,p.b])).size!==8||pairs.some(p=>!teams.has(p.a)||!teams.has(p.b)))return null;
    const add=(round,id,a,b,at)=>{const winner=a&&b&&[a,b].includes(choices[id])?choices[id]:null;if(winner)valid[id]=winner;rounds[round].push({id,a,b,at,winner});return winner};
    const q=pairs.map((p,i)=>add(0,'qf-'+(i+1),p.a,p.b,p.at));
    const a=add(1,'sf-1',q[0],q[1],'2026-12-12T10:00:00+01:00'),b=add(1,'sf-2',q[2],q[3],'2026-12-12T13:00:00+01:00');
    add(2,'final',a,b,'2026-12-13T11:00:00+01:00');return {rounds,valid};
  }
  function drawPlayoffs(item){
    const grid=el('grid'),picks=item.picks||{},choices=open(item)?(Object.keys(draft(item)).length?draft(item):picks):picks;
    const results=actualResults[item.id]||{};
    const available=!open(item)&&Object.keys(results).length>0;
    const actual=available&&showActual;
    const winners=Object.fromEntries(Object.entries(results).map(([id,result])=>[id,result.winner]));
    const result=playoffMatches(item,actual?winners:choices),editable=open(item)&&!busy;
    grid.replaceChildren();grid.classList.add('playoff-grid');
    el('resultModes').hidden=!available;
    el('actualMode').setAttribute('aria-pressed',String(actual));
    el('predictionMode').setAttribute('aria-pressed',String(!actual));
    el('actualProgress').hidden=true;el('roundNav').hidden=true;
    el('bracketScroll').hidden=!result;el('bracketHint').hidden=!result;el('reset').hidden=!editable||!result;
    el('save').hidden=!canSave(item)||!result;el('save').disabled=busy||!result||Object.keys(result.valid).length!==7;
    el('reset').disabled=busy||!Object.keys(choices).length;
    el('bracketHint').textContent=actual?'Завершено матчей: '+Object.keys(result?.valid||{}).length+' / 7':open(item)?'Выбери победителей четырёх четвертьфиналов, двух полуфиналов и финала. BO3, финал BO5.':'Приём прогнозов закрыт. Показан сохранённый прогноз, если он есть.';
    el('saved').textContent=actual?'':result&&Object.keys(picks).length===7&&Object.keys(result.valid).length===7&&Object.keys(picks).every(k=>picks[k]===result.valid[k])?'Прогноз сохранён':result?'Выбрано матчей: '+Object.keys(result.valid).length+' / 7':'';
    if(!result)return;
    const teams=new Map(item.teams.map(t=>[t.id,t]));
    for(const [index,matches] of result.rounds.entries()){
      const round=node('section',undefined,'round');round.dataset.round=String(index);round.append(node('h3',['Четвертьфиналы','Полуфиналы','Гранд-финал'][index]));
      const flow=node('div',undefined,'round-flow');
      for(const m of matches){
        const match=node('div',undefined,'match');const time=node('small');time.append(node('span',localDateTime.format(new Date(m.at))),node('span',index===2?'BO5':'BO3','playoff-format'));match.append(time);
        for(const id of [m.a,m.b]){const team=teams.get(id),button=node('button',undefined,'team'+(m.winner===id&&id?' won':m.winner?' lost':''));button.type='button';button.disabled=!editable||!m.a||!m.b;button.dataset.match=m.id;button.dataset.team=id||'';button.setAttribute('aria-pressed',String(Boolean(id&&m.winner===id)));const label=node('span',team?.name||'TBD');label.title=team?.name||'TBD';button.append(logo(team),label);
          if(actual && m.winner && Number.isInteger(results[m.id]?.scores[id]))button.append(node('b',String(results[m.id].scores[id]),'map-score'));
          button.onclick=()=>{const next={...result.valid,[m.id]:id};const validated=playoffMatches(item,next);updateDraft(item,validated.valid);drawPlayoffs(item)};match.append(button)}
        flow.append(match);
      }
      round.append(flow);grid.append(round);
    }
  }
  function drawBracket(item, config){
    if(item?.id===4){drawPlayoffs(item);return;}
    el('grid').classList.remove('playoff-grid');
    const grid=el('grid'),scroller=el('bracketScroll');
    const show=Boolean(config);
    const results=actualResults[item?.id]||{};
    const available=show&&!open(item)&&Object.keys(results).length>0;
    const actual=available&&showActual;
    el('resultModes').hidden=!available;
    el('actualMode').setAttribute('aria-pressed',String(actual));
    el('predictionMode').setAttribute('aria-pressed',String(!actual));
    el('actualProgress').hidden=!actual;
    el('actualProgress').replaceChildren();
    for(const id of ['bracketScroll','bracketHint','roundNav','reset'])el(id).hidden=!show;
    el('save').hidden=!config || !canSave(item);
    grid.replaceChildren();
    if(!show){
      el('saved').textContent='';
      return;
    }
    const {participants,firstRound,seeds}=config;
    const stored=actual?Object.fromEntries(Object.entries(results).map(([id,result])=>[id,result.winner])):draft(item);
    const simulation=buildSwiss(firstRound,seeds,stored);
    const chosenMatches=simulation.rounds.flat().filter(match=>match.winner);
    const choices=Object.fromEntries(chosenMatches.map(match=>[match.id,match.winner]));
    if(!actual&&chosenMatches.length!==Object.keys(stored).length)updateDraft(item,choices);
    const complete=Object.keys(simulation.terminal).length===16;
    const saved=item.picks || {};
    const same=complete && Object.keys(simulation.terminal).every(id=>saved[id]===simulation.terminal[id]);
    const includeSaved=Object.keys(saved).length>0;
    const fresh=chosenMatches.length>0;
    el('save').disabled=busy || !complete;
    el('reset').hidden=actual;
    el('reset').disabled=busy || !fresh;
    el('bracketHint').textContent=actual?'Подтверждённые результаты PGL. Следующие пары появятся после завершения текущего раунда.':'Выбирай победителя в каждом матче. Пары следующего раунда появятся, когда заполнится текущий.';
    el('saved').textContent=same ? 'Прогноз сохранён' : includeSaved && !fresh
      ? 'В сетке показаны сохранённые итоги. Можно собрать новый прогноз.'
      : includeSaved ? 'В сетке новый вариант. Прежний прогноз действует до сохранения.'
      : canSave(item) ? 'Выбрано матчей: '+chosenMatches.length+' из 33'
      : open(item) && state.eligible && !state.entered ? 'Для сохранения нужен пропуск.' : '';
    if(actual){
      el('saved').textContent='';
      const first=simulation.rounds[0];
      if(first?.some(match=>!match.winner))for(const [label,ids] of [['1:0',first.filter(m=>m.winner).map(m=>m.winner)],['0:1',first.filter(m=>m.winner).map(m=>m.winner===m.a?m.b:m.a)]]){
        el('actualProgress').append(node('p',label+' — '+ids.map(id=>participants.get(id).name).join(', ')));
      }
    }
    const displayed=actual?simulation.terminal:fresh ? simulation.terminal : saved;

    for(const [roundIndex,groups] of swissRounds.entries()){
      const round=node('section',undefined,'round');
      round.dataset.round=roundIndex;
      const heading=node('h3','Раунд '+(roundIndex+1));
      heading.tabIndex=-1;
      const flow=node('div',undefined,'round-flow');
      if(roundIndex===3)flow.append(resultGroup(['3:0'],displayed,participants));
      if(roundIndex===4)flow.append(resultGroup(['3:1','3:2'],displayed,participants));
      const matches=simulation.rounds[roundIndex];
      for(const [score,slots] of groups){
        const group=node('div',undefined,'group');
        group.append(node('h4',score));
        const groupMatches=matches?.filter(match=>match.score===score);
        for(let i=0;i<slots;i++){
          const match=groupMatches?.[i];
          const row=node('div',undefined,'match');
          const startsAt=match?.at ? new Date(match.at) : null;
          const score=actual&&results[match?.id]?.scores;
          const middle=node('small',score?score[match.a]+' : '+score[match.b]:startsAt ? localTime.format(startsAt) : 'VS');
          if(startsAt)middle.title=localDateTime.format(startsAt);
          for(const side of ['a','b']){
            if(side==='b')row.append(middle);
            const team=participants.get(match?.[side]);
            if(!team){row.append(node('span','—','team placeholder'));continue;}
            const button=node('button',undefined,'team');
            button.type='button';button.disabled=busy||actual;
            button.dataset.match=match.id;button.dataset.team=team.id;
            button.setAttribute('aria-label','Победитель: '+team.name+' · раунд '+(roundIndex+1));
            button.setAttribute('aria-pressed',String(match.winner===team.id));
            if(match.winner && match.winner!==team.id)button.classList.add('lost');
            button.append(logo(team),node('span',team.name));
            button.onclick=()=>{
              if(busy || actual || match.winner===team.id)return;
              const next=Object.fromEntries(Object.entries(choices).filter(([key])=>Number(key.split('/')[0])<=roundIndex));
              next[match.id]=team.id;
              updateDraft(item,next);
              drawBracket(item,config);
              const buttonAfter=[...grid.querySelectorAll('button')].find(node=>node.dataset.match===match.id && node.dataset.team===team.id);
              if(scroller.scrollWidth>scroller.clientWidth && !matches.some(other=>other.id!==match.id&&!other.winner)){
                const nextRound=grid.querySelector('[data-round="'+(roundIndex+1)+'"]');
                const nextButton=nextRound?.querySelector('button');
                if(nextButton){
                  showRound(nextRound,nextButton);
                  return;
                }
              }
              buttonAfter?.focus({preventScroll:true});
            };
            row.append(button);
          }
          group.append(row);
        }
        flow.append(group);
      }
      if(roundIndex===3)flow.append(resultGroup(['0:3'],displayed,participants));
      if(roundIndex===4)flow.append(resultGroup(['1:3','2:3'],displayed,participants));
      round.append(heading,flow);
      grid.append(round);
    }
  }

  el('actualMode').onclick=()=>{showActual=true;render();};
  el('predictionMode').onclick=()=>{showActual=false;render();};

  for(const roundIndex of swissRounds.keys()){
    const jump=node('button',String(roundIndex+1));
    jump.type='button';
    jump.setAttribute('aria-label','Перейти к раунду '+(roundIndex+1));
    jump.onclick=()=>{
      const round=el('grid').querySelector('[data-round="'+roundIndex+'"]');
      if(round)showRound(round,round.querySelector('h3'));
    };
    el('roundNav').append(jump);
  }

  function render(){
    if(!state)return;
    el('tokens').textContent='Жетоны Major Dropso: '+state.tokens;
    el('openBronzeCase').disabled=busy || caseBusy || !state.entered || state.tokens<1;
    document.querySelectorAll('[data-custom-case]').forEach(button=>{button.disabled=busy||caseBusy||!state.entered||state.tokens<Number(button.dataset.cost)});
    const medal=medals[state.medal],image=el('medal').querySelector('img');
    image.hidden=!medal;
    if(medal && image.getAttribute('src')!==medal.image)image.src=medal.image;
    el('medalName').textContent='Медаль: '+(medal?.name || 'Пока нет');
    const enter=el('enter');enter.hidden=state.entered;enter.disabled=busy || !state.eligible || !state.canEnter;
    el('entryStatus').textContent=state.entered ? 'Пропуск на весь турнир активирован'
      : !state.eligible ? 'Для твоего аккаунта участие недоступно'
      : !state.canEnter ? 'Покупка пропуска сейчас закрыта'
      : 'Баланс: '+state.balance+' монет';
    el('tabs').replaceChildren(...state.stages.map(item=>{
      const tab=node('button',item.label);tab.type='button';
      tab.setAttribute('aria-pressed',String(item.id===stageId));
      tab.onclick=()=>{
        stageId=item.id;el('notice').textContent='';
        el('bracketScroll').scrollLeft=0;
        render();
        el('tabs').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      };
      return tab;
    }));
    const item=activeStage();if(!item)return;
    el('stageTitle').textContent=item.label;
    el('stageInfo').textContent=item.lockAt ? (open(item) ? 'Приём до ' : 'Дедлайн: ') +
      localDateTime.format(new Date(item.lockAt))+' · местное время'+(open(item)?'':' · приём закрыт')
      : 'Сетка появится после подтверждения участников и расписания.';
    drawBracket(item,setup(item));
  }

  async function load(action='',body){
    if(busy)return;
    busy=true;
    el('notice').textContent='';
    render();
    try{
      const res=await fetch('/api/me/major-pickem'+(action?'/'+action:''),action ? {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
      } : {cache:'no-store'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw Error(data.error);
      const firstLoad=!state;state=data;offset=Date.parse(data.now)-Date.now();if(firstLoad){const current=state.stages.find(open);if(current){stageId=current.id;showActual=false;}}
      if(action==='enter')el('notice').textContent='Пропуск куплен. Бронзовая медаль добавлена в профиль.';
    }catch(error){
      el('notice').textContent=errors[error.message] || 'Не удалось выполнить действие. Попробуй ещё раз.';
      if(!state)el('retryPickem').hidden=false;
    }finally{busy=false;render();}
  }
  let caseBusy=false;
  const caseRequests=new Map();
  const prizeText=result=>'Выпало: '+result.name+(result.wear?' ('+result.wear+')':'')+(Number.isSafeInteger(result.price)?' · Стоимость: '+result.price.toLocaleString('ru-RU')+' монет':'')+'. Доступен в инвентаре.';
  async function openCustomCase(c,button){
    if(caseBusy||busy||!state?.entered||state.tokens<c.cost)return;
    caseBusy=true;render();el('bronzeRoulette').hidden=true;const status=el('bronzeCaseStatus');status.textContent='Открываем '+c.name+'…';
    let requestId=caseRequests.get(c.id);if(!requestId){requestId=crypto.randomUUID();caseRequests.set(c.id,requestId)}
    try{
      const response=await fetch('/api/me/major-pickem/cases/'+encodeURIComponent(c.id)+'/custom-open',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId})});
      const result=await response.json();if(!response.ok){if(response.status===409)caseRequests.delete(c.id);throw Error(result.error||'case_unavailable')}
      caseRequests.delete(c.id);state.tokens=result.tokens;render();
      status.textContent='Кейс открывается…';
      const art=button.closest('article')?.querySelector('.bronze-case-art');
      try{await spinBronze(result,art,false)}catch(animationError){el('bronzeRoulette').hidden=true;console.warn('major_case_animation',animationError)}finally{art?.classList.remove('bronze-case-opening')}
      status.textContent=prizeText(result);
    }catch(e){status.textContent=({insufficient_tokens:'Недостаточно жетонов.',case_catalog_incomplete:'Один из призов недоступен. Жетоны не списаны.',case_unavailable:'Кейс недоступен.'})[e.message]||'Не удалось подтвердить открытие. Повторите запрос.'}finally{caseBusy=false;render()}
  }
  async function loadCustomCases(){
    try{const response=await fetch('/api/me/major-pickem/cases');if(!response.ok)return;const data=await response.json();if(!Array.isArray(data.cases))return;
      const grid=document.querySelector('.major-case-grid'),legacy=el('openBronzeCase').closest('article');if(!grid||!legacy)return;
      legacy.hidden=!data.cases.some(c=>c.id==='bronze'&&!c.custom);legacy.style.display=legacy.hidden?'none':'';
      for(const c of data.cases){if(!c.custom)continue;const tile=document.createElement('article'),art=document.createElement('div'),img=document.createElement('img'),title=document.createElement('h3'),description=document.createElement('p'),cost=document.createElement('p'),token=document.createElement('img'),button=document.createElement('button');tile.className='major-case-tile';art.className='bronze-case-art';if(c.image){img.src=c.image;img.alt=c.name;img.loading='lazy';art.append(img)}title.textContent=c.name;description.className='muted';description.textContent='Один случайный скин CS2 в инвентарь.';cost.className='major-shop-cost';token.src='/predict/major-token.webp';token.width=19;token.height=19;token.alt='';const unit= new Intl.PluralRules('ru').select(c.cost);cost.append(token,document.createTextNode(c.cost+' '+(unit==='one'?'жетон':unit==='few'?'жетона':'жетонов')));button.className='primary';button.type='button';button.dataset.customCase=c.id;button.dataset.cost=String(c.cost);button.textContent='Открыть кейс';button.disabled=true;button.onclick=()=>openCustomCase(c,button);tile.append(art,title,description,cost,button);grid.append(tile)}render();
    }catch(e){console.warn('major_cases_load',e)}
  }
  const caseNames=[
    'AK-47 | Оливковый поликамуфляж','Five-SeveN | Небесная голубизна',
    'P250 | Ледяная корка','SG 553 | Корзинные полутона',
    'SCAR-20 | Песчаная сетка','M249 | Ледяная корка',
    'Негев | Кислый виноград','XM1014 | Ирэдзуми',
    'ПП-19 «Бизон» | Карамельное яблоко','MAC-10 | Световой короб',
    'Five-SeveN | Капилляры','CZ75-Auto | Эко'
  ];
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const localBronzeImage=name=>'/predict/major-bronze-skins/'+caseNames.indexOf(name);
  async function preloadBronzeArtwork(artwork,legacy){
    const load=src=>new Promise((resolve,reject)=>{
      const img=new Image();const timer=setTimeout(()=>reject(Error('case_artwork_unavailable')),4500);
      function done(ok){clearTimeout(timer);ok?resolve(src):reject(Error('case_artwork_unavailable'))}
      img.referrerPolicy='no-referrer';img.onload=()=>done(true);img.onerror=()=>done(false);img.src=src;
      if(img.complete&&img.naturalWidth>0)done(true);
    });
    return Promise.all(artwork.map(async p=>({key:p.key,image:await (legacy?load(localBronzeImage(p.name)):Promise.reject()).catch(()=>p.proxy?load(p.proxy).catch(()=>p.image?load(p.image):Promise.reject(Error('case_artwork_unavailable'))):p.image?load(p.image):Promise.reject(Error('case_artwork_unavailable')))})));
  }
  async function spinBronze(result,art=el('openBronzeCase').closest('article')?.querySelector('.bronze-case-art'),legacy=true){
    const roulette=el('bronzeRoulette'),strip=el('bronzeStrip');
    // Never show the case picture as a skin. The only emergency art is a
    // neutral question mark, and the normal reel uses locally stored skins.
    const fallback='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 160 100%22%3E%3Ctext x=%2280%22 y=%2267%22 text-anchor=%22middle%22 font-size=%2254%22 font-family=%22sans-serif%22 font-weight=%22bold%22 fill=%22%23cc9eea%22%3E%3F%3C/text%3E%3C/svg%3E';
    if(art){art.classList.remove('bronze-case-opening');void art.offsetWidth;art.classList.add('bronze-case-opening');}
    roulette.hidden=false;
    if(window.matchMedia?.('(max-width:700px)').matches)roulette.scrollIntoView?.({behavior:'smooth',block:'center'});
    strip.style.transition='none';strip.style.transform='translateX(0)';
    const pool=legacy?caseNames.map(name=>({...(result.catalog||[]).find(p=>p.name===name),name,key:name})):(Array.isArray(result.catalog)&&result.catalog.length?result.catalog:[result]).map((p,i)=>({...p,key:String(i)}));
    const winner=legacy?pool.find(p=>p.name===result.name):pool.find(p=>p.name===result.name&&p.image===result.image);
    const awarded=winner||{name:result.name,image:result.image,key:'winner'};
    if(!winner)pool.push(awarded);
    const total=56,winningSlot=49;
    strip.replaceChildren();
    const slots=[];
    for(let i=0;i<total;i++){
      const item=i===winningSlot?awarded:pool[Math.floor(Math.random()*pool.length)];
      const slot=document.createElement('div');
      slot.className='bronze-slot';
      const img=document.createElement('img');
      img.referrerPolicy='no-referrer';img.src=fallback;
      img.alt='';img.loading='eager';img.decoding='async';
      slot.append(img);
      strip.append(slot);
      slots.push({item,img});
    }
    // Start the reel immediately. Switch all images together only after every
    // real artwork is ready, so a failed CDN image never reveals the winner.
    let finished=false,completeArtwork=false;
    const resetArtwork=()=>{completeArtwork=false;for(const {img} of slots){img.onerror=null;img.src=fallback}};
    const loadAll=preloadBronzeArtwork(pool,legacy).then(artwork=>{
      if(finished||!strip.contains(slots[0].img))return;
      const byName=new Map(artwork.map(p=>[p.key,p.image]));
      completeArtwork=true;
      for(const {item,img} of slots){img.onerror=resetArtwork;img.src=byName.get(item.key)||fallback}
    }).catch(()=>{});
    await Promise.race([loadAll,sleep(1400)]);
    await sleep(60);
    const selected=strip.children[winningSlot];
    const target=selected.offsetLeft+selected.offsetWidth/2-roulette.clientWidth/2;
    const jitter=Math.floor(Math.random()*32)-16;
    void strip.offsetWidth;
    strip.style.transition='transform 5800ms cubic-bezier(.09,.65,.12,1)';
    strip.style.transform='translateX('+(-target+jitter)+'px)';
    await sleep(5900);
    finished=true;
    const won=slots[winningSlot].img;
    if(!completeArtwork&&result.image){
      const actual=Array.isArray(result.catalog)?result.catalog.find(p=>p.name===result.name):null;
      const choices=[legacy&&caseNames.includes(result.name)?localBronzeImage(result.name):null,actual?.proxy,result.image].filter(Boolean);
      let attempt=0;won.onerror=()=>{if(++attempt<choices.length){won.src=choices[attempt];return}won.onerror=null;won.src=fallback};
      won.src=choices[0];
    }
    selected.classList.add('bronze-slot-won');
    if(art)art.classList.remove('bronze-case-opening');
  }
  el('openBronzeCase').onclick=async()=>{
    if(caseBusy||busy||!state?.entered||state.tokens<1)return;
    caseBusy=true;el('openBronzeCase').disabled=true;
    el('bronzeRoulette').hidden=true;
    el('bronzeCaseStatus').textContent='Открываем кейс…';
    const requestId=crypto.randomUUID();
    try{
      const response=await fetch('/api/me/major-pickem/cases/bronze/open',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({requestId})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(result.error||'case_unavailable');
      state.tokens=result.tokens;
      el('tokens').textContent='Жетоны Major Dropso: '+state.tokens;
      el('bronzeCaseStatus').textContent='Кейс открывается…';
      try{await spinBronze(result);}catch(animationError){el('bronzeRoulette').hidden=true;document.querySelector('.bronze-case-art')?.classList.remove('bronze-case-opening');console.warn('major_bronze_animation',animationError);}
      el('bronzeCaseStatus').textContent=prizeText(result);
      el('tokens').textContent='Жетоны Major Dropso: '+state.tokens;
    }catch(error){
      el('bronzeCaseStatus').textContent=({
        insufficient_tokens:'Недостаточно жетонов.',
        entry_required:'Для открытия нужен пропуск Major Pick’em.',
        case_prize_unavailable:'Открытие временно недоступно: проверь наличие скинов.',
        case_catalog_incomplete:'Открытие временно недоступно: каталог призов ещё не заполнен.',
        case_artwork_unavailable:'Не удалось загрузить изображения скинов. Жетон не списан. Попробуй ещё раз.',
      })[error.message]||'Не удалось открыть кейс. Если жетон списан, не повторяй запрос — обратись в поддержку.';
    }finally{caseBusy=false;render();}
  };
  const dialog=el('pickemConfirm');
  function closePass(){
    if(typeof dialog.close==='function')dialog.close();
    else dialog.removeAttribute('open');
    el('enter').focus();
  }
  el('enter').onclick=()=>{
    if(busy || dialog.open)return;
    if(typeof dialog.showModal==='function')dialog.showModal();
    else{dialog.setAttribute('open','');el('cancelPass').focus();}
  };
  el('cancelPass').onclick=closePass;
  el('buyPass').onclick=()=>{closePass();void load('enter',{});};
  el('retryPickem').onclick=()=>{el('retryPickem').hidden=true;void load();};
  el('save').onclick=()=>{
    const item=activeStage(),config=setup(item);
    if(item?.id===4){if(!canSave(item))return;const p=playoffMatches(item,Object.keys(draft(item)).length?draft(item):item.picks||{});if(p&&Object.keys(p.valid).length===7)void load('save',{stage:4,selections:p.valid});return;}
    if(!config || !canSave(item))return;
    const {terminal}=buildSwiss(config.firstRound,config.seeds,draft(item));
    if(Object.keys(terminal).length===16)void load('save',{stage:item.id,selections:terminal});
  };
  el('reset').onclick=()=>{
    const item=activeStage();
    if(!item)return;
    updateDraft(item,{});
    if(item.id===4){updateDraft(item,{'__reset':true});drawPlayoffs(item);return;}
    el('bracketScroll').scrollLeft=0;
    drawBracket(item,setup(item));
    el('grid').querySelector('button')?.focus({preventScroll:true});
  };
  setInterval(()=>{
    if(!open(activeStage()) && !el('save').hidden)render();
  },1000);
  void load();
  void loadCustomCases();
})();`;
