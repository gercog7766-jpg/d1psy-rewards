// Read-only WebSocket wake-up for the closed IRL preview. Paid history remains authoritative.
type Socket=Pick<WebSocket,'send'|'close'|'addEventListener'>;
type State='connecting'|'connected'|'polling';
const url='wss://donli.gg/connection/websocket';
export function parseDonliRealtimeFrame(data:unknown,streamerId:string){
 if(typeof data!=='string'||data.length>256*1024)return [];
 const events:('ping'|'connected'|'changed'|'failed')[]=[];
 for(const line of data.split('\n')){if(!line.trim())continue;try{const v=JSON.parse(line);if(!v||typeof v!=='object'||Array.isArray(v))continue;
  if(Object.keys(v).length===0){events.push('ping');continue}
  if(v.id===1){events.push(v.error||!v.connect||!Object.keys(v.connect.subs||{}).length?'failed':'connected');continue}
  const d=v.push?.pub?.data;if(d?.type==='CREATED'&&d.payload?.streamerId===streamerId)events.push('changed');
  if(v.push?.disconnect||v.push?.unsubscribe)events.push('failed');
 }catch{/* Ignore malformed frames, never treat them as payment */}}
 return events;
}
export function createDonliPreviewRealtime(streamerId:string,getToken:()=>Promise<string>,onChange:()=>void,makeSocket:(url:string)=>Socket=u=>new WebSocket(u)){
 let state:State='polling',socket:Socket|undefined,started=false,stopped=false,nextAttempt=0,attempt=0,rotation:ReturnType<typeof setTimeout>|undefined,idle:ReturnType<typeof setTimeout>|undefined,handshake:ReturnType<typeof setTimeout>|undefined;
 const later=(fn:()=>void,ms:number)=>{const t=setTimeout(fn,ms);t.unref?.();return t};
 function close(){if(rotation)clearTimeout(rotation);if(handshake)clearTimeout(handshake);const s=socket;socket=undefined;state='polling';if(s)try{s.close()}catch{}}
 function backoff(){nextAttempt=Date.now()+Math.min(60000,5000*2**Math.min(attempt++,4));close()}
 async function start(){if(stopped||started||socket||Date.now()<nextAttempt)return;started=true;state='connecting';try{
  const token=await getToken();if(stopped)return;const s=makeSocket(url);socket=s;
  handshake=later(()=>{if(socket===s)backoff()},10000);
  s.addEventListener('open',()=>{if(socket===s)try{s.send(JSON.stringify({id:1,connect:{token}}))}catch{backoff()}});
  s.addEventListener('message',e=>{if(socket!==s)return;for(const event of parseDonliRealtimeFrame((e as MessageEvent).data,streamerId)){
   if(event==='ping'){try{s.send('{}')}catch{backoff()}}
   else if(event==='connected'){if(handshake)clearTimeout(handshake);attempt=0;state='connected';onChange();rotation=later(()=>{if(socket===s){close();nextAttempt=0;void start()}},8*60000)}
   else if(event==='changed'&&state==='connected')onChange();
   else if(event==='failed'){backoff();break}
  }});
  s.addEventListener('close',()=>{if(socket===s)backoff()});s.addEventListener('error',()=>{if(socket===s)backoff()});
 }catch{backoff()}finally{started=false}}
 return {touch(){if(stopped)return;if(idle)clearTimeout(idle);idle=later(()=>{close();nextAttempt=0},60000);void start()},get state(){return state},stop(){stopped=true;if(idle)clearTimeout(idle);close()}};
}
