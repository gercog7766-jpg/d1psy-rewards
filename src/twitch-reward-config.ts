export type TwitchRewardConfig={title:string;description:string;cost:number;kind:string;prize_id:string|null;stake:number|null;min_messages:number};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export function parseRewardConfig(b:any):TwitchRewardConfig{
 const title=typeof b.title==='string'?b.title.trim():'',description=typeof b.description==='string'?b.description.trim():'',cost=b.cost,kind=b.kind,min=b.minMessages,prize=b.prizeId??null,stake=b.stake??null;
 if(title.length<1||title.length>45||description.length>160||!Number.isSafeInteger(cost)||cost<1||cost>1e9||!Number.isSafeInteger(min)||min<0||min>1e6||!['skin','upgrade_skin','three_doors','pick'].includes(kind))throw Error('invalid_request');
 if(['skin','upgrade_skin'].includes(kind)?!uuid(prize)||stake!==null:kind==='three_doors'?prize!==null||![10,20,50,100,200,500].includes(stake):prize!==null||stake!==null)throw Error('invalid_request');
 return {title,description,cost,kind,prize_id:prize,stake,min_messages:min};
}
export function rewardRemoteFields(c:Pick<TwitchRewardConfig,'title'|'description'|'cost'|'min_messages'>){
 const requirement=c.min_messages?'Требуется '+c.min_messages+' сообщений за 7 дней.':'';
 const suffix=c.description&&requirement?' · '+requirement:requirement;
 return {title:c.title,cost:c.cost,prompt:c.description.slice(0,Math.max(0,200-suffix.length))+suffix};
}
type EditRow={id:string;twitch_id:string|null;enabled:boolean;deleting_at?:string|null;deleted_at?:string|null};
type EditDeps={disable:(id:string)=>Promise<unknown>;pending:(id:string)=>Promise<unknown[]>;update:(id:string,config:TwitchRewardConfig)=>Promise<void>;patch:(id:string,config:ReturnType<typeof rewardRemoteFields>)=>Promise<unknown>};
export async function editTwitchReward(row:EditRow,config:TwitchRewardConfig,deps:EditDeps){
 if(row.deleted_at||row.deleting_at)throw Error('deletion_pending');
 if(row.enabled)throw Error('disable_before_edit');
 if(row.twitch_id){await deps.disable(row.twitch_id);if((await deps.pending(row.twitch_id)).length)throw Error('redemptions_pending')}
 await deps.update(row.id,config);
 if(row.twitch_id)try{await deps.patch(row.twitch_id,rewardRemoteFields(config))}catch{throw Error('edit_sync_pending')}
}
