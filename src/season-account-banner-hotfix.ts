import {seasonOneEnd as END} from './season-one-dates.js';
import express from 'express';
import {vaultAccountBanner} from './vault-account-banner.js';
import {adventAccountBanner} from './advent-ui.js';
import {bossAccountBanner} from './boss-account-banner.js';

const START=Date.parse('2026-11-01T21:00:00.000Z');

export function installSeasonAccountBannerHotfix(){
  const response:any=(express as any).response;
  const os=response.send;
  response.send=function(body:any){
    const req:any=(this as any).req;
    if(typeof body==='string'&&req?.path==='/account'&&!body.includes('seasonAccountHero')){
      const banner=`${bossAccountBanner}${adventAccountBanner}<a id="majorPickemBanner" class="majorPickemBanner" href="/predict/major-pickem">
        <img src="/predict/major-token.webp" width="62" height="62" alt="" decoding="async">
        <span class="majorPickemBannerCopy"><strong>Major Pick’em</strong><span>PGL Major Singapore 2026</span></span>
        <span class="majorPickemBannerArrow" aria-hidden="true">→</span>
      </a>${vaultAccountBanner}<section id="seasonAccountHero" class="seasonAccountHero" onclick="location.href='/season'" role="link" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();location.href='/season'}">
        <div class="seasonAccountGlow"></div>
        <div class="seasonAccountCopy">
          <div class="seasonAccountEyebrow">D1PSY SEASON 1</div>
          <div class="seasonAccountTitle">NIGHT SHIFT</div>
          <div class="seasonAccountMeta"><span id="seasonAccountState">Старт 02.11.2026 · 00:00 МСК</span><b id="seasonAccountTimer">—</b></div>
          <div class="seasonAccountProgress"><i></i></div>
        </div>
        <div class="seasonAccountS1" aria-hidden="true">S1</div>
        <div class="featureBannerArt nightShiftArt" aria-hidden="true"><svg viewBox="0 0 320 230" fill="none"><defs><linearGradient id="nightRankMetal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f7c9ff"/><stop offset=".38" stop-color="#ac4df4"/><stop offset="1" stop-color="#38116f"/></linearGradient><linearGradient id="nightRankInner" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6331ad"/><stop offset="1" stop-color="#120b2a"/></linearGradient></defs><g stroke="#b470ff" opacity=".28"><circle cx="190" cy="112" r="101" stroke-dasharray="3 9"/><circle cx="190" cy="112" r="78"/><path d="M190 6v24m0 164v24M84 112h24m164 0h24M114 36l17 17m118 118 17 17M114 188l17-17m118-118 17-17"/></g><path d="m190 21 70 41v76l-70 72-70-72V62z" fill="url(#nightRankInner)" stroke="url(#nightRankMetal)" stroke-width="5"/><path d="m190 39 54 31v62l-54 55-54-55V70z" stroke="#ce90ff" stroke-opacity=".55" stroke-width="2"/><path d="m151 99 39-33 39 33-39 34z" fill="url(#nightRankMetal)"/><path d="m151 126 39 32 39-32v14l-39 33-39-33z" fill="#a958f5"/><path d="m161 99 29-24 29 24-29 25z" fill="#37165d"/><path d="m190 83 10 16-10 16-10-16z" fill="#f1d2ff"/><g fill="#dca9ff"><path d="m265 30 3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/><path d="m108 147 2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/></g></svg></div>
        <div class="seasonAccountOpen">ОТКРЫТЬ BATTLE PASS →</div>
      </section>
      <a href="/clans" id="clanAccountHero" class="seasonAccountHero clanAccountHero">
        <div class="seasonAccountCopy"><div class="seasonAccountEyebrow">КЛАНОВЫЕ СОСТЯЗАНИЯ</div><div class="seasonAccountTitle">DROPSO <span>SYNDICATE</span></div><div class="seasonAccountMeta">Объединяйся · Развивайся · Побеждай</div></div>
        <div class="featureBannerArt syndicateArt" aria-hidden="true"><span class="syndicateOrbit"></span><span class="syndicateSpark">✧</span><img src="/clans/medals/syndicate-owner.webp" alt="" width="144" height="144" decoding="async"><span class="syndicateSpark second">✦</span></div><div class="seasonAccountOpen">ОТКРЫТЬ КЛАНЫ →</div>
      </a>`;
      const css=`<style>
      .seasonAccountHero{position:relative;display:block;overflow:hidden;width:100%;min-height:178px;margin:0 0 14px;padding:24px 26px 22px;border:1px solid #7443a1;border-radius:14px;background:linear-gradient(115deg,#241035 0%,#160b22 48%,#2a0d2a 100%);box-shadow:0 12px 34px #0008,inset 0 1px #ffffff0d;cursor:pointer;color:#fff;isolation:isolate;transition:.18s transform,.18s border-color,.18s box-shadow}.seasonAccountHero:hover{transform:translateY(-1px);border-color:#a855f7;box-shadow:0 15px 42px #7c3aed2e}.seasonAccountGlow{position:absolute;width:360px;height:260px;left:-80px;top:-150px;background:#8b5cf655;filter:blur(70px);z-index:-1}.seasonAccountCopy{position:relative;z-index:2;width:calc(100% - 210px);max-width:620px}.seasonAccountEyebrow{font-size:11px;font-weight:1000;letter-spacing:.19em;color:#d8b4fe}.seasonAccountTitle{font-size:clamp(29px,4vw,50px);line-height:.95;font-weight:1000;letter-spacing:.025em;margin:7px 0 14px}.seasonAccountMeta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 13px;min-height:18px;padding-right:4px;font-size:11px;line-height:1.35;color:#cbb8db}.seasonAccountMeta b{color:#fff;white-space:nowrap}.seasonAccountProgress{width:min(480px,100%);height:5px;margin-top:13px;border-radius:99px;background:#09050e;overflow:hidden}.seasonAccountProgress i{display:block;width:0;height:100%;background:linear-gradient(90deg,#7c3aed,#d946ef);box-shadow:0 0 12px #c026d3}.seasonAccountS1{position:absolute;right:3%;top:-39px;font-size:150px;line-height:1;font-weight:1000;color:#ffffff0b;transform:rotate(-8deg);z-index:0;pointer-events:none}.seasonAccountOpen{position:absolute;right:24px;bottom:22px;z-index:3;padding:10px 13px;border:1px solid #8b5cf6;border-radius:9px;background:#7c3aed33;font-size:10px;line-height:1;font-weight:1000;letter-spacing:.05em;white-space:nowrap}.seasonFloat{display:none!important}@media(max-width:760px){.seasonAccountHero{min-height:190px;padding:21px}.seasonAccountCopy{width:100%;max-width:100%;padding-right:0}.seasonAccountS1{font-size:110px;right:-5%;top:-18px}.seasonAccountOpen{position:relative;right:auto;bottom:auto;display:inline-block;margin-top:15px}.seasonAccountMeta{padding-right:0}}@media(max-width:420px){.seasonAccountHero{min-height:205px}.seasonAccountTitle{font-size:34px}.seasonAccountMeta{display:block}.seasonAccountMeta b{display:block;margin-top:4px}}

      .clanAccountHero{background:radial-gradient(ellipse at 85% 85%,#722ab755,transparent 70%),linear-gradient(115deg,#2a124b,#0e0a21);text-decoration:none}.clanAccountHero .seasonAccountTitle{color:#cf85ff;font-style:italic}.clanAccountHero .seasonAccountS1{color:#b879ff33}
      .blackBoxBanner{position:relative;isolation:isolate;display:flex;align-items:center;box-sizing:border-box;min-height:92px;margin:0 0 14px;padding:14px 22px;overflow:hidden;border:1px solid #68438b;border-radius:14px;background:radial-gradient(ellipse at 82% 90%,#482467 0%,transparent 60%),#181024;color:#fff;text-decoration:none}
      .blackBoxBanner:hover{border-color:#a668d6}.blackBoxBanner:focus-visible{outline:2px solid #ce8aff;outline-offset:3px}
      .blackBoxBannerCopy{z-index:1;display:grid;gap:4px}.blackBoxBannerCopy strong{font-size:clamp(18px,3vw,26px);line-height:1.12}.blackBoxBanner .blackBoxBannerCopy .seasonAccountOpen{position:static;justify-self:start;margin:3px 0 0;color:#fff}
      .blackBoxBannerArt{position:absolute;inset:0 10px 0 auto;width:min(51%,360px);pointer-events:none}
      .blackBoxBannerArt img{position:absolute;object-fit:contain;max-width:none}
      .blackBoxBannerKnife{width:58%;height:112%;left:0;top:-8%;opacity:.46;transform:rotate(-14deg);filter:saturate(.6)}
      .blackBoxBannerCase{width:64%;height:auto;right:-1%;top:50%;transform:translateY(-50%);filter:brightness(.85);clip-path:polygon(9.5% 32%,13% 24%,16% 15.5%,18% 13.2%,21% 13.2%,22% 12.1%,24.5% 12.1%,25% 13.3%,31.5% 13.3%,32.3% 12.1%,37.5% 12.1%,38.2% 13.3%,61% 13.3%,62% 12.1%,67% 12.1%,68% 13.3%,74.5% 13.3%,75.4% 12.1%,78.4% 12.1%,79.4% 13.3%,82.4% 13.3%,84.2% 14.8%,86.5% 20%,86.7% 24%,88.6% 26.5%,90.5% 32%,90.4% 42%,89.3% 50%,88.3% 52%,87.6% 75%,87.8% 79%,87.2% 84%,83.7% 88.6%,16.5% 88.6%,13% 85.4%,12.3% 82.9%,12.2% 75.4%,11.5% 53%,10.6% 50%,10.5% 43.5%,9.6% 42%)}
      .majorPickemBanner{display:flex;align-items:center;gap:16px;min-height:100px;margin:0 0 14px;padding:14px 22px;border:1px solid #a46acf;border-radius:14px;background:radial-gradient(ellipse at 75% 0,#71429e80,transparent 70%),linear-gradient(115deg,#30194b,#1d132f);color:#fff;text-decoration:none}
      .majorPickemBanner:hover{border-color:#d3a0ff}.majorPickemBanner:focus-visible{outline:2px solid #e9beff;outline-offset:3px}
      .majorPickemBanner img{width:62px;height:62px;object-fit:contain;flex:none;filter:drop-shadow(0 3px 8px #0e081acc)}
      .majorPickemBannerCopy{display:grid;gap:3px;flex:1}.majorPickemBannerCopy strong{font-size:clamp(20px,4vw,32px);line-height:1.12}.majorPickemBannerCopy span{font-size:13px;color:#e0c8f4}
      .majorPickemBannerArrow{font-size:24px;color:#edd6ff;flex:none}
      @media(max-width:520px){.blackBoxBanner,.majorPickemBanner{padding-inline:16px}.blackBoxBannerArt{width:47%;right:3px}.blackBoxBannerCase{width:82%}.blackBoxBannerKnife{width:64%;left:-9%;opacity:.34}.majorPickemBanner{gap:12px}.majorPickemBanner img{width:48px;height:48px}}
      </style>`;
      const js=`<script>(function(){var s=${START},e=${END};function t(){var n=Date.now(),el=document.getElementById('seasonAccountTimer'),st=document.getElementById('seasonAccountState');if(!el||!st)return;var fill=document.querySelector('.seasonAccountProgress i');if(fill)fill.style.width=Math.max(0,Math.min(100,(n-s)/(e-s)*100))+'%';var d;if(n<s){d=s-n;st.textContent='Старт 02.11.2026 · 00:00 МСК';el.textContent='через '+Math.floor(d/86400000)+'д '+Math.floor(d%86400000/3600000)+'ч'}else if(n>=e){st.textContent='SEASON 1 завершён';el.textContent=''}else{d=e-n;st.textContent='Сезон активен';el.textContent='до конца '+Math.floor(d/86400000)+'д '+Math.floor(d%86400000/3600000)+'ч'}}t();setInterval(t,60000)})();</script>`;
      // Insert BEFORE the complete current-drop card, not inside it.
      const markerRe=/(ТЕКУЩИЙ РОЗЫГРЫШ|Текущий розыгрыш)/i;
      const mm=markerRe.exec(body);
      if(mm){
        const pos=mm.index;
        // Find the nearest opening tag before the heading, then walk outward to the
        // containing bordered card by preferring a section/article, or a div whose
        // opening tag carries card/panel/block-like styling/classes.
        let start=-1;
        const prefix=body.slice(0,pos);
        const candidates=[...prefix.matchAll(/<(section|article|div)\b[^>]*>/gi)];
        for(let i=candidates.length-1;i>=0;i--){
          const m=candidates[i]; const tag=m[0];
          if(/^<(section|article)\b/i.test(tag)||/(card|panel|block|drop|giveaway|border|rounded)/i.test(tag)){start=m.index??-1;break}
        }
        if(start<0){const m=[...prefix.matchAll(/<div\b[^>]*>/gi)].pop();start=m?.index??-1}
        if(start>=0) body=body.slice(0,start)+banner+body.slice(start);
        else body=body.replace(/<body([^>]*)>/i,'<body$1>'+banner);
      }else body=body.replace(/<body([^>]*)>/i,'<body$1>'+banner);
      body=body.replace('</head>',css+'</head>').replace('</body>',js+'</body>');
    }
    return os.call(this,body)
  };
}
