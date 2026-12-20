const sections=[
 ['catalog','Каталог'],['market','Торговая площадка'],['mine','Моя коллекция'],
 ['offers','Сделки'],['history','История операций'],['showcase','Витрина']
];

export function collectionNavigation(workshop=false){
 const links=sections.map(([key,title])=>workshop
  ? '<a href="/collections?tab='+key+'">'+title+'</a>'
  : '<button type="button" data-tab="'+key+'" aria-selected="'+(key==='catalog')+'">'+title+'</button>');
 return '<nav class="collect-tabs" aria-label="Коллекции">'+links.join('')+
  '<a href="/workshop"'+(workshop?' aria-current="page"':'')+'>Мастерская</a></nav>';
}

export const collectionNavCss=String.raw`
body :is(.collections-main,.workshop-main) nav.collect-tabs{display:flex;justify-content:flex-start;align-items:center;gap:6px clamp(14px,2vw,34px);flex-wrap:wrap;margin:0 0 16px;padding:0;border-bottom:1px solid #342b45;background:none;box-shadow:none}
body :is(.collections-main,.workshop-main) nav.collect-tabs :is(a,button){display:inline-flex;align-items:center;justify-content:center;margin:0;min-height:44px;padding:9px 0!important;flex:none;border:none!important;border-radius:0!important;background:none!important;box-shadow:none!important;text-decoration:none;color:#e3dded;font:650 clamp(13px,1.08vw,16px)/1.25 system-ui;cursor:pointer}
body :is(.collections-main,.workshop-main) nav.collect-tabs :is([aria-selected=true],[aria-current=page],a:hover,button:hover){background:none!important;color:#d39aff;box-shadow:inset 0 -3px #be77ff!important}
body :is(.collections-main,.workshop-main) nav.collect-tabs a[href="/workshop"]{color:#e2baff}
@media(min-width:1180px){
 body:is(.collections-page,:has(.workshop-main))[data-ds-shared-header]>.ds-new-header>.ds-header-right{gap:4px}
 body:is(.collections-page,:has(.workshop-main))[data-ds-shared-header]>.ds-new-header>.ds-header-right>.ds-header-balance{min-width:72px}
 body:is(.collections-page,:has(.workshop-main))[data-ds-shared-header]>.ds-new-header>.ds-brand{font-size:19px;gap:4px}
 body:is(.collections-page,:has(.workshop-main))[data-ds-shared-header]>.ds-new-header{padding:9px 12px;gap:7px;min-height:60px}
 body:is(.collections-page,:has(.workshop-main))[data-ds-shared-header]>.ds-new-header>nav{order:0;flex:1 1 0;gap:4px;flex-wrap:wrap;justify-content:center}
 body:is(.collections-page,:has(.workshop-main))[data-ds-shared-header]>.ds-new-header :is(nav>a,.ds-more>summary,.ds-header-right>a:not(.ds-header-avatar)){padding:6px clamp(4px,.37vw,9px);min-height:34px;font-size:clamp(11px,.86vw,15px)}
}
@media(max-width:740px){
 body :is(.collections-main,.workshop-main) nav.collect-tabs{gap:0 12px;justify-content:center}
 body :is(.collections-main,.workshop-main) nav.collect-tabs :is(a,button){min-height:36px;font-size:12px}
}
`;
