create or replace function public.rewards_s2_live_level(p_state jsonb) returns integer
language plpgsql immutable security invoker set search_path='' as $$
declare i int;j int;m int;n int;sp int:=0;daily int:=0;weekly int:=0;challenges int:=0;each_week boolean:=true;required int:=0;lv int:=0;
begin
 if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'invalid_progress';end if;
 for i in 1..90 loop m:=coalesce((p_state->'days'->i::text->>'mask')::int,0);if m not between 0 and 7 then raise exception 'invalid_progress';end if;if m=7 then daily:=daily+1;end if;for j in 0..2 loop if (m & (1<<j))<>0 then sp:=sp+100+j*25;end if;end loop;end loop;
 for i in 1..13 loop m:=coalesce((p_state->'weeks'->i::text->>'mask')::int,0);if m not between 0 and 511 then raise exception 'invalid_progress';end if;n:=0;for j in 0..8 loop if (m & (1<<j))<>0 then n:=n+1;end if;end loop;weekly:=weekly+n;sp:=sp+n*600;each_week:=each_week and n>=8;end loop;
 for i in 0..2 loop m:=coalesce((p_state->'months'->i->>'mask')::int,0);if m not between 0 and 7 then raise exception 'invalid_progress';end if;for j in 0..2 loop if (m & (1<<j))<>0 then challenges:=challenges+1;sp:=sp+case j when 0 then 1500 when 1 then 2000 else 3000 end;end if;end loop;end loop;
 sp:=greatest(0,sp+coalesce((p_state->>'adminSp')::integer,0));
 for i in 1..50 loop required:=required+case when i=50 then 4650 when i<=10 then 1000 when i<=20 then 1700 when i<=30 then 2400 when i<=40 then 3000 else 3800 end;if sp>=required then lv:=i;end if;end loop;
 if daily<>90 or weekly<111 or not each_week or challenges<>9 then lv:=least(lv,49);end if;return lv;
end $$;
