import {createHash} from 'node:crypto';

export type Availability='stream'|'partner'|'boss'|'draw'|'clan'|'upgrade'|'shop'|'withdraw'|'red';
export type SeasonTask={id:string;family:string;label:string;requires?:Availability;target:number;unit:string};
const t=(id:string,family:string,label:string,target:number,unit:string,requires?:Availability):SeasonTask=>({id,family,label,target,unit,...(requires?{requires}:{})});
export const dailyTasks:readonly (readonly SeasonTask[])[]=[
 [t('watch15','watch','Посмотри стрим 15 минут',15,'minutes','stream'),t('chat25','chat','Напиши 25 сообщений на стриме',25,'messages','stream'),t('partnerVisit','watch','Посети стрим партнёра',1,'streams','partner'),t('run1000','night','Пробеги 1 000 м за забег Night Run',1000,'meters'),t('checkers1','checkers','Реши одно судоку',1,'games'),t('ttt1','ttt','Собери плитку 256 в «2048»',1,'games'),t('boss1','boss','Атакуй LIVE BOSS один раз',1,'hits','boss'),t('bonus1','bonus','Забери ежедневный бонус',1,'claims'),t('clanJoin','clan','Создай клан или вступи в существующий',1,'joins','clan'),t('draw1','draw','Участвуй в одном стримовом розыгрыше',1,'entries','draw'),t('earn50','coins','Заработай 50 монет',50,'coins'),t('xp50','xp','Заработай 50 XP',50,'xp'),t('upgrade1','upgrade','Сыграй один раз в апгрейдере',1,'games','upgrade')],
 [t('watch30','watch','Посмотри стрим 30 минут',30,'minutes','stream'),t('chat50','chat','Напиши 50 сообщений на стриме',50,'messages','stream'),t('partner20','watch','Посмотри стрим партнёра 20 минут',20,'minutes','partner'),t('mineEasy','mine','Выиграй в лёгком Сапёре',1,'wins'),t('wordWin','word','Угадай слово в Wordly',1,'wins'),t('defEasy','defuse','Пройди лёгкий Defuse',1,'wins'),t('run2500','night','Пробеги 2 500 м за забег Night Run',2500,'meters'),t('run5coins','night','Собери пять монет за забег Night Run',5,'coins'),t('ttt3','ttt','Собери 256 в трёх разных партиях «2048»',3,'games'),t('boss2','boss','Атакуй LIVE BOSS два раза',2,'hits','boss'),t('draw3','draw','Участвуй в трёх стримовых розыгрышах',3,'entries','draw'),t('earn75','coins','Заработай 75 монет',75,'coins'),t('xp100','xp','Заработай 100 XP',100,'xp'),t('games3','variety','Сыграй в три разные игры Dropso',3,'games'),t('buy15','withdraw','Выведи скин дороже 15 монет',15,'price','withdraw')],
 [t('watch60','watch','Посмотри стрим 60 минут',60,'minutes','stream'),t('chat100','chat','Напиши 100 сообщений на стриме',100,'messages','stream'),t('mineMedium','mine','Выиграй в среднем Сапёре',1,'wins'),t('mineEasy60','mine','Пройди лёгкий Сапёр быстрее 60 секунд',60000,'milliseconds'),t('word4','word','Угадай слово максимум за четыре попытки',4,'attempts'),t('defMedium15','defuse','Пройди средний Defuse быстрее 15 секунд',15000,'milliseconds'),t('defPerfect','defuse','Пройди Defuse без ошибок',0,'errors'),t('run5000','night','Пробеги 5 000 м за забег Night Run',5000,'meters'),t('run10coins','night','Собери 10 монет за один забег Night Run',10,'coins'),t('boss3','boss','Атакуй LIVE BOSS три раза',3,'hits','boss'),t('draw5','draw','Участвуй в пяти стримовых розыгрышах',5,'entries','draw'),t('earn100','coins','Заработай 100 монет',100,'coins'),t('xp200','xp','Заработай 200 XP',200,'xp'),t('wins3','variety','Выиграй в трёх разных играх Dropso',3,'games'),t('upgrade2x','upgrade','Выиграй апгрейд ×2 или выше',2,'multiplier','upgrade'),t('dayBonus1','day-bonus','Забери бонус дня',1,'claims')]
];
export const weeklyTasks:readonly SeasonTask[]=[
 t('wWatch10h','watch','Посмотри стримы суммарно 10 часов',600,'minutes','stream'),t('wPartner7h','watch','Посмотри стримы партнёров суммарно 7 часов',420,'minutes','partner'),t('wChat700','chat','Напиши 700 сообщений на стримах',700,'messages','stream'),t('wStreams5','watch','Посети пять отдельных трансляций, включая партнёров',5,'streams','stream'),t('wDraw20','draw','Участвуй в 20 стримовых розыгрышах',20,'entries','draw'),t('wBoss20','boss','Атакуй LIVE BOSS 20 раз',20,'hits','boss'),
 t('wMineEasy5','mine','Выиграй пять партий в лёгком Сапёре',5,'wins'),t('wMineMedium3','mine','Выиграй три партии в среднем Сапёре',3,'wins'),t('wMineEasy30','mine','Пройди лёгкий Сапёр быстрее 30 секунд',30000,'milliseconds'),t('wMineMedium240','mine','Пройди средний Сапёр быстрее 240 секунд',240000,'milliseconds'),
 t('wWord5','word','Угадай пять слов',5,'wins'),t('wWord4x2','word','Угадай два слова максимум за четыре попытки каждое',2,'wins'),t('wWord3','word','Угадай слово максимум за три попытки',3,'attempts'),
 t('wDefEasy5','defuse','Обезвредь пять бомб на лёгкой сложности',5,'wins'),t('wDefMedium3','defuse','Обезвредь три бомбы на средней сложности',3,'wins'),t('wDefHard1','defuse','Обезвредь одну бомбу на высокой сложности',1,'wins'),t('wDefMedium15','defuse','Пройди средний Defuse быстрее 15 секунд',15000,'milliseconds'),
 t('wRun100k','night','Пробеги суммарно 100 000 м в Night Run',100000,'meters'),t('wRun25k','night','Пробеги 25 000 м за один забег Night Run',25000,'meters'),t('wRun50coins','night','Собери суммарно 50 монет в Night Run',50,'coins'),t('wRun10x3','night','Собери 10 монет в трёх разных забегах',3,'runs'),
 t('wUpgrade15','upgrade','Соверши 15 апгрейдов',15,'games','upgrade'),t('wUpgrade5x','upgrade','Выиграй апгрейд ×5 или выше',5,'multiplier','upgrade'),t('wEarn400','coins','Заработай 400 монет',400,'coins'),t('wXp1500','xp','Заработай 1 500 XP',1500,'xp'),t('wBuy250','withdraw','Выведи скин стоимостью от 250 монет',250,'price','withdraw'),t('wBoxWin','black-box','Выиграй в Чёрном ящике',1,'wins'),t('wBonus7','bonus','Забери ежедневный бонус семь раз',7,'claims'),t('wDayBonus5','day-bonus','Забери бонус дня 5 раз',5,'claims')
];
export const challenges:readonly SeasonTask[]=[t('cMine240','mine','Пройди сложный Сапёр быстрее 240 секунд',240000,'milliseconds'),t('cDef1130','defuse','Пройди сложный Defuse быстрее 11,30 секунды',11300,'milliseconds'),t('cRun111111','night','Пробеги 111 111 м за один забег Night Run',111111,'meters'),t('cRun1m','night','Пробеги суммарно 1 000 000 м в Night Run',1000000,'meters'),t('cWatch65h','watch','Посмотри стримы Dropso суммарно 65 часов',3900,'minutes','stream'),t('cDraw300','draw','Участвуй в 300 стримовых розыгрышах',300,'entries','draw'),t('cDayBonus15','day-bonus','Забери бонус дня 15 раз',15,'claims'),t('cUpgrade15','upgrade','Выиграй апгрейд с шансом 1,5% или ниже',1.5,'percent','upgrade'),t('cWord25','word','Угадай 25 слов в Wordly',25,'wins')];
const live=new Set(['stream','partner','boss','draw']);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const ranked=(tasks:readonly SeasonTask[],seed:string)=>[...tasks].sort((a,b)=>hash(seed+':'+a.id).localeCompare(hash(seed+':'+b.id)));
const available=(task:SeasonTask,flags:ReadonlySet<Availability>)=>!task.requires||flags.has(task.requires);
export type AssignedTask=SeasonTask&{sp:number};
// Keep legacy IDs so persisted assignments, completion bits and admin resets survive the change.
const withdrawalTasks=new Map([...dailyTasks.flat(),...weeklyTasks].filter(t=>['buy15','wBuy250','ttt1','ttt3','checkers1'].includes(t.id)).map(t=>[t.id,t]));
export function normalizeWithdrawalTask(task:AssignedTask):AssignedTask{
 const next=withdrawalTasks.get(task.id);
 return next&&(task.label!==next.label||task.family!==next.family||task.requires!==next.requires)?{...next,sp:task.sp}:task;
}
const openingDay='2026-12-15';
/** Preview selection only. Live assignment will persist selected IDs and completion history. */
export function previewDaily(actor:string,day:number,flags:ReadonlySet<Availability>,start=openingDay):AssignedTask[]{
 if(!Number.isInteger(day)||day<1||day>90)throw Error('invalid_day');const seed=`s2:${actor}:day:${day}`;const result:AssignedTask[]=[];
 for(let i=0;i<3;i++){const pool=ranked(dailyTasks[i].filter(x=>available(x,flags)&&!result.some(o=>o.family===x.family)&&!(x.requires&&live.has(x.requires)&&result.some(o=>o.requires&&live.has(o.requires)))),seed+':'+i);const clan=i===0&&flags.has('clan')&&parseInt(hash(seed+':clan').slice(0,8),16)%100<90?pool.find(x=>x.id==='clanJoin'):undefined;const choice=clan||pool[0];if(!choice)throw Error('insufficient_daily_pool');result.push({...choice,sp:[100,125,150][i]})}return result;
}
const weeklyObjectiveGroup=(x:SeasonTask)=>x.family==='mine'?(x.id.includes('Easy')?'mine-easy':'mine-medium'):x.family==='defuse'?(x.id.includes('Easy')?'defuse-easy':x.id.includes('Hard')?'defuse-hard':'defuse-medium'):x.family==='night'?(x.id.includes('coins')||x.id.includes('10x3')?'night-coins':'night-distance'):x.family;
export function previewWeekly(actor:string,week:number,flags:ReadonlySet<Availability>):AssignedTask[]{
 if(!Number.isInteger(week)||week<1||week>13)throw Error('invalid_week');const result:AssignedTask[]=[];
 // Different difficulty modes are distinct objectives; overlapping thresholds within the same mode are not.
 const group=weeklyObjectiveGroup;
 for(const x of ranked(weeklyTasks.filter(x=>available(x,flags)&&!(week===13&&x.id==='wBonus7')),`s2:${actor}:week:${week}`)){if(result.some(o=>group(o)===group(x)))continue;result.push({...x,sp:600});if(result.length===9)break}return result;
}
export function previewChallenges(actor:string):AssignedTask[][]{
 const count=(family:string)=>challenges.filter(x=>x.family===family).length;
 const ordered=ranked(challenges,`s2:${actor}:challenges`).sort((a,b)=>count(b.family)-count(a.family));const groups:SeasonTask[][]=[[],[],[]];
 for(const task of ordered){const i=[0,1,2].filter(n=>groups[n].length<3&&!groups[n].some(x=>x.family===task.family)).sort((a,b)=>groups[a].length-groups[b].length||a-b)[0];if(i===undefined)throw Error('challenge_pool_unavailable');groups[i].push(task)}return groups.map((g,i)=>ranked(g,`s2:${actor}:challenge-rank:${i}`).map((x,n)=>({...x,sp:[1500,2000,3000][n]})));
}
export function previewReplace(actor:string,day:number,assigned:AssignedTask[],slot:number,flags:ReadonlySet<Availability>,used:boolean,completed:boolean,start=openingDay,exclude:ReadonlySet<string>=new Set(),sequence=0):AssignedTask[]{
 if(used||completed||slot<0||slot>2||!Number.isInteger(slot)||assigned.length!==3)throw Error('replacement_unavailable');const keep=assigned.filter((_,i)=>i!==slot),pool=ranked(dailyTasks[slot].filter(x=>x.id!==assigned[slot].id&&!exclude.has(x.id)&&available(x,flags)&&!keep.some(o=>o.family===x.family)&&!(x.requires&&live.has(x.requires)&&keep.some(o=>o.requires&&live.has(o.requires)))),`s2:${actor}:day:${day}:replace:${slot}`+(sequence?':'+sequence:''));if(!pool.length)throw Error('replacement_unavailable');return assigned.map((x,i)=>i===slot?{...pool[0],sp:x.sp}:x);
}

export function previewWeeklyReplace(actor:string,week:number,assigned:AssignedTask[],slot:number,flags:ReadonlySet<Availability>,exclude:ReadonlySet<string>,sequence:number):AssignedTask[]{
 if(!Number.isInteger(week)||week<1||week>13||!Number.isInteger(slot)||slot<0||slot>=assigned.length)throw Error('replacement_unavailable');
 const keep=assigned.filter((_,i)=>i!==slot);
 const pool=ranked(weeklyTasks.filter(x=>x.id!==assigned[slot].id&&!exclude.has(x.id)&&available(x,flags)&&!(week===13&&x.id==='wBonus7')&&!keep.some(o=>weeklyObjectiveGroup(o)===weeklyObjectiveGroup(x))),`s2:${actor}:week:${week}:replace:${slot}:${sequence}`);
 if(!pool.length)throw Error('replacement_unavailable');
 return assigned.map((x,i)=>i===slot?{...pool[0],sp:x.sp}:x);
}
