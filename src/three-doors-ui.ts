export function threeDoorsPage(stakes: number[]) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Три двери · Dropso</title><style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:#f8efff;background:radial-gradient(ellipse at top,#35204e,#130d22 48%,#0b0812);font:16px/1.5 system-ui}
main{width:min(940px,100%);margin:auto;padding:24px clamp(12px,4vw,32px) 48px}
nav{display:flex;justify-content:space-between;gap:12px;align-items:center}a{color:#e3bdff}
header{text-align:center;margin:27px 0 20px}h1{margin:0;font-size:clamp(36px,8vw,64px);line-height:1.12;letter-spacing:-.045em}
header p{color:#d3c1e4;margin:14px auto 0;max-width:52ch}
.stage,.controls{border:1px solid #6c4b91;border-radius:20px;background:#1b112ae0}
.stage{padding:clamp(8px,3vw,24px);overflow:hidden}
.doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(5px,3vw,23px)}
.slot{position:relative;min-width:0;aspect-ratio:3/4;max-height:330px;perspective:850px;border:1px solid var(--tone);border-radius:12px;background:radial-gradient(ellipse,#48365c,#100a19 75%);box-shadow:inset 0 0 18px #000a}
.slot:nth-child(1){--tone:#ba77ff;--dark:#3a165b}
.slot:nth-child(2){--tone:#69d6ff;--dark:#10425b}
.slot:nth-child(3){--tone:#ffb573;--dark:#6a2f25}
.panel{font:inherit;color:#fff;background:linear-gradient(140deg,var(--tone),var(--dark) 65%);border:2px solid var(--tone);border-radius:11px;position:absolute;inset:0;width:100%;height:100%;z-index:1;transform-origin:left center;transition:transform .55s ease,filter .2s;cursor:pointer;backface-visibility:hidden;box-shadow:inset 0 0 0 5px var(--dark)}
.panel:before{content:"";position:absolute;inset:9% 12%;border:1px solid #ffffff50;border-radius:8px}
.panel:after{content:"";position:absolute;right:13%;top:57%;width:8%;aspect-ratio:1;background:#fff8;border-radius:50%}
.panel span{position:absolute;left:0;right:0;top:23%;font-size:clamp(18px,4vw,36px);font-weight:800}
.panel:disabled{cursor:default}.panel:enabled:hover{filter:brightness(1.25)}
.panel:focus-visible,select:focus-visible,#start:focus-visible{outline:3px solid white;outline-offset:2px}
.slot.selected{outline:3px solid #f7df8f;outline-offset:2px}
.slot.open .panel{transform:rotateY(-105deg);pointer-events:none}
.inside{position:absolute;inset:0;display:grid;place-content:center;text-align:center;justify-items:center;padding:4px;gap:5px;color:#e3cfee;font-size:clamp(10px,2vw,15px);overflow-wrap:anywhere}
.inside img{width:100%;max-width:170px;max-height:110px;object-fit:contain}.inside img[hidden]{display:none}
.slot.prize{background:radial-gradient(ellipse,#72521f,#211329);box-shadow:0 0 20px #eebc4866}
#instructions{text-align:center;margin:14px 4px 0;min-height:1.5em}
.controls{margin-top:14px;padding:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px}
select,#start{font:inherit;color:#fff;border:1px solid #9562c1;border-radius:10px;padding:9px 12px;background:#321d4b}
#start{background:#7639b8;font-weight:750;cursor:pointer}#start:disabled{opacity:.6;cursor:default}
#terms,#notice{flex-basis:100%;margin:0;text-align:center;color:#dac7eb;font-size:14px}
#notice:empty{display:none}#notice{color:#ffbdc9}
@media(prefers-reduced-motion:reduce){.panel{transition:none}}
/* Neon arcade theme, scoped to this game; state classes and event handlers are unchanged. */
body[data-three-doors-player]{background:radial-gradient(ellipse at 2% 91%,#64139444,transparent 30%),radial-gradient(ellipse at 98% 4%,#64139444,transparent 35%),#10071f!important;color:#fcf4ff}
body[data-three-doors-player] main:has(.doors),body[data-three-doors-player][data-ds-shared-header] main:has(.doors){position:relative;isolation:isolate;width:100%!important;max-width:1680px!important;margin-inline:auto!important;padding:clamp(14px,2.4vw,36px) clamp(12px,2.4vw,36px) 36px!important}
body[data-three-doors-player] main:before,body[data-three-doors-player] main:after{content:'';position:absolute;z-index:-1;pointer-events:none;width:36%;height:2px;background:linear-gradient(90deg,transparent,#b83ef4 50%,#f3beff 72%,transparent);box-shadow:0 0 20px 4px #a426e880;transform:rotate(-23deg)}body[data-three-doors-player] main:before{right:1%;top:10%}body[data-three-doors-player] main:after{left:0;bottom:8%;transform:rotate(22deg)}
body[data-three-doors-player] main>nav{min-height:44px;align-items:center}body[data-three-doors-player] #balance{margin-left:auto;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;min-height:40px;padding:8px 16px;border:1px solid #b761e7;border-radius:999px;background:#1a102f;box-shadow:0 0 9px #a43ae04d,inset 0 0 5px #bf67f33b;color:#ffe8a4;font-weight:800;font-size:14px}body[data-three-doors-player] #balance:before{content:'◉';color:#ffdc68;font-size:20px;line-height:1}
body[data-three-doors-player] .doors-heading{margin:0 0 22px;text-align:center}body[data-three-doors-player] .doors-heading h1{display:inline-flex;align-items:center;gap:clamp(8px,2vw,24px);font-size:clamp(35px,5.8vw,78px);font-style:italic;line-height:1.04;font-weight:950;letter-spacing:-.03em;color:#fff;text-shadow:0 2px 0 #c87bff,0 0 17px #b33af6}body[data-three-doors-player] .doors-heading h1:before,body[data-three-doors-player] .doors-heading h1:after{content:'';display:block;flex:none;width:clamp(25px,4.5vw,62px);height:clamp(40px,6.5vw,90px);background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 70 100'%3E%3Cpath d='M64 96Q18 79 20 9' fill='none' stroke='%23ae42f5' stroke-width='3' stroke-linecap='round'/%3E%3Cg fill='%23b14cff'%3E%3Cpath d='M23 18Q4 19 8 0Q24 4 23 18M23 29Q41 14 29 5Q15 16 23 29M24 42Q3 45 4 23Q24 24 24 42M27 52Q47 37 37 25Q24 36 27 52M32 65Q9 72 8 49Q30 49 32 65M40 77Q57 61 46 48Q34 61 40 77M51 88Q25 94 18 73Q39 70 51 88'/%3E%3C/g%3E%3C/svg%3E") center/contain no-repeat;filter:drop-shadow(0 0 6px #b93fff)}body[data-three-doors-player] .doors-heading h1:after{transform:scaleX(-1)}body[data-three-doors-player] .doors-crown{display:block;color:#ffdd75;font-size:35px;font-weight:800;line-height:1;text-shadow:0 0 13px #f1a634aa}body[data-three-doors-player] .doors-heading p{max-width:760px;margin:9px auto 0;color:#f1e7fc;font-size:clamp(14px,1.35vw,19px);line-height:1.45}
body[data-three-doors-player] :is(.stage,.controls){border:1px solid #c06cf7;border-radius:24px;background:radial-gradient(ellipse at 50% 50%,#33105c55,transparent 85%),#1a0b32c0;box-shadow:inset 0 0 8px #8d32be70,inset 0 1px 5px #dc9dff55,0 0 14px #9f36de55}body[data-three-doors-player] .stage{padding:clamp(22px,3vw,34px) clamp(14px,3vw,40px) 22px}body[data-three-doors-player] .doors{gap:clamp(12px,4vw,70px);justify-items:center;align-items:end;padding-bottom:20px}
body[data-three-doors-player] .slot{width:min(100%,274px);aspect-ratio:4/5;max-height:none;isolation:isolate;border:2px solid var(--tone);border-radius:clamp(10px,1.8vw,23px) clamp(10px,1.8vw,23px) 0 0;background:radial-gradient(ellipse at 50% 45%,var(--dark),#0d081c 80%);box-shadow:0 0 17px var(--glow),inset 0 0 0 6px var(--dark),inset 0 0 0 8px var(--tone);perspective:850px}
body[data-three-doors-player] .slot:nth-child(1){--tone:#d198ff;--dark:#39115d;--glow:#b02df6aa;--light:#8424da}body[data-three-doors-player] .slot:nth-child(2){--tone:#6de9ff;--dark:#063c59;--glow:#16ccffaa;--light:#0095c8}body[data-three-doors-player] .slot:nth-child(3){--tone:#ffcf77;--dark:#69320b;--glow:#ff9b24aa;--light:#d97511}
body[data-three-doors-player] .slot:after{content:'';position:absolute;z-index:-1;bottom:-13px;left:-15%;width:130%;height:25px;border:2px solid var(--tone);border-radius:50%;background:var(--dark);box-shadow:0 0 14px var(--glow),inset 0 0 14px var(--glow);pointer-events:none}
body[data-three-doors-player] .slot>.panel{inset:5% 7% 3%;width:86%;height:92%;border:2px solid var(--tone);border-radius:clamp(7px,1vw,12px);background:linear-gradient(145deg,var(--light) 0%,var(--dark) 39%,var(--dark) 65%,var(--light) 100%);box-shadow:0 0 0 3px #10071f,0 0 9px var(--glow),inset 0 0 17px var(--glow);opacity:1!important;transition:transform .55s ease,filter .2s}
body[data-three-doors-player] .slot>.panel:before{inset:0;border:0;border-radius:inherit;background:linear-gradient(144deg,transparent 15%,#ffffff66 15.5%,transparent 16.5%,transparent 69%,#ffffff38 70%,transparent 72%),linear-gradient(152deg,transparent 82%,#ffffff44 83%,transparent 84%);pointer-events:none}body[data-three-doors-player] .slot>.panel:after{right:7%;top:52%;width:10%;min-width:9px;max-width:24px;aspect-ratio:1;border:1px solid #fff9;border-radius:50%;background:radial-gradient(circle at 30% 22%,#fff,var(--tone) 27%,var(--dark) 74%);box-shadow:0 2px 6px #000b,0 0 6px var(--glow);pointer-events:none}
body[data-three-doors-player] .slot>.panel span{top:22%;font-size:clamp(27px,5.6vw,76px);line-height:1.2;font-style:italic;font-weight:950;text-shadow:0 2px 0 var(--tone),0 0 10px var(--glow)}body[data-three-doors-player] .door-hinge{position:absolute;left:-5px;top:15%;width:5px;height:12%;border-radius:3px;background:linear-gradient(90deg,#ffffff88,var(--tone),var(--dark));box-shadow:0 1px 4px #000;pointer-events:none}body[data-three-doors-player] .door-hinge:last-child{top:auto;bottom:12%}
body[data-three-doors-player] .slot.selected{outline:2px solid #ffe6a0;outline-offset:5px}body[data-three-doors-player] .slot.open>.panel{transform:rotateY(-105deg);pointer-events:none}body[data-three-doors-player] .slot.prize{background:radial-gradient(ellipse,#72521f,#211329);box-shadow:0 0 20px #eebc4888}body[data-three-doors-player] .inside{padding:10%;font-size:clamp(12px,1.6vw,20px);color:#fff;font-weight:750;line-height:1.25}body[data-three-doors-player] .inside img{max-width:100%;max-height:150px;object-fit:contain;filter:drop-shadow(0 5px 7px #0009)}
body[data-three-doors-player] #instructions{display:flex;align-items:center;justify-content:center;gap:clamp(8px,2vw,24px);margin:18px 0 0;color:#f6eeff;font-size:clamp(15px,1.45vw,22px);line-height:1.4}body[data-three-doors-player] #instructions:before,body[data-three-doors-player] #instructions:after{content:'';height:1px;flex:0 1 160px;background:linear-gradient(90deg,transparent,#d064fe)}body[data-three-doors-player] #instructions:after{transform:scaleX(-1)}
body[data-three-doors-player] .controls{padding:clamp(17px,2vw,28px);margin-top:20px;gap:13px 20px;position:relative;overflow:hidden}body[data-three-doors-player] .controls label{font-size:18px;font-weight:800;color:#fff}body[data-three-doors-player] #stake{min-height:52px;min-width:170px;padding:10px 15px;border-color:#c06de9;border-radius:16px;background:#211039;color:white;font-size:18px;font-weight:700;color-scheme:dark}body[data-three-doors-player] #start{min-height:52px;min-width:250px;padding:12px 19px;font-size:19px;font-weight:850;border:1px solid #efb6ff;border-radius:20px;background:linear-gradient(180deg,#ae30ed,#8616d5 58%,#6f11bd);box-shadow:inset 0 1px 7px #f8d3ff91,0 0 14px #b437f0b0}body[data-three-doors-player] #start:before{content:'▷ ';font-size:23px}body[data-three-doors-player] #start:enabled:hover{background:linear-gradient(180deg,#c758ff,#8a1be3)}body[data-three-doors-player] #start:disabled{opacity:.55}body[data-three-doors-player] #terms{font-size:15px;line-height:1.45;color:#e9ddf6}body[data-three-doors-player] #notice{color:#ffbdc9}
@media(max-width:620px){body[data-three-doors-player] main:has(.doors){padding:12px!important}body[data-three-doors-player] .doors-heading{margin-top:12px}body[data-three-doors-player] .doors-crown{font-size:27px}body[data-three-doors-player] .doors-heading h1{font-size:34px}body[data-three-doors-player] .stage{padding:18px 12px;border-radius:18px}body[data-three-doors-player] .doors{gap:12px;padding-bottom:12px}body[data-three-doors-player] .slot{border-width:1px;box-shadow:0 0 8px var(--glow),inset 0 0 0 3px var(--dark)}body[data-three-doors-player] .slot:after{height:13px;bottom:-7px}body[data-three-doors-player] .slot>.panel{border-width:1px;box-shadow:0 0 0 1px #10071f,0 0 6px var(--glow)}body[data-three-doors-player] .door-hinge{width:3px;left:-3px}body[data-three-doors-player] .inside{font-size:11px;padding:5px}body[data-three-doors-player] .inside img{max-height:55px}body[data-three-doors-player] .controls{gap:10px;border-radius:18px}body[data-three-doors-player] #stake{flex:1;min-width:0;font-size:16px}body[data-three-doors-player] #start{flex:0 0 100%;min-width:0;font-size:17px}body[data-three-doors-player] #instructions:before,body[data-three-doors-player] #instructions:after{flex-basis:28px}}
@media(prefers-reduced-motion:reduce){body[data-three-doors-player] .slot>.panel{transition:none!important}}
</style></head><body data-three-doors-player><main>
<nav><a href="/account">← Главная</a><span id="balance">Баланс: —</span></nav>
<header class="doors-heading"><span class="doors-crown" aria-hidden="true">♛</span><h1>Три двери</h1><p>За одной дверью скин. Выбери дверь, дождись, когда откроется пустая, и реши, оставить выбор или поменять его.</p></header>
<section class="stage" aria-label="Игровое поле">
  <div class="doors">${[1, 2, 3].map((n) => `<div class="slot"><div class="inside"><img alt="" hidden><span></span></div><button class="panel" type="button" data-door="${n}" aria-label="Дверь ${n}" disabled><span>${n}</span><i class="door-hinge" aria-hidden="true"></i><i class="door-hinge" aria-hidden="true"></i></button></div>`).join('')}</div>
  <p id="instructions" role="status">Загружаем игру…</p>
</section>
<div class="controls">
  <label for="stake">Вход</label><select id="stake" disabled>${stakes.map((s) => `<option value="${s}">${s} монет</option>`).join('')}</select>
  <button id="start" type="button" disabled>Начать попытку</button>
  <p id="terms"></p><p id="notice" role="alert"></p>
</div>
</main><script src="/games/three-doors.js" defer></script></body></html>`;
}

export const threeDoorsScript = String.raw`(() => {
  const stake = document.getElementById('stake');
  const start = document.getElementById('start');
  const notice = document.getElementById('notice');
  const instructions = document.getElementById('instructions');
  const doors = [...document.querySelectorAll('[data-door]')];
  const terms = document.getElementById('terms');
  const errors = {
    authentication_required: 'Войди через Twitch, чтобы сыграть.',
    user_unavailable: 'Для твоего аккаунта игра недоступна.',
    insufficient_coins: 'На балансе не хватает монет.',
    prize_unavailable: 'Сейчас для этой ставки нет скина. Выбери другую сумму.',
    cooldown: 'Время следующей попытки ещё не наступило.',
    invalid_attempt: 'Состояние игры изменилось. Обновили поле.',
    attempt_in_progress: 'Сначала закончи текущую попытку.',
    game_unavailable: 'Игра временно недоступна. Попробуй ещё раз.'
  };
  let state, busy = false, clockOffset = 0;
  let pendingStart;

  function render() {
    const a = state?.attempt;
    const finished = Boolean(a?.finalDoor);
    const active = a && !finished;
    const rest = a ? Math.max(0, Math.ceil((Date.parse(a.nextAt) - Date.now() - clockOffset) / 1000)) : 0;
    const cost = Number(stake.value);
    const pass = state?.promoStakes?.[cost] > 0;
    for (const option of stake.options) {
      const count = state?.promoStakes?.[option.value] || 0;
      option.textContent = option.value + ' монет' + (count ? ' · пропуск: '+count : '');
    }
    start.textContent = pass ? 'Играть по пропуску' : 'Начать попытку';
    const target = cost * 13 / 10;
    terms.textContent = a && (!finished || rest)
      ? 'Скин за ' + a.prize.price + ' монет · продажа из инвентаря за ' + a.prize.sale + ' монет'
      : 'Цель — ' + target + ' монет. Из магазина подбирается скин с ближайшей ценой.';
    document.getElementById('balance').textContent = 'Баланс: ' + (state ? state.balance + ' монет' : '—');
    stake.disabled = start.disabled = !state?.canPlay || busy || Boolean(active) || rest > 0;
    if (!state) instructions.textContent = busy ? 'Загружаем игру…' : 'Не удалось загрузить поле.';
    else if (finished) {
      const mins = Math.floor(rest / 60);
      const secs = String(rest % 60).padStart(2, '0');
      instructions.textContent = (a.won ? 'Победа! Скин в инвентаре.' : 'За выбранной дверью пусто.') +
        (rest ? ' Следующая попытка через ' + mins + ':' + secs + '.' : ' Можно начать новую попытку.');
    } else if (!state.canPlay) instructions.textContent = 'Для твоего аккаунта игра недоступна.';
    else if (!a) instructions.textContent = 'Выбери стоимость входа.';
    else if (!a.firstDoor) instructions.textContent = 'Скин за одной из дверей. Выбери дверь.';
    else instructions.textContent = 'Одна дверь пустая. Нажми свою дверь, чтобы остаться, или выбери другую.';

    for (const button of doors) {
      const door = Number(button.dataset.door);
      const slot = button.parentElement;
      const open = finished || a?.emptyDoor === door;
      const prize = finished && a.prizeDoor === door;
      const selected = finished ? a.finalDoor === door : a?.firstDoor === door;
      slot.classList.toggle('open', open);
      slot.classList.toggle('selected', selected);
      slot.classList.toggle('prize', prize);
      button.disabled = !state?.canPlay || busy || !active || open;
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', 'Дверь ' + door + (open ? (prize ? ', скин' : ', пусто') : selected ? ', твой выбор' : ''));
      const inside = slot.querySelector('.inside');
      inside.setAttribute('aria-hidden', String(!open));
      inside.querySelector('span').textContent = prize ? [a.prize.name, a.prize.wear].filter(Boolean).join(' · ') : open ? 'Пусто' : '';
      const img = inside.querySelector('img');
      img.hidden = !prize || !a.prize.image;
      if (!img.hidden && img.getAttribute('src') !== a.prize.image) img.src = a.prize.image;
      if (img.hidden && img.hasAttribute('src')) img.removeAttribute('src');
    }
  }

  async function request(action, body) {
    const res = await fetch('/api/me/three-doors' + (action ? '/' + action : ''), body ? {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
    } : {cache: 'no-store'});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || (res.status === 401 ? 'authentication_required' : 'game_unavailable'));
    clockOffset = Date.parse(data.serverNow) - Date.now();
    state = data;
  }

  async function act(action, body) {
    if (busy) return;
    busy = true;
    notice.textContent = '';
    render();
    try {
      await request(action, body);
      if (action === 'start') pendingStart = undefined;
    } catch (error) {
      if (['invalid_attempt','attempt_in_progress','cooldown'].includes(error.message)) {
        try { await request(); } catch {}
      }
      notice.textContent = errors[error.message] || errors.game_unavailable;
    } finally {
      busy = false;
      render();
    }
  }

  stake.addEventListener('change', render);
  start.addEventListener('click', () => {
    const cost = Number(stake.value);
    if (pendingStart?.stake !== cost) pendingStart = {stake: cost, id: crypto.randomUUID()};
    void act('start', pendingStart);
  });
  for (const button of doors) button.addEventListener('click', () => {
    const attempt = state?.attempt;
    if (attempt && !attempt.finalDoor) {
      void act(attempt.firstDoor ? 'finish' : 'pick', {id: attempt.id, door: Number(button.dataset.door)});
    }
  });
  window.addEventListener('pageshow', (event) => { if (event.persisted) void act(); });
  setInterval(() => { if (state?.attempt?.finalDoor) render(); }, 1000);
  void act();
})();`;
