// Only imported by the HTTP integration tests.
const original=globalThis.fetch;
const viewer=['user:read:chat','user:bot','channel:bot'];
const partner=[...viewer,'moderator:read:chatters','channel:read:subscriptions','channel:manage:redemptions'];
globalThis.fetch=async(input,init)=>{
 const url=String(input);
 if(url==='https://id.twitch.tv/oauth2/token'){
  const full=init.body.get('code')==='partner';
  return Response.json({access_token:full?'partner-access':'test-access',refresh_token:'test-refresh',expires_in:3600,scope:full?partner:viewer});
 }
 if(url==='https://id.twitch.tv/oauth2/validate')return Response.json({client_id:'test',user_id:'referral-test-viewer',scopes:init.headers.Authorization.endsWith('partner-access')?partner:viewer});
 if(url==='https://api.twitch.tv/helix/users')return Response.json({data:[{id:'referral-test-viewer',login:'viewer',display_name:'Viewer'}]});
 return original(input,init);
};
