import {withHomeProfile} from './home-profile.js';
import {deploymentRelease} from './deployment-release.js';
import {withDropsoRedesign} from './dropso-redesign.js';
import {withSiteNavigation} from './site-navigation.js';
import {withDropsoDashboard} from './dropso-dashboard.js';
import {withDropsoPagePolish} from './dropso-page-polish.js';
import {withAccountLogoMenu} from './account-logo-menu.js';
import express from 'express';
import {withSiteBranding} from './site-branding.js';
import http from 'node:http';
import {withMobileLayout} from './mobile-layout.js';
import {withMobileBottomBar} from './mobile-bottom-bar.js';
import {referenceRefreshHtml} from './reference-page-refresh.js';

export const siteScrollbarCss=String.raw`
html{scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:#9748d7 #0b0715}
*{scrollbar-width:thin;scrollbar-color:#9748d7 #0b0715}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-track{background:#0b0715;border-radius:10px}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#6c2ab5,#b265e9);border:2px solid #0b0715;border-radius:999px;min-height:38px}
::-webkit-scrollbar-thumb:hover{background:#bc78f0}
::-webkit-scrollbar-thumb:active{background:#cf9cf7}
::-webkit-scrollbar-corner{background:#0b0715}
::-webkit-scrollbar-button{display:none;width:0;height:0}
@media(forced-colors:active){html,*{scrollbar-color:auto}}
`;
export function withSiteScrollbars(body:string,path=''){
 if(['/obs','/streamer/obs'].includes(path)||!/^\s*(?:<!doctype html|<html\b)/i.test(body)||body.includes('id="siteScrollbarTheme"'))return body;
 const style='<style id="siteScrollbarTheme">'+siteScrollbarCss+'</style>';
 return /<\/head>/i.test(body)?body.replace(/<\/head>/i,style+'</head>'):body.replace(/<body\b/i,style+'<body');
}

// HTML must never be retained between releases. Version local scripts/styles so
// a fresh document cannot execute a previous release's cached client code.
export const htmlCacheControl='private, no-store, max-age=0, must-revalidate';
const decoratedExpressHtml=Symbol('decoratedExpressHtml');
export function withReleaseAssets(html:string,release:string|null=deploymentRelease){
 if(!release||!/^[a-f0-9]{40}$/.test(release)||!/^\s*(?:<!doctype html|<html\b)/i.test(html))return html;
 const attr=(tag:string,key:string,extension:RegExp)=>tag.replace(new RegExp('\\b'+key+'=(["\'])([^"\']+)\\1','i'),(all,quote,raw)=>{
  if(!raw.startsWith('/')||raw.startsWith('//'))return all;
  const url=new URL(raw.replace(/&amp;/g,'&'),'https://dropso.invalid');
  if(!extension.test(url.pathname))return all;
  url.searchParams.set('release',release);
  return key+'='+quote+(url.pathname+url.search+url.hash).replace(/&/g,'&amp;')+quote;
 });
 return html.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi).map((part,i)=>{
  if(i%2)return part.replace(/^<script\b[^>]*>/i,tag=>attr(tag,'src',/\.js$/i));
  return part.replace(/<link\b[^>]*>/gi,tag=>/\brel=["']stylesheet["']/i.test(tag)?attr(tag,'href',/\.css$/i):tag);
 }).join('');
}
function freshHtml(res:any){
 if(res.headersSent)return;
 if(!/\bno-store\b/i.test(String(res.getHeader('Cache-Control')||'')))res.setHeader('Cache-Control',htmlCacheControl);
 res.setHeader('Pragma','no-cache');
 res.setHeader('Expires','0');
 if(deploymentRelease)res.setHeader('X-Dropso-Release',deploymentRelease);
}

/** Express HTML goes through send; legal/home pages also write directly to HTTP. */
export function installSiteScrollbars(){
 const response:any=(express as any).response,send=response.send;
 response.send=function(body:any){if(typeof body==='string')body=withAccountLogoMenu(withSiteScrollbars(withMobileLayout(withSiteBranding(body,this.req?.path||''),this.req?.path||''),this.req?.path||''),this.req?.path||'');if(typeof body==='string')body=withDropsoPagePolish(withDropsoDashboard(withSiteNavigation(body,this.req?.path||''),this.req?.path||''),this.req?.path||'');if(typeof body==='string'){body=withMobileBottomBar(withHomeProfile(withDropsoRedesign(body,this.req?.path||''),this.req?.path||''),this.req?.path||'');if(/^\s*(?:<!doctype html|<html\b)/i.test(body)){freshHtml(this);body=withReleaseAssets(referenceRefreshHtml(body,this.req?.path||''));this[decoratedExpressHtml]=true}}return send.call(this,body)};
}
export function installRawPageScrollbars(){
 const emit=http.Server.prototype.emit;
 (http.Server.prototype as any).emit=function(this:any,event:string,...args:any[]){
  if(event==='request'){
   const req=args[0],res=args[1],end=res.end,path=String(req.url||'').split('?')[0];
   res.end=function(this:any,chunk:any,...rest:any[]){
    if(!res[decoratedExpressHtml]&&!res.headersSent&&String(res.getHeader('content-type')||'').includes('text/html')&&(typeof chunk==='string'||Buffer.isBuffer(chunk))){
     freshHtml(res);const original=typeof chunk==='string'?chunk:chunk.toString('utf8'),styled=withReleaseAssets(referenceRefreshHtml(withMobileBottomBar(withHomeProfile(withDropsoRedesign(withDropsoPagePolish(withDropsoDashboard(withSiteNavigation(withAccountLogoMenu(withSiteScrollbars(withMobileLayout(withSiteBranding(original,path),path),path),path),path),path),path),path),path),path),path));
     if(styled!==original){chunk=styled;if(res.hasHeader('content-length'))res.setHeader('content-length',Buffer.byteLength(styled));res.removeHeader('etag')}
    }
    return end.call(this,chunk,...rest);
   };
  }
  return Reflect.apply(emit,this,[event,...args]);
 };
}
