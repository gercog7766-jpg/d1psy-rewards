import type {SupabaseClient} from '@supabase/supabase-js';
const from=Date.parse('2026-12-06T21:00:00Z'),to=Date.parse('2026-12-31T21:00:00Z');
const recorded=new Set<string>();
const ownerId=()=>process.env.TWITCH_PRIMARY_BROADCASTER_ID||'511100980';
const partnerCache=new Map<string,{enabled:boolean;until:number}>();
export async function winterfestPartnerDonationEnabled(db:SupabaseClient,channel:string){
 const now=Date.now();if(now<from||now>=to||channel===ownerId())return false;
 const key=ownerId()+':'+channel,prior=partnerCache.get(key);if(prior&&prior.until>now)return prior.enabled;
 try{const {data,error}=await db.rpc('rewards_winterfest_partner_allowed',{p_owner:ownerId(),p_channel:channel});if(error)return false;const enabled=data===true;partnerCache.set(key,{enabled,until:now+15000});return enabled}catch{return false}
}
type DonationEvent={p_event:string;p_rub:number;p_donor:string;p_code:string|null;p_at:string};
// Independent of raids; never prevent the original provider handler from running.
export async function captureWinterfestDonation(db:SupabaseClient,provider:'donationalerts'|'ihaq',event:DonationEvent,channel=ownerId(),partner=false){
 const at=Date.parse(event.p_at);if(!Number.isFinite(at)||at<from||at>=to||at>Date.now()+30000)return;
 const key=channel+':'+provider+':'+event.p_event;if(recorded.has(key))return;
 if(partner&&!await winterfestPartnerDonationEnabled(db,channel))return;
 try{const {data,error}=await db.rpc(partner?'rewards_winterfest_partner_donation_capture':'rewards_winterfest_donation_capture',{...(partner?{p_owner:ownerId()}:{}),p_provider:provider,p_event:event.p_event,p_channel:channel,p_rub:event.p_rub,p_donor:event.p_donor,p_code:event.p_code,p_at:event.p_at,p_provider_timestamp:provider==='donationalerts'});if(error){if(error.code!=='PGRST202')console.error('winterfest_donation_capture_failed',error.code);return}if(partner&&data!==true)return;if(recorded.size>=10000)recorded.clear();recorded.add(key)}catch{console.error('winterfest_donation_capture_unavailable')}
}
export async function observeWinterfestStream(db:SupabaseClient,channel:string,stream:{id:string;startedAt:string},at:string,partner=false){
 const observed=Date.parse(at);if(!Number.isFinite(observed)||observed<from||observed>=to)return;
 if(partner&&!await winterfestPartnerDonationEnabled(db,channel))return;
 try{const {error}=await db.rpc('rewards_winterfest_stream_observe',{p_channel:channel,p_stream_id:stream.id,p_started_at:stream.startedAt,p_observed_at:at});if(error&&error.code!=='PGRST202')console.error('winterfest_stream_observe_failed',error.code)}catch{console.error('winterfest_stream_observe_unavailable')}
}
