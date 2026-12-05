import { brandLogoUrl } from './site-branding.js';

export const pickPage = `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Pick · Dropso</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;color:#f8efff;background:radial-gradient(ellipse at top,#382050,#130d22 51%,#0b0812);font:16px/1.5 system-ui}
main{width:min(1040px,100%);margin:auto;padding:24px clamp(12px,4vw,38px) 56px}nav{display:flex;justify-content:space-between;gap:12px}a{color:#e3bdff}
header{text-align:center;margin:28px 0 20px}h1{margin:0;font-size:clamp(44px,10vw,84px);line-height:1;letter-spacing:-.045em}header p{color:#d3c1e4}
.board{border:1px solid #6c4b91;border-radius:20px;background:#1b112ae0;padding:clamp(8px,3vw,24px)}.cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(4px,1.7vw,16px)}
.card{min-width:0;aspect-ratio:3/4;position:relative;padding:0;border:0;border-radius:10px;background:none;perspective:850px;color:inherit;font:inherit;cursor:pointer}.card:disabled{cursor:default}
.card:focus-visible,#start:focus-visible{outline:3px solid #fff;outline-offset:3px}
.flip{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .55s cubic-bezier(.25,.7,.3,1);transition-delay:var(--reveal-delay,0ms)}
.face{position:absolute;inset:0;border:1px solid #a766e2;border-radius:clamp(5px,1.4vw,12px);backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.back{display:grid;place-items:center;background:repeating-linear-gradient(135deg,#ce90ff12 0 1px,transparent 1px 9px),radial-gradient(ellipse,#643a8f,#241639 75%)}
.back:before{content:"";position:absolute;inset:7%;border:1px solid #ca9aff79;border-radius:inherit}.back img{width:58%;max-width:86px;filter:drop-shadow(0 2px 12px #c262ff80)}
.card:enabled:hover .back{border-color:#ecd6ff;box-shadow:0 0 16px #a45cea88}.front{transform:rotateY(180deg);display:grid;align-content:center;justify-items:center;gap:4px;background:radial-gradient(ellipse,#513570,#211430);padding:4%;overflow-wrap:anywhere}
.front img{width:100%;height:clamp(30px,8vw,97px);object-fit:contain}.name{font-size:clamp(8px,1.5vw,14px);line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.price{font-size:clamp(10px,1.8vw,16px);font-weight:800;color:#f5dba0}
.card.revealed .flip{transform:rotateY(180deg)}.card.chosen .front{border-color:#ffd57a;background:radial-gradient(ellipse,#695022,#302143);box-shadow:0 0 13px #ffd57a80}
#instructions,#notice{text-align:center}#instructions{margin:16px 0 0;min-height:1.5em}#notice{color:#ffb7ca}#notice:empty{display:none}
.controls{text-align:center;margin:18px 0}#start{font:inherit;font-weight:750;color:#fff;background:#7841b8;border:1px solid #a677df;border-radius:10px;padding:10px 18px;cursor:pointer}#start:disabled{opacity:.6;cursor:default}
.prize-preview{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(4px,1vw,9px);width:min(100%,540px);padding:0;margin:14px auto 0;list-style:none}
.prize-preview:empty{display:none}
.prize-preview li{display:grid;align-content:start;justify-items:center;min-width:0;gap:4px;padding:5px;border:1px solid #6c4b917a;border-radius:9px;background:#261836;color:#efe1fc}
.prize-preview img,.prize-preview .no-photo{width:100%;height:clamp(25px,7vw,48px);object-fit:contain}
.prize-preview span:last-child{font-size:clamp(9px,1.5vw,12px);line-height:1.15;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
@media(prefers-reduced-motion:reduce){.flip{transition:none}}
/* PICK arcade: the original flip controls and price data stay intact. */
body[data-pick-player]{background:radial-gradient(ellipse at 2% 91%,#64139444,transparent 30%),radial-gradient(ellipse at 98% 4%,#64139444,transparent 35%),#10071f!important;color:#fcf4ff}
body[data-pick-player] main:has(.cards),body[data-pick-player][data-ds-shared-header] main:has(.cards){position:relative;isolation:isolate;width:100%!important;max-width:1680px!important;margin-inline:auto!important;padding:clamp(14px,2.4vw,36px) clamp(12px,2.4vw,36px) 36px!important}
body[data-pick-player] main:before,body[data-pick-player] main:after{content:'';position:absolute;z-index:-1;pointer-events:none;width:38%;height:2px;background:linear-gradient(90deg,transparent 0%,#b83ef4 50%,#f3beff 72%,transparent);box-shadow:0 0 20px 4px #a426e880;transform:rotate(-23deg)}body[data-pick-player] main:before{right:1%;top:10%}body[data-pick-player] main:after{left:0;bottom:8%;transform:rotate(22deg)}
body[data-pick-player] main>nav{position:relative;min-height:44px;align-items:center;justify-content:space-between}body[data-pick-player] #balance{margin-left:auto;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;min-height:40px;padding:8px 16px;border:1px solid #b761e7;border-radius:999px;background:#1a102f;box-shadow:0 0 9px #a43ae04d,inset 0 0 5px #bf67f33b;color:#ffe8a4;font-weight:800;font-size:14px}body[data-pick-player] #balance:before{content:'◉';color:#ffdc68;font-size:20px;line-height:1}
body[data-pick-player] .pick-heading{margin:0 0 20px;text-align:center;position:relative}body[data-pick-player] .pick-heading h1{position:relative;display:inline-flex;align-items:center;gap:clamp(4px,1vw,18px);font-size:clamp(48px,6.4vw,91px);line-height:1;font-style:italic;letter-spacing:-.03em;font-weight:950;color:#fff;text-shadow:0 2px 0 #c87bff,0 0 17px #b33af6}body[data-pick-player] .pick-heading h1:before,body[data-pick-player] .pick-heading h1:after{content:'';display:block;width:clamp(30px,5vw,70px);height:clamp(52px,6.5vw,100px);background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 70 100'%3E%3Cpath d='M64 96Q18 79 20 9' fill='none' stroke='%23ae42f5' stroke-width='3' stroke-linecap='round'/%3E%3Cg fill='%23b14cff'%3E%3Cpath d='M23 18Q4 19 8 0Q24 4 23 18M23 29Q41 14 29 5Q15 16 23 29M24 42Q3 45 4 23Q24 24 24 42M27 52Q47 37 37 25Q24 36 27 52M32 65Q9 72 8 49Q30 49 32 65M40 77Q57 61 46 48Q34 61 40 77M51 88Q25 94 18 73Q39 70 51 88'/%3E%3C/g%3E%3C/svg%3E") center/contain no-repeat;filter:drop-shadow(0 0 6px #b93fff)}body[data-pick-player] .pick-heading h1:after{transform:scaleX(-1)}body[data-pick-player] .pick-crown{display:block;color:#ffdd75;font-size:36px;font-weight:800;line-height:1;text-shadow:0 0 13px #f1a634aa}body[data-pick-player] .pick-heading p{color:#f1e7fc;font-size:clamp(14px,1.35vw,19px);margin:7px 0 0;line-height:1.45}
body[data-pick-player] .board{padding:clamp(12px,2vw,30px);border:1px solid #b254f0;border-radius:25px;background:radial-gradient(ellipse at 50% 50%,#33105c55,transparent 85%),#1a0b32c0;box-shadow:inset 0 0 8px #8d32be70,0 0 14px #9f36de35}body[data-pick-player] .cards{gap:clamp(9px,1.5vw,23px)}body[data-pick-player] .card{aspect-ratio:5/6;border-radius:clamp(12px,1.6vw,23px);opacity:1!important;transition:filter .15s,transform .15s}body[data-pick-player] .card:enabled:hover{transform:translateY(-3px);filter:brightness(1.13)}
body[data-pick-player] .face{border-radius:inherit;border:1px solid #d487ff;box-shadow:inset 0 0 7px #e4a2ff95,inset 0 0 16px #9e27ee8c,0 0 14px #bd43ffb0}body[data-pick-player] .flip{border-radius:inherit}body[data-pick-player] .back{isolation:isolate;background:radial-gradient(ellipse at 11% 1%,#cb39fd70,transparent 38%),radial-gradient(ellipse at 93% 100%,#b32efc66,transparent 38%),radial-gradient(ellipse at 55% 52%,#35205a,#180b32 74%);overflow:hidden}
body[data-pick-player] .back:before{inset:5%;border:1px solid #b24df289;box-shadow:inset 0 0 15px #ae41f340;border-radius:inherit;pointer-events:none}body[data-pick-player] .back:after{content:'';position:absolute;z-index:-1;inset:0;pointer-events:none;background:radial-gradient(ellipse at 25% 0%,transparent 40%,#ad3ff322 44%,transparent 48%),linear-gradient(146deg,transparent 14%,#cc5bff8c 15%,#7d20bf22 17%,transparent 19%),linear-gradient(146deg,transparent 66%,#b53de91f 67%,transparent 70%,#d05cff5c 86%,transparent 88%);opacity:.85}body[data-pick-player] .back img{width:53%;max-width:124px;filter:drop-shadow(0 0 15px #db5bffb0)}
body[data-pick-player] .front{background:radial-gradient(ellipse at 50% 40%,#492477,#221037);padding:7%;gap:8px}body[data-pick-player] .front img{height:clamp(44px,9vw,135px);object-fit:contain}body[data-pick-player] .front .name{font-size:clamp(12px,1.3vw,18px);font-weight:750}body[data-pick-player] .front .price{font-size:clamp(13px,1.3vw,18px)}body[data-pick-player] .card.chosen .front{border:2px solid #ffe08c;background:radial-gradient(ellipse,#665025,#291844);box-shadow:inset 0 0 16px #ffd8795e,0 0 16px #ffd8799c}
body[data-pick-player] #instructions{display:flex;align-items:center;justify-content:center;gap:clamp(8px,2vw,28px);margin:13px 0 0;font-size:clamp(16px,1.5vw,22px);color:#f6eeff}body[data-pick-player] #instructions:before,body[data-pick-player] #instructions:after{content:'';height:1px;flex:0 1 270px;background:linear-gradient(90deg,transparent,#bc57f4)}body[data-pick-player] #instructions:after{transform:scaleX(-1)}
body[data-pick-player] .controls{margin:15px 0 0}body[data-pick-player] #start{min-height:54px;width:min(100%,460px);padding:12px 18px;font-size:clamp(15px,1.4vw,19px);font-weight:850;border:1px solid #f1b3ff;border-radius:20px;background:linear-gradient(180deg,#ae30ed,#8616d5 58%,#6f11bd);box-shadow:inset 0 1px 7px #f8d3ff91,0 0 14px #b437f0b0}body[data-pick-player] #start:before{content:'◉ ';color:#ffe7a0}body[data-pick-player] #start:enabled:hover{background:linear-gradient(180deg,#c758ff,#8a1be3)}body[data-pick-player] #start:disabled{opacity:.55}
body[data-pick-player] .prize-preview{width:min(100%,900px);gap:clamp(8px,1.5vw,18px);margin-top:20px}body[data-pick-player] .prize-preview li{padding:10px 8px 12px;border:1px solid #c06bf5;border-radius:16px;background:radial-gradient(ellipse at 50% 0,#45215e,#1c102f 75%);box-shadow:0 0 7px #a43cf44d,inset 0 0 6px #b45df333}body[data-pick-player] .prize-preview img,body[data-pick-player] .prize-preview .no-photo{height:clamp(35px,5vw,70px)}body[data-pick-player] .prize-preview span:last-child{font-size:clamp(11px,1.1vw,15px);line-height:1.3;color:#faf3ff;font-weight:650;text-align:center;-webkit-line-clamp:3}
@media(max-width:620px){body[data-pick-player] main:has(.cards){padding:12px!important}body[data-pick-player] .pick-heading{margin-top:12px}body[data-pick-player] .board{border-radius:18px;padding:13px}body[data-pick-player] .cards{grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}body[data-pick-player] .card{grid-column:span 2;aspect-ratio:5/6}body[data-pick-player] .card:nth-child(4){grid-column:2/span 2}body[data-pick-player] .card:nth-child(5){grid-column:4/span 2}body[data-pick-player] .front img{height:46px}body[data-pick-player] .front .name{font-size:12px}body[data-pick-player] .prize-preview{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}body[data-pick-player] .prize-preview li{padding:8px}body[data-pick-player] .prize-preview span:last-child{font-size:12px}body[data-pick-player] #instructions:before,body[data-pick-player] #instructions:after{flex-basis:45px}body[data-pick-player] #start{min-height:48px}body[data-pick-player] .pick-crown{font-size:28px}}
@media(prefers-reduced-motion:reduce){body[data-pick-player] .card{transition:none;transform:none!important}}
</style></head><body data-pick-player><main>
<nav><a href="/account">← Главная</a><span id="balance">Баланс: —</span></nav>
<header class="pick-heading"><span class="pick-crown" aria-hidden="true">♛</span><h1>Pick</h1><p>Выбери одну из пяти карт. Скин с неё сразу отправится в инвентарь.</p></header>
<section class="board" aria-label="Пять карт">
<div class="cards">${Array.from({length: 5}, (_, i) => `<button class="card" type="button" data-card="${i + 1}" aria-label="Карта ${i + 1}" disabled><span class="flip"><span class="face back"><img src="${brandLogoUrl}" alt=""></span><span class="face front" aria-hidden="true"><img alt="" hidden><span class="name"></span><span class="price"></span></span></span></button>`).join('')}</div>
</section>
<p id="instructions" role="status">Загружаем карты…</p>
<div class="controls"><button type="button" id="start" disabled>Раздать карты за 50 монет</button><ul id="prizePreview" class="prize-preview" aria-label="Возможные скины"></ul><p id="notice" role="alert"></p></div>
</main><script src="/games/pick.js" defer></script></body></html>`;

