import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
// Source files are limited to 2 MiB in the uploader. A 1024×1024
// decoded RGBA PNG can be substantially larger without losing image quality.
export const WORKSHOP_SOURCE_MAX=2*1024*1024;
export const WORKSHOP_PNG_MAX=5*1024*1024;
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc(b:Buffer){let n=0xffffffff;for(const value of b)n=crcTable[(n^value)&255]^(n>>>8);return (n^0xffffffff)>>>0}
function paeth(a:number,b:number,c:number){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c}
/** Canonical, browser-decoded PNG: preserve true alpha, reject fake transparent
 * previews, truncated/corrupt files, oversized or decompression-bomb images. */
export function workshopImage(body:unknown){
 if(!Buffer.isBuffer(body)||body.length<57||body.length>WORKSHOP_PNG_MAX||!body.subarray(0,8).equals(signature))return null;
 let offset=8,w=0,h=0,ended=false,foundData=false,closedData=false;const chunks:Buffer[]=[];
 try{
  while(offset+12<=body.length){
   const length=body.readUInt32BE(offset),end=offset+12+length;if(end>body.length)return null;
   const kind=body.toString('ascii',offset+4,offset+8),data=body.subarray(offset+8,end-4);
   if(crc(body.subarray(offset+4,end-4))!==body.readUInt32BE(end-4))return null;
   if(offset===8&&kind!=='IHDR')return null;
   if(kind==='IHDR'){
    if(offset!==8||length!==13)return null;
    w=data.readUInt32BE(0);h=data.readUInt32BE(4);
    if(w<1||h<1||w>1024||h>1024||data[8]!==8||data[9]!==6||data[10]!==0||data[11]!==0||data[12]!==0)return null;
   }else if(kind==='IDAT'){
    if(closedData)return null;foundData=true;chunks.push(data);
   }else if(kind==='IEND'){
    if(length!==0||end!==body.length||!foundData)return null;ended=true;break;
   }else{
    if(foundData)closedData=true;
    if(['acTL','fcTL','fdAT'].includes(kind)||!/^[a-zA-Z]{4}$/.test(kind)||(/[A-Z]/.test(kind[0])&&kind!=='PLTE'))return null;
   }
   offset=end;
  }
  if(!w||!h||!ended)return null;
  const stride=w*4,expected=h*(stride+1),raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:expected});
  if(raw.length!==expected)return null;
  let previous=Buffer.alloc(stride),row=Buffer.alloc(stride),opaque=0,transparent=0,edgeAlpha=0;
  for(let y=0;y<h;y++){
   const start=y*(stride+1),filter=raw[start];if(filter>4)return null;
   for(let x=0;x<stride;x++){
    const a=x>=4?row[x-4]:0,b=previous[x],c=x>=4?previous[x-4]:0;
    const add=filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0;
    row[x]=(raw[start+1+x]+add)&255;
   }
   for(let x=0;x<w;x++){
    const alpha=row[x*4+3];if(alpha<=16){transparent++;if(y===0||y===h-1||x===0||x===w-1)edgeAlpha++}if(alpha>=200)opaque++;
   }
   [previous,row]=[row,previous];
  }
  if(transparent<Math.ceil(w*h*.01)||opaque<Math.ceil(w*h*.01)||edgeAlpha<1)return null;
  return {id:createHash('sha256').update('image/png').update(body).digest('hex'),encoded:body.toString('base64'),width:w,height:h};
 }catch{return null}
}

