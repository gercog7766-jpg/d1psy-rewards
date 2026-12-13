// The bundled styles use one rule per line in many places. A complete rule with
// a single, explicitly page-scoped selector can only apply on that page.
// Preserve groups, nesting, at-rules and all other lines verbatim.
export function routeStyles(source:string,attribute:'page'|'redesign'){
  const scoped=new RegExp(String.raw`^\s*body\[data-dropso-`+attribute+String.raw`=([a-z0-9-]+)\][^,{}]*\{[^{}]*\}\s*$`);
  let previous='';
  const lines=source.split('\n').map(text=>{
    const startsRule=!previous||/[{}]$/.test(previous);
    if(text.trim())previous=text.trimEnd();
    return {text,kind:startsRule?scoped.exec(text)?.[1]:undefined};
  });
  const compiled=new Map<string,string>();
  return (kind:string)=>{
    let css=compiled.get(kind);
    if(css===undefined){
      css=lines.filter(line=>!line.kind||line.kind===kind).map(line=>line.text).join('\n');
      compiled.set(kind,css);
    }
    return css;
  };
}
