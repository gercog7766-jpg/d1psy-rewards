import express from 'express';

export const accountFooterStyles=`<style id="d1psyFooterStyles">
#d1psyFooter.d1psy-footer{box-sizing:border-box;width:min(1720px,calc(100% - 32px));max-width:1720px;margin:20px auto 0;padding:13px clamp(16px,2.4vw,36px);border:0;border-top:1px solid #b46bfc;background:radial-gradient(ellipse at 9% 0%,#6a269836,transparent 36%),radial-gradient(ellipse at 100% 100%,#34196370,transparent 43%),linear-gradient(180deg,#1d102c,#110b1e);box-shadow:0 -1px 14px #9a42d94a,inset 0 1px 0 #f1c8ff22;color:#e3d8ef;font:13px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
#d1psyFooter .footer-inner{display:flex;align-items:center;justify-content:space-between;gap:clamp(12px,2vw,28px);flex-wrap:nowrap}
#d1psyFooter .footer-brand{display:flex;align-items:center;gap:10px;flex:none;color:#fff;white-space:nowrap}
#d1psyFooter .footer-brand img{width:44px!important;height:44px!important;object-fit:contain;filter:drop-shadow(0 0 8px #c369ff75)}
#d1psyFooter .footer-brand strong{font-size:clamp(19px,1.8vw,25px);font-weight:900;letter-spacing:.035em;text-transform:uppercase}
#d1psyFooter .age-mark{display:inline-flex;align-items:center;justify-content:center;min-width:40px;height:29px;padding:0 7px;margin-left:6px;border:1px solid #d5b66c;border-radius:8px;color:#ffe5a7;background:#56401d36;font-size:13px;font-weight:850;box-shadow:0 0 7px #d5b66c50}
#d1psyFooter .footer-links{display:flex;align-items:center;justify-content:space-evenly;flex:1;min-width:0;gap:0;flex-wrap:nowrap;border-left:1px solid #ad8ac94d;border-right:1px solid #ad8ac94d}
#d1psyFooter .footer-links>*{box-sizing:border-box;padding:3px clamp(12px,2vw,28px)!important;white-space:nowrap;text-align:center;color:#e4daee;font:inherit}
#d1psyFooter .footer-links>*+*{border-left:1px solid #ad8ac94d!important}
#d1psyFooter .footer-links a{background:none!important;border:0;text-decoration:none;color:#e4daee!important;cursor:pointer;box-shadow:none!important;border-radius:0!important}
#d1psyFooter .footer-links a:hover{color:#fff!important;text-decoration:underline}
#d1psyFooter .footer-social{display:flex;flex:none;align-items:center}
#d1psyFooter .footer-social a{display:grid!important;place-items:center;width:42px;height:42px;padding:0!important;box-sizing:border-box;border:1px solid #65d8ff!important;border-radius:50%!important;background:#101d31!important;color:#79e0ff!important;box-shadow:0 0 11px #43cbff55,inset 0 0 8px #43cbff30;text-decoration:none}
#d1psyFooter .footer-social svg{width:27px;height:27px;filter:drop-shadow(0 0 4px #64d9ff65)}
#d1psyFooter a:focus-visible{outline:2px solid #efccff;outline-offset:4px}
#d1psyFooter .footer-copy{display:none}
@media(min-width:1000px){body[data-ds-home-profile=home] #d1psyFooter.d1psy-footer{width:min(1720px,calc(100% - 48px))!important;max-width:1720px!important}}
@media(max-width:1000px){#d1psyFooter .footer-inner{display:grid;grid-template-columns:1fr auto;gap:12px}#d1psyFooter .footer-links{grid-row:2;grid-column:1/-1;border:0;border-top:1px solid #ad8ac94d;padding-top:12px;flex-wrap:wrap;justify-content:center;row-gap:8px}#d1psyFooter .footer-social{grid-column:2;grid-row:1}#d1psyFooter .footer-links>*{white-space:normal}}
@media(max-width:700px){#d1psyFooter.d1psy-footer{padding:12px 14px;margin-bottom:12px}#d1psyFooter .footer-brand img{width:35px!important;height:35px!important}#d1psyFooter .footer-brand strong{font-size:20px}#d1psyFooter .footer-social a{width:36px;height:36px}#d1psyFooter .footer-links>*{font-size:12px;padding:3px 9px!important}#d1psyFooter .footer-links>span{flex:0 0 100%;border:0!important}}
</style>`;
export const accountFooterHtml=`<footer id="d1psyFooter" class="d1psy-footer"><div class="footer-inner"><div class="footer-brand"><strong>D1PSY Rewards</strong><span class="age-mark">18+</span></div><nav class="footer-links" aria-label="Правовая информация"><a href="/privacy">Политика конфиденциальности</a><a href="/rules">Правила</a><span>Только для пользователей 18+</span></nav><div class="footer-social"><a href="https://t.me/dropso_cs2" target="_blank" rel="noopener noreferrer" aria-label="Telegram Dropso"><svg viewBox="0 0 40 40" width="40" height="40" role="img" aria-label="Telegram"><path fill="currentColor" d="m8 19.1 23.5-9.2c1.1-.4 1.8.5 1.5 1.7l-4 19c-.3 1.1-1.1 1.4-2 .8l-6-4.5-3 2.9a1.5 1.5 0 0 1-1.3.6l.4-6.3 11.5-10.4c.5-.5-.1-.7-.7-.3l-14.2 8.9-5.7-1.8c-1.3-.4-1.3-1.1 0-1.6Z"/></svg></a></div></div><div class="footer-copy">© ${new Date().getFullYear()} D1PSY Rewards</div></footer>`;
export function installAccountFooterHotfix(){
  const proto:any=(express as any).application;
  const originalGet=proto.get;
  proto.get=function(path:any,...handlers:any[]){
    if(path==='/account'){
      handlers=handlers.map((handler:any)=>async function(req:any,res:any,next:any){
        const originalSend=res.send.bind(res);
        res.send=(body:any)=>{
          if(typeof body==='string'&&!body.includes('id="d1psyFooter"')){
            if(body.includes('</head>')) body=body.replace('</head>',accountFooterStyles+'</head>');
            if(body.includes('</body>')) body=body.replace('</body>',accountFooterHtml+'</body>');
          }
          return originalSend(body);
        };
        return handler(req,res,next);
      });
    }
    return originalGet.call(this,path,...handlers);
  };
}
