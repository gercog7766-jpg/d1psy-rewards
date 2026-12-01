import express from 'express';

export const accountFooterStyles=`<style id="d1psyFooterStyles">.d1psy-footer{max-width:1040px;margin:18px auto 0;padding:24px;border-top:1px solid #51336f;color:#a99dbb}.footer-inner{display:flex;align-items:center;justify-content:space-between;gap:22px;flex-wrap:wrap}.footer-brand{display:flex;align-items:center;gap:10px;color:#eee}.age-mark{display:inline-flex;align-items:center;justify-content:center;min-width:38px;height:38px;padding:0 7px;border:1px solid #8b5cf6;border-radius:50%;color:#fff;font-weight:900}.footer-links{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.footer-links a{background:none!important;border:0!important;padding:0!important;color:#c4b5fd!important;text-decoration:none;cursor:pointer;font:inherit}.footer-links a:hover{text-decoration:underline}.footer-social{display:flex;gap:10px}.footer-social a{display:flex!important;width:40px;height:40px;padding:0!important;border-radius:10px!important;overflow:hidden;background:#20162e!important;align-items:center;justify-content:center}.footer-social img{width:100%;height:100%;object-fit:cover}.footer-copy{font-size:12px;margin-top:14px;color:#746b80}@media(max-width:700px){.d1psy-footer{padding:20px 16px}.footer-inner{align-items:flex-start;flex-direction:column}}</style>`;
export const accountFooterHtml=`<footer id="d1psyFooter" class="d1psy-footer"><div class="footer-inner"><div class="footer-brand"><strong>D1PSY Rewards</strong><span class="age-mark">18+</span></div><nav class="footer-links"><a href="/streamer">Стримерам</a><a href="/privacy">Политика конфиденциальности</a><a href="/rules">Правила</a><a href="/terms/payment">Покупка и возврат</a><span>Только для пользователей 18+</span></nav><div class="footer-social"><a href="https://t.me/dropso_cs2" target="_blank" rel="noopener noreferrer" aria-label="Telegram Dropso"><svg viewBox="0 0 40 40" width="40" height="40" role="img" aria-label="Telegram"><circle cx="20" cy="20" r="20" fill="#2aabee"/><path fill="#fff" d="m8 19.1 23.5-9.2c1.1-.4 1.8.5 1.5 1.7l-4 19c-.3 1.1-1.1 1.4-2 .8l-6-4.5-3 2.9a1.5 1.5 0 0 1-1.3.6l.4-6.3 11.5-10.4c.5-.5-.1-.7-.7-.3l-14.2 8.9-5.7-1.8c-1.3-.4-1.3-1.1 0-1.6Z"/></svg></a></div></div><div class="footer-copy">© ${new Date().getFullYear()} D1PSY Rewards</div></footer>`;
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
