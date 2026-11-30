import assert from 'node:assert/strict';
import {test} from 'node:test';
import {editVehicle, FleetError} from './fleet-admin';
import {formatMileage, mileageInputDigits, parseMileage} from './mileage';

test('valida los límites al guardar el kilometraje y conserva un dato omitido',()=>{
  const body={marca:'Mitsubishi',modelo:'Outlander',categoria:'SUV',anio:2017};
  const categories=[{id:1,nombre:'SUV'}];
  assert.equal(editVehicle({...body,kilometraje:'999999'},{},[],categories).kilometraje,999999);
  assert.equal(editVehicle({...body,kilometraje:''},{},[],categories).kilometraje,null);
  assert.equal(editVehicle(body,{kilometraje:1000000},[],categories).kilometraje,1000000);
  assert.equal(parseMileage(0),0);
  for(const kilometraje of ['1000000',1000000,-1,12.5,'1e4','999.999',false]){
    assert.equal(parseMileage(kilometraje),null);
    assert.throws(()=>editVehicle({...body,kilometraje},{},[],categories),FleetError);
  }
});

test('solo incrementa lecturas explícitas y formatea miles en el campo',()=>{
  const body={marca:'Mitsubishi',modelo:'Outlander',categoria:'SUV',anio:2017};
  const categories=[{id:1,nombre:'SUV'}], previous={kilometraje:125430};
  for(const kilometraje of [125429,125430,null,'']){
    assert.throws(()=>editVehicle({...body,kilometraje},previous,[],categories),{status:409});
  }
  assert.equal(editVehicle(body,previous,[],categories).kilometraje,125430);
  assert.equal(editVehicle({...body,kilometraje:125431},previous,[],categories).kilometraje,125431);
  assert.equal(formatMileage('125430'),'125.430');
  assert.equal(mileageInputDigits('125,430'),'125430');
  assert.equal(mileageInputDigits('125.430'),'125430');
  assert.equal(mileageInputDigits('12.5'),null);
});
