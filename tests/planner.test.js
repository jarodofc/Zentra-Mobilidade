const test = require('node:test');
const assert = require('node:assert/strict');
const { candidates, direct, searchStops, rank } = require('../public/planner.js');
const origin = { id: 1, name: 'Av. Antônio Carlos', lines: ['A', 'B', 'A'] };
const destination = { id: 3, name: 'Praça da Estação', lines: ['B', 'C'] };
const path = (ids, reliable = true) => ({
  d: 0, to: 'Centro', reliable,
  stops: ids.map((id, i) => [id, 100 * i, 60 * i])
});
test('Busca por nome sem acentos e por número de ponto', () => {
  assert.deepEqual(searchStops([origin, destination], 'antonio carlos'), [origin]);
  assert.deepEqual(searchStops([origin, destination], 'praca'), [destination]);
  assert.deepEqual(searchStops([origin, { ...destination, id: 123 }], '123')[0].id, 123);
});
test('Candidatos não duplicam linhas nem aceitam o mesmo ponto', () => {
  assert.deepEqual(candidates(origin, destination), ['B']);
  assert.deepEqual(candidates(origin, origin), []);
});
test('Só indica itinerários com embarque antes do desembarque', () => {
  const options = direct('B', [path([3, 2, 1]), path([1, 2, 3])], 1, 3);
  assert.equal(options.length, 1);
  assert.deepEqual(options[0], { code: 'B', pathIndex: 1, board: 0, alight: 2, stops: 2, minutes: 2, to: 'Centro', direction: 0 });
});
test('Aceita itinerário circular e seleciona o embarque válido mais próximo', () => {
  const option = direct('B', [path([3, 1, 2, 1, 3])], 1, 3)[0];
  assert.equal(option.board, 3);
  assert.equal(option.alight, 4);
  assert.equal(option.stops, 1);
});
test('Não informa duração para percurso inconsistente e ordena por paradas', () => {
  const options = direct('B', [path([1, 2, 3]), path([1, 3], false)], 1, 3);
  assert.equal(rank(options)[0].minutes, null);
  assert.equal(rank(options)[0].stops, 1);
});
test('Itinerários GTFS reais contêm uma rota direta para pontos consecutivos', () => {
  const { lines } = require('../public/dados/linhas.json');
  const points = new Map(require('../public/dados/pontos.json').map(([id, name, x, y, lines]) => [id, {id, name, lines}]));
  for (const [code] of lines) {
    const data = require('../public/dados/' + code + '.json');
    const variant = data.find((p) => p.stops.length > 1 && p.stops[0][0] !== p.stops[1][0]);
    if (!variant) continue;
    const a = variant.stops[0][0], b = variant.stops[1][0];
    assert(candidates(points.get(a), points.get(b)).includes(code));
    assert(direct(code, data, a, b).some((p) => p.stops === 1));
  }
});
