import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chatDateRange} from './chat-dates';

const november=Date.parse('2026-11-24T10:00:00-06:00');

test('entiende la pregunta del cliente y toma enero como el próximo enero',()=>{
  const expected={start:'2027-01-10',end:'2027-01-21',afterEnd:'2027-01-22'};
  assert.deepEqual(chatDateRange('Hola cuales vehiculos tienen disponibles para el 10 enero hasra el 21 de enero',november),expected);
  assert.deepEqual(chatDateRange('¿Qué vehículos tienen del 10 al 21 de enero?',november),expected);
  assert.deepEqual(chatDateRange('¿Y del 10/01 al 21/01/2027?',november),expected);
});

test('admite rangos de fin de año y conserva el último día completo',()=>{
  assert.deepEqual(chatDateRange('entre el 28 de diciembre y el 3 de enero',november),{
    start:'2026-12-28',end:'2027-01-03',afterEnd:'2027-01-04',
  });
  assert.deepEqual(chatDateRange('del 2026-12-31 al 2026-12-31',november),{
    start:'2026-12-31',end:'2026-12-31',afterEnd:'2027-01-01',
  });
});

test('pide aclaración si faltan datos o si el rango no se puede reservar',()=>{
  for(const text of [
    'del 10 al 21', 'del 29 al 31 de febrero', 'del 21 al 10 de enero',
    'del 4 al 5 de marzo de 2026', 'del 1 de enero al 9 de junio',
    'del 10 al 21 de enero a las 9:00',
  ]){
    assert.ok(chatDateRange(text,november)&&'problem' in chatDateRange(text,november)!,text);
  }
  assert.equal(chatDateRange('¿Cuánto cuesta un alquiler?',november),null);
});
