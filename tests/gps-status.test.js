const test = require('node:test');
const assert = require('node:assert/strict');
const { read, valid } = require('../lib/feed.js');
const supplemental = require('../api/suplementar.js');
test('Identificador de GPS ausente não se transforma em ônibus fantasma', () => {
  assert.equal(valid([undefined, '1', -19.9, -43.9, 100],100), false);
});
test('Falhas nas fontes GPS não são confundidas com respostas vazias válidas', async (t) => {
  t.mock.method(global, 'fetch', async () => { throw Error('Fonte indisponível'); });
  const data = await read();
  assert.deepEqual(data.available, [false, false]);
  assert.deepEqual(data.vehicles, []);
  let payload;
  const res = { setHeader() {}, json(data) { payload = data; } };
  await supplemental({method:'GET'}, res);
  assert.deepEqual(payload.vehicles, []);
  assert.equal(payload.available, false);
});
