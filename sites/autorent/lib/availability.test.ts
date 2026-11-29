import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dayFullyReserved,dayIsReserved,freeWindowLabel,pickupTime,rangeIsReserved,returnTime} from './availability';
const periods=[{inicio_utc:'2027-01-10T06:00:00Z',fin_utc:'2027-01-12T06:00:00Z'}];
test('bloquea días en UTC-6 y permite el día de devolución cuando termina a medianoche',()=>{
 assert.equal(dayIsReserved('2027-01-09',periods),false);assert.equal(dayIsReserved('2027-01-10',periods),true);assert.equal(dayIsReserved('2027-01-11',periods),true);assert.equal(dayIsReserved('2027-01-12',periods),false);
});
test('un período con extremos libres no puede atravesar una reserva',()=>{
 assert.equal(rangeIsReserved('2027-01-09T09:00:00-06:00','2027-01-13T09:00:00-06:00',periods),true);
 assert.equal(rangeIsReserved('2027-01-12T00:00:00-06:00','2027-01-13T09:00:00-06:00',periods),false);
});
test('conserva las horas libres al final del día y no abre días cubiertos por períodos contiguos',()=>{
 const booked=[{inicio_utc:'2026-11-12T04:13:00Z',fin_utc:'2026-12-01T04:13:00Z'},
  {inicio_utc:'2026-12-01T15:00:00Z',fin_utc:'2026-12-01T18:00:00Z'},
  {inicio_utc:'2026-12-01T18:00:00Z',fin_utc:'2026-12-23T15:00:00Z'}];
 assert.equal(dayFullyReserved('2026-11-29',booked),true);
 assert.equal(dayFullyReserved('2026-11-30',booked),false);
 assert.equal(freeWindowLabel('2026-11-30',booked),'22:13–24:00');
 assert.equal(dayFullyReserved('2026-12-02',booked),true);
 assert.equal(rangeIsReserved('2026-11-30T22:13:00-06:00','2026-12-01T09:00:00-06:00',booked),false);
 assert.equal(rangeIsReserved('2026-11-30T22:12:00-06:00','2026-12-01T09:00:00-06:00',booked),true);
 const now=Date.parse('2026-11-27T16:00:00-06:00');
 assert.equal(pickupTime('2026-11-29',booked,now),'');
 assert.equal(pickupTime('2026-11-30',booked,now),'22:13');
 assert.equal(returnTime('2026-11-30','2026-11-30T22:13',booked),'23:13');
 assert.equal(returnTime('2026-12-01','2026-11-30T22:13',booked,'12:00'),'09:00');
 assert.equal(returnTime('2026-12-02','2026-11-30T22:13',booked),'');
 assert.equal(pickupTime('2026-11-27',[],now),'16:01');
});
