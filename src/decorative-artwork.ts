import {createHash} from 'node:crypto';
import type {Express} from 'express';

const assets=new Map<string,{body:Buffer;type:string}>();

/** Register a bundled high-resolution asset with the same immutable URL policy. */
export function registerDecorativeArtwork(body:Buffer,type:string):string{
 const key=createHash('sha256').update(body).digest('hex')+'.'+type;
 if(!assets.has(key))assets.set(key,{body,type:'image/'+type});
 return '/artwork/'+key;
}

/** Convert static embedded artwork once at module load into versioned public assets. */
export function cacheDecorativeArtwork(css:string):string{
 return css.replace(/url\(data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=]+)\)/g,(_match,type:string,encoded:string)=>{
  return `url(${registerDecorativeArtwork(Buffer.from(encoded,'base64'),type)})`;
 });
}

export function installDecorativeArtwork(app:Express):void{
 app.get('/artwork/:key',(req,res)=>{
  const image=assets.get(req.params.key);
  if(!image){res.sendStatus(404);return}
  res.type(image.type).set('Cache-Control','public,max-age=31536000,immutable').send(image.body);
 });
}