export const pickScript = String.raw`(() => {
  const cards = [...document.querySelectorAll('[data-card]')];
  const instructions = document.getElementById('instructions');
  const notice = document.getElementById('notice');
  const start = document.getElementById('start');
  const prizePreview = document.getElementById('prizePreview');
  const errors = {
    insufficient_coins: 'Недостаточно монет для оплаты входа в Pick.',
    quote_changed: 'Набор призов изменился. Проверь новые цены перед входом.',
    prize_unavailable: 'Сейчас для раскладки не хватает скинов.',
    invalid_attempt: 'Карты уже изменились. Обновили поле.',
    attempt_in_progress: 'Сначала выбери карту в текущей раздаче.',
    user_unavailable: 'Для твоего аккаунта игра недоступна.'
  };
  let state, prices, pendingId, animate = false, busy = false;
  let unlockAt = 0;

  function render() {
    const attempt = state?.attempt;
    const active = attempt && !attempt.chosen;
    const winning = attempt?.cards?.[attempt.chosen - 1];
    document.getElementById('balance').textContent = 'Баланс: ' + (state ? state.balance + ' монет' : '—');
    const promo = Math.max(0, Number(state?.promoBalance) || 0);
    const covered = Math.min(promo,50);
    const cost = 50-covered;
    start.textContent = cost===0 ? 'Раздать карты по промокоду'
      : covered ? 'Раздать карты · доплата '+cost+' монет' : 'Раздать карты за 50 монет';
    start.disabled = !state?.canPlay || !prices || busy || Boolean(active) || Date.now() < unlockAt;
    instructions.textContent = !state ? (busy ? 'Загружаем карты…' : 'Не удалось загрузить карты.') :
      winning ? 'Твой скин — ' + winning.name + ' · ' + winning.price + ' монет.' :
      active ? 'Выбери одну карту.' : !prices ? 'Раскладка временно недоступна.' : promo ? 'Баланс для Pick: '+promo+' монет. Вход стоит 50 монет.' : 'Вход стоит 50 монет.';
    let revealOrder = 0;
    for (const button of cards) {
      const position = Number(button.dataset.card);
      const item = attempt?.cards?.[position - 1];
      const chosen = attempt?.chosen === position;
      button.style.setProperty('--reveal-delay', animate && item && !chosen ? (440 + revealOrder++ * 95) + 'ms' : '0ms');
      button.disabled = !state?.canPlay || !active || busy;
      button.classList.toggle('revealed', Boolean(item));
      button.classList.toggle('chosen', chosen);
      button.setAttribute('aria-label', 'Карта ' + position + (item ? ', ' + item.name + ', ' + item.price + ' монет' : ''));
      const img = button.querySelector('.front img');
      img.hidden = !item?.image;
      if (item?.image && img.getAttribute('src') !== item.image) img.src = item.image;
      if (!item?.image) img.removeAttribute('src');
      button.querySelector('.name').textContent = item ? [item.name, item.wear].filter(Boolean).join(' · ') : '';
      button.querySelector('.price').textContent = item ? item.price + ' мон.' : '';
    }
  }

  async function request(action, body) {
    const response = await fetch('/api/me/pick' + (action ? '/' + action : ''), body ? {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
    } : {cache:'no-store'});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'game_unavailable');
    state = data;
    if (Array.isArray(data.preview) || !action) {
      prizePreview.replaceChildren(...(data.preview || []).map(item => {
        const tile = document.createElement('li');
        const art = document.createElement(item.image ? 'img' : 'span');
        if (item.image) {
          art.src = item.image;
          art.alt = '';
          art.decoding = 'async';
        } else art.className = 'no-photo';
        const name = document.createElement('span');
        name.textContent = item.name;
        tile.append(art, name);
        return tile;
      }));
    }
    if (!action || data.prices) prices = data.prices;
  }

  async function act(action, body) {
    if (busy) return;
    busy = true;
    notice.textContent = '';
    render();
    try {
      await request(action, body);
      if (action === 'start') pendingId = undefined;
      animate = action === 'reveal';
      if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        unlockAt = Date.now() + 1300;
        setTimeout(render, 1350);
      }
    } catch (error) {
      if (['invalid_attempt','attempt_in_progress','quote_changed','prize_unavailable'].includes(error.message)) {
        pendingId = undefined;
        try { await request(); } catch {}
      }
      notice.textContent = errors[error.message] || 'Не удалось выполнить запрос. Попробуй ещё раз.';
    } finally {
      busy = false;
      render();
    }
  }

  start.addEventListener('click', () => {
    if (!prices) return;
    pendingId ||= crypto.randomUUID();
    void act('start', {id:pendingId,value:prices[0]});
  });
  for (const card of cards) card.addEventListener('click', () => {
    if (state?.attempt && !state.attempt.chosen) void act('reveal', {id:state.attempt.id,value:Number(card.dataset.card)});
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void act(); });
  void act();
})();`;
