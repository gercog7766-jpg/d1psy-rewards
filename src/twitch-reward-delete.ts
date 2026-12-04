export type DeletableTwitchReward={id:string;twitch_id:string|null;deleting_at?:string|null;deleted_at?:string|null};
type DeleteDeps={update:(id:string,patch:Record<string,unknown>)=>Promise<void>;disable:(id:string)=>Promise<unknown>;pending:(id:string)=>Promise<unknown[]>;settle:(id:string,event:unknown)=>Promise<void>;remove:(id:string)=>Promise<unknown>;now:()=>string};
const missing=(error:unknown)=>error instanceof Error&&error.message==='twitch_http_404';

/** A missing redemption is not necessarily a missing reward; confirm separately. */
export async function confirmedMissingReward(error:unknown,lookup:()=>Promise<unknown>){
 if(!missing(error))return false;
 try{await lookup();return false}catch(e){if(missing(e))return true;throw e}
}

/** Disable first, settle every queued redemption, then delete remotely and archive locally. */
export async function deleteTwitchReward(row:DeletableTwitchReward,deps:DeleteDeps){
 if(!Object.hasOwn(row,'deleted_at')||!Object.hasOwn(row,'deleting_at'))throw Error('migration_required');
 if(row.deleted_at)return;
 await deps.update(row.id,{enabled:false,deleting_at:row.deleting_at||deps.now()});
 if(row.twitch_id){
  const remote=row.twitch_id;let exists=true;
  try{await deps.disable(remote)}catch(e){if(!missing(e))throw e;exists=false}
  if(exists){
   // Twitch marks any remaining unfulfilled redemptions fulfilled on deletion.
   // Cancel new pending redemptions or finish already issued ones before deleting.
   const page=await deps.pending(remote);
   for(const event of page.slice(0,20))await deps.settle(remote,event);
   if(page.length>20||(await deps.pending(remote)).length)throw Error('redemptions_pending');
   try{await deps.remove(remote)}catch(e){if(!missing(e))throw e}
  }
 }
 await deps.update(row.id,{enabled:false,deleting_at:null,deleted_at:deps.now()});
}
