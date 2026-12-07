import type {SupabaseClient} from '@supabase/supabase-js';
const from=Date.parse('2026-12-06T21:00:00Z'),to=Date.parse('2026-12-31T21:00:00Z');
const recorded=new Set<string>();
type DonationEvent={p_event:string;p_rub:number;p_donor:string;p_code:string|null;p_at:string};
// Independent of raids; never prevent the original provider handler from running.
export async function captureWinterfestDonation(db:SupabaseClient,provider:'donationalerts'|'ihaq',event:DonationEvent,channel=process.env.TWITCH_PRIMARY_BROADCASTER_ID||'511100980'){
 const at=Date.parse(event.p_at);if(!Number.isFinite(at)||at<from||at>=to||at>Date.now()+30000)return;
 const key=provider+':'+event.p_event;if(recorded.has(key))return;
 try{const {error}=await db.rpc('rewards_winterfest_donation_capture',{p_provider:provider,p_event:event.p_event,p_channel:channel,p_rub:event.p_rub,p_donor:event.p_donor,p_code:event.p_code,p_at:event.p_at,p_provider_timestamp:provider==='donationalerts'});if(error){if(error.code!=='PGRST202')console.error('winterfest_donation_capture_failed',error.code);return}if(recorded.size>=10000)recorded.clear();recorded.add(key)}catch{console.error('winterfest_donation_capture_unavailable')}
}
export async function observeWinterfestStream(db:SupabaseClient,channel:string,stream:{id:string;startedAt:string},at:string){
 const observed=Date.parse(at);if(!Number.isFinite(observed)||observed<from||observed>=to)return;
 try{const {error}=await db.rpc('rewards_winterfest_stream_observe',{p_channel:channel,p_stream_id:stream.id,p_started_at:stream.startedAt,p_observed_at:at});if(error&&error.code!=='PGRST202')console.error('winterfest_stream_observe_failed',error.code)}catch{console.error('winterfest_stream_observe_unavailable')}
}
