type Choice={value:string};
type Menu={menuItem?:Choice|Choice[]}|null;
type FleetVehicle={anio:number;marca:{nombre:string};modelo:{nombre:string};ficha?:{
 traccion?:string;motor_litros?:number;
}};
export type VehicleReference={id:string;liters:number;cylinders:number;mpg:number;fuel:string;drive:string};
const source='https://www.fueleconomy.gov/ws/rest/vehicle/';
const normalize=(value:string)=>value.trim().toLowerCase();
const variants=['',' fwd',' rwd',' awd',' 2wd',' 4wd'];

async function fuelEconomy<T>(path:string,signal:AbortSignal):Promise<T>{
 const response=await fetch(source+path,{headers:{Accept:'application/json'},signal,redirect:'manual'});
 if(!response.ok)throw new Error('Vehicle reference unavailable');
 return await response.json() as T;
}

function choices(menu:Menu){
 const entries=menu?.menuItem;
 return Array.isArray(entries)?entries:entries?[entries]:[];
}

export async function vehicleReferences(db:D1Database,vehicle:FleetVehicle):Promise<VehicleReference[]>{
 const year=String(vehicle.anio),make=vehicle.marca.nombre,model=vehicle.modelo.nombre;
 const drive=normalize(vehicle.ficha?.traccion??''),engine=Number(vehicle.ficha?.motor_litros)||null;
 const key='vehicle_specs/'+JSON.stringify([year,make,model,drive,engine]);
 const cached=await db.prepare('SELECT data FROM settings WHERE key=?').bind(key).first<{data:string}>();
 const entry=cached?JSON.parse(cached.data) as {until:number;references:VehicleReference[]}:null;
 if(entry&&entry.until>Date.now())return entry.references;

 const signal=AbortSignal.timeout(6000);
 const query=new URLSearchParams({year,make});
 const models=choices(await fuelEconomy<Menu>('menu/model?'+query,signal))
  .filter(item=>variants.some(suffix=>normalize(item.value)===normalize(model)+suffix));
 const lists=await Promise.all(models.map(item=>{
  const params=new URLSearchParams(query);
  params.set('model',item.value);
  return fuelEconomy<Menu>('menu/options?'+params,signal);
 }));
 const ids=[...new Set(lists.flatMap(list=>choices(list).map(item=>item.value)))].filter(id=>/^\d{1,8}$/.test(id));
 if(ids.length>12)return [];
 const records=await Promise.all(ids.map(async id=>{
  const row=await fuelEconomy<{displ:number;cylinders:number;comb08:number;fuelType1:string;drive:string}>(id,signal);
  return {id,liters:Number(row.displ),cylinders:Number(row.cylinders),mpg:Number(row.comb08),fuel:row.fuelType1,drive:row.drive};
 }));
 const drives:Record<string,string[]>={fwd:['front-wheel drive'],awd:['all-wheel drive'],rwd:['rear-wheel drive'], '4wd':['4-wheel drive','part-time 4-wheel drive']};
 const referenceDrives=drives[drive];
 const references=records.filter(row=>row.liters>0&&row.cylinders>0&&typeof row.drive==='string'&&typeof row.fuel==='string'
  &&(!referenceDrives||referenceDrives.includes(normalize(row.drive)))&&(!engine||row.liters===engine));
 await db.prepare('INSERT INTO settings(key,data) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data')
  .bind(key,JSON.stringify({until:Date.now()+(references.length?604_800_000:3_600_000),references})).run();
 return references;
}
