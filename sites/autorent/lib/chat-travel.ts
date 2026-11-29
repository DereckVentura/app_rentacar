const destinations:Record<string,string> = {
 'conchagua':'Conchagua','el cuco':'El_Cuco_(El_Salvador)','la union':'La_Unión_(El_Salvador)',
 'san miguel':'San_Miguel_(El_Salvador)','golfo de fonseca':'Golfo_de_Fonseca',
 'lago de coatepeque':'Lago_de_Coatepeque','ruta de las flores':'Ruta_de_las_Flores',
};
const normalize=(input:string)=>input.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const knownPlace=(query:string)=>Object.keys(destinations).find(name=>new RegExp(`\\b${name}\\b`).test(query));

export function travelLink(input:string){
 const query=normalize(input);
 if(/\b(clima|pronostico|llover|lluvia|tiempo meteorologico)\b/.test(query)&&
   (knownPlace(query)||/\bel salvador\b/.test(query))){
  return {
   text:'Consulta el pronóstico oficial y su período de vigencia para la zona de tu viaje.',
   url:'https://www.snet.gob.sv/ver/meteorologia/pronostico/',
   label:'Pronóstico del MARN',
  };
 }
 if(!/\b(como (?:llego|llegar|ir)|indicaciones|ruta (?:desde|hacia|para|a)|direcciones (?:para|a))\b/.test(query))return null;
 const fromTo=query.match(/\b(?:desde|de)\s+(.+?)\s+(?:hasta|hacia|a)\s+(.+)/);
 const destination=knownPlace(fromTo?.[2]??query);
 const origin=fromTo?knownPlace(fromTo[1]):undefined;
 if(!destination)return null;
 const maps=new URL('https://www.google.com/maps/dir/');
 maps.search=new URLSearchParams({
  api:'1',
  destination:`${destination}, El Salvador`,
  travelmode:'driving',
  ...(origin&&origin!==destination?{origin:`${origin}, El Salvador`}:{}),
 }).toString();
 return {
  text:origin&&origin!==destination
   ?'Abre Google Maps para consultar la ruta en carro, la distancia y la duración estimada.'
   :'Abre Google Maps y elige el punto de salida para consultar la ruta en carro.',
  url:maps.href,
  label:'Abrir ruta en Google Maps',
 };
}

export function travelDestination(input:string){
 const query=normalize(input);
 if(!/\b(visitar|turismo|turistico|playa|destino|viaje|conocer|paseo)\b/.test(query))return null;
 const name=knownPlace(query);
 return name?destinations[name]:null;
}
export async function travelSummary(db:D1Database,slug:string){
 const setting=await db.prepare("SELECT data FROM settings WHERE key='chat_travel_enabled'").first<{data:string}>();
 if(setting?.data!=='true'||!Object.values(destinations).includes(slug))return null;
 const url='https://es.wikipedia.org/wiki/'+encodeURIComponent(slug);
 const cacheKey='travel_cache/'+slug;
 const cached=await db.prepare('SELECT data FROM settings WHERE key=?').bind(cacheKey).first<{data:string}>();
 const entry=cached?JSON.parse(cached.data):null;
 if(entry?.until>Date.now())return {text:entry.text,url};
 const source=new URL('https://es.wikipedia.org/w/api.php');
 source.search=new URLSearchParams({action:'query',prop:'extracts',exintro:'1',explaintext:'1',exchars:'450',titles:slug,formatversion:'2',format:'json'}).toString();
 try{
  const response=await fetch(source,{redirect:'manual',signal:AbortSignal.timeout(3500),headers:{
   Accept:'application/json','User-Agent':'AutoRentTravel/1.0 (https://autorent-molina.lovosdavid.chatgpt.site/)',
  }});
  if(!response.ok)return null;
  const data=await response.json() as {query?:{pages?:{extract?:string}[]}};
  const text=data.query?.pages?.[0]?.extract?.trim().slice(0,450);
  if(!text)return null;
  await db.prepare('INSERT INTO settings(key,data) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data')
   .bind(cacheKey,JSON.stringify({text,until:Date.now()+86_400_000})).run();
  return {text,url};
 }catch{return null;}
}
