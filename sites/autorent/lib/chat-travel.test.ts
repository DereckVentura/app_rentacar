import assert from 'node:assert/strict';
import test from 'node:test';
import { travelDestination, travelLink } from './chat-travel';

test('opens a driving route between recognized places', () => {
  const result = travelLink('¿Cómo llego desde San Miguel hasta El Cuco?');
  assert.ok(result);
  const url = new URL(result.url);
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.pathname, '/maps/dir/');
  assert.equal(url.searchParams.get('origin'), 'san miguel, El Salvador');
  assert.equal(url.searchParams.get('destination'), 'el cuco, El Salvador');
  assert.equal(url.searchParams.get('travelmode'), 'driving');
});

test('leaves the starting point for Maps when the origin is private or unsupported', () => {
  const result = travelLink('Ruta desde mi casa calle 123 a La Unión');
  assert.ok(result);
  assert.equal(new URL(result.url).searchParams.get('origin'), null);
  assert.equal(new URL(result.url).searchParams.get('destination'), 'la union, El Salvador');
  assert.ok(!result.url.includes('123'));
  assert.equal(travelLink('Ruta desde San Miguel hasta París'), null);
});

test('links to the official forecast for Salvadoran trips only', () => {
  assert.equal(travelLink('¿Va a llover en Conchagua?')?.url,
    'https://www.snet.gob.sv/ver/meteorologia/pronostico/');
  assert.equal(travelLink('Clima de París'), null);
});

test('tourist lookups require complete place names', () => {
  assert.equal(travelDestination('Quiero visitar La Unión'), 'La_Unión_(El_Salvador)');
  assert.equal(travelDestination('Turismo en San Miguelito'), null);
  assert.equal(travelLink('¿Qué visitar en la Ruta de las Flores?'), null);
});
