import assert from 'node:assert/strict';
import {test} from 'node:test';
import {editVehicle, FleetError} from './fleet-admin';
import {parseMileage} from './mileage';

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
