export const catalogCss=String.raw`
body.collections-page[data-dropso-shell]{background:#0e0e19!important;color:#faf8ff}
body.collections-page main.collections-main{width:100%!important;max-width:1450px!important;margin:auto!important;padding:12px clamp(14px,2.4vw,36px) 96px!important}
body.collections-page main [hidden]{display:none!important}
body.collections-page .collections-main .collect-hero{
 display:flex;justify-content:flex-start!important;position:relative;isolation:isolate;overflow:hidden;align-items:center;min-height:clamp(144px,14vw,200px);padding:22px 4%;margin:0 0 18px;border:0;border-radius:16px;box-shadow:none;
 background:radial-gradient(ellipse at 79% 100%,#b55cfaab,transparent 35%),linear-gradient(15deg,transparent 52%,#69259c77 56%,transparent 61%),linear-gradient(172deg,transparent 57%,#8720c955 76%,transparent 87%),linear-gradient(18deg,#411865,#141127 57%,#23103d)
}
body.collections-page .collect-hero .collect-hero-copy{position:relative;width:65%;margin:0 auto 0 0!important;z-index:1}
body.collections-page .collect-hero .collect-hero-copy h1{font:900 clamp(28px,3.8vw,56px)/1.1 system-ui;letter-spacing:-.04em;margin:0 0 10px;color:#fff;text-align:left}
body.collections-page .collect-hero .collect-hero-copy p{font-size:clamp(14px,1.44vw,21px);line-height:1.35;color:#e2cdf8;text-align:left;margin:0;max-width:none}
body.collections-page .collect-hero img.collect-hero-art{position:absolute;display:block;width:31%;height:120%;right:5%;top:1%;object-fit:contain;filter:drop-shadow(0 5px 22px #ac55fd88)}
body.collections-page #collectFilters{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0}
#collectFilters #collectSearch{min-width:0;flex:3 1 32%}
body.collections-page #collectFilters :is(input,select,button),#collectMore select{background:#1c192b!important;border:1px solid #3c3552!important;color:#f3eefb;box-shadow:none!important;border-radius:11px;font-size:14px;padding:12px;width:auto;min-width:0;max-width:100%;text-overflow:ellipsis}
body.collections-page #collectFilters select{flex:1 1 15%}
body.collections-page #collectFilters .collect-submit{display:none}
body.collections-page #collectMore{display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:12px;background:#1a1628;border-radius:12px}
#collectMore label{display:flex;align-items:center;gap:8px;font-size:14px}
body.collections-page #collectRarityBar{display:flex;align-items:center;justify-content:flex-start;gap:10px;flex-wrap:wrap;margin:15px 0;padding:0;border:none;box-shadow:none;background:none}
body.collections-page #collectRarityBar strong{margin:0}
#collectRarityBar button[aria-pressed=true]{background:linear-gradient(140deg,#ac61fe,#6420bf)!important;color:white}
body.collections-page .collections-main .collect-overview{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin:0 0 16px;padding:0 0 10px;border:0;border-bottom:1px solid #2e2a41;border-radius:0;background:none;box-shadow:none}
body.collections-page .collect-overview :is(.collect-wallet,.collect-overview-count){display:flex;align-items:center;gap:6px;border:0;padding:0;background:none;box-shadow:none;margin:0;font-size:14px}
body.collections-page .collect-overview :is(b,strong){font-size:16px}
body.collections-page #collectContent{scroll-margin-top:90px}
body.collections-page #collectContent .collect-section{background:none;border:0;box-shadow:none;padding:0;margin:20px 0 26px}
body.collections-page #collectContent .collect-section+.collect-section{padding-top:18px;border-top:1px solid #302b3e}
body.collections-page #collectContent .collect-section-head h2{color:#faf8ff;font-size:clamp(18px,1.9vw,26px)}
body.collections-page #collectContent .collect-grid[data-kind]{grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(10px,1.1vw,17px)}
body.collections-page #collectContent .collect-grid[data-kind] .collect-card{background:radial-gradient(ellipse at 55% 34%,#28233c88,transparent 65%),#171624;border:1px solid #39334e;border-radius:15px;box-shadow:none;padding:12px;gap:6px}
body.collections-page #collectContent .collect-grid[data-kind] .collect-card:hover{border-color:var(--rare)}
body.collections-page #collectContent .collect-grid[data-kind] .collect-art-frame{margin:0;aspect-ratio:1.32;background:none;overflow:hidden}
body.collections-page #collectContent .collect-grid[data-kind] .collect-art-frame img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;padding:7px 4px 0}
body.collections-page #collectContent .collect-grid[data-kind] .collect-rarity{position:absolute;top:10px;left:10px;background:#121023ed;max-width:calc(100% - 51px);font-size:11px;letter-spacing:0;text-transform:capitalize;padding:3px 6px}
body.collections-page #collectContent .collect-grid[data-kind] h3{margin:0;font-size:clamp(15px,1.25vw,19px);line-height:1.25;overflow-wrap:anywhere;min-height:0}
body.collections-page #collectContent .collect-grid[data-kind] .collect-group{min-height:0;font-size:13px;color:#c7c0d8;overflow-wrap:anywhere}
body.collections-page #collectContent .collect-grid[data-kind] .collect-price{flex-wrap:wrap;font-size:16px;margin-top:auto;padding-top:6px}
.collect-price small,.collect-price s{font-size:12px}
body.collections-page #collectContent .collect-grid[data-kind] .collect-actions{display:flex!important;gap:6px;flex-wrap:nowrap}
body.collections-page #collectContent .collect-grid[data-kind] .collect-actions .collect-primary{flex:1 1 auto;padding:8px 4px!important;font-size:14px}
body.collections-page #collectContent .collect-card .collect-actions .collect-info{position:absolute;top:6px;right:6px;min-height:30px;width:30px;height:30px;padding:0!important;font-size:18px;color:#d4cae5;box-shadow:none!important;background:#181423bb!important;border:0!important}
body.collections-page #collectContent .collect-card .collect-actions .collect-gift{flex:0 0 38px;padding:0!important}
body.collections-page #collectContent .collect-grid[data-kind] .collect-primary:disabled{background:#302b41!important;color:#c8bfd9;opacity:1}
body.collections-page .collect-page-controls{display:flex;justify-content:center;align-items:center;gap:14px}
@media(min-width:880px){
 body.collections-page #collectContent .collect-grid[data-kind=unlimited] .collect-card.compact-price .collect-price{position:absolute;bottom:12px;left:9px;min-height:38px;max-width:32%;font-size:14px;gap:3px;padding:0}
 body.collections-page #collectContent .collect-grid[data-kind=unlimited] .collect-card.compact-price .collect-actions{padding-left:34%}
}
@media(max-width:879px){body.collections-page #collectContent .collect-grid[data-kind]{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:759px){body.collections-page #collectContent .collect-grid[data-kind]{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(min-width:880px) and (max-width:1100px){
 body.collections-page #collectContent .collect-grid[data-kind] .collect-card{padding:8px;gap:5px}
 body.collections-page #collectContent .collect-grid[data-kind] .collect-actions .collect-primary{font-size:12px}
 body.collections-page #collectContent .collect-card .collect-actions .collect-gift{flex-basis:30px}
 body.collections-page #collectContent .collect-grid[data-kind=unlimited] .collect-card.compact-price .collect-price{bottom:8px;font-size:12px}
}
@media(max-width:700px){
 body.collections-page #collectFilters{gap:7px}
 body.collections-page #collectFilters.catalog-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
 body.collections-page #collectFilters.catalog-tools #collectSearch{grid-column:1/-1}
 body.collections-page #collectFilters.catalog-tools #collectMoreToggle{grid-column:1/-1;min-height:36px}
 body.collections-page .collections-main .collect-hero{min-height:128px;padding:14px 12px}
 body.collections-page .collect-hero .collect-hero-copy{width:62%}
 body.collections-page .collect-hero .collect-hero-copy h1{font-size:clamp(21px,6.2vw,28px)}
 body.collections-page .collect-hero .collect-hero-copy p{font-size:13px}
 body.collections-page #collectContent .collect-section-head p{display:none}
 body.collections-page #collectFilters #collectSearch{flex-basis:100%;font-size:16px}
 body.collections-page #collectFilters :is(select,button){padding:9px 5px;font-size:12px}
 body.collections-page #collectRarityBar{gap:6px}
 body.collections-page #collectRarityBar button{padding:5px 8px;font-size:12px}
 body.collections-page .collect-hero img.collect-hero-art{width:33%;right:1%;height:95%}
 body.collections-page .collect-overview :is(.collect-wallet,.collect-overview-count){font-size:12px}
}
@media(max-width:600px){
 body.collections-page #collectContent .collect-grid[data-kind]{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 body.collections-page #collectContent .collect-grid[data-kind] .collect-card{padding:8px;gap:4px}
 body.collections-page #collectContent .collect-grid[data-kind] .collect-art-frame{aspect-ratio:1;margin-top:8px}
 body.collections-page #collectContent .collect-grid[data-kind] .collect-rarity{font-size:10px;left:6px;top:7px}
 body.collections-page #collectContent .collect-grid[data-kind] .collect-actions .collect-primary{font-size:12px;overflow-wrap:anywhere}
}
`;
