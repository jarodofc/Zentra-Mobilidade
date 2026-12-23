const test = require('node:test');
const assert = require('node:assert/strict');
const { clock, parseCSV, merge, valid } = require('../lib/feed.js');
const { planned, match, minutes } = require('../public/travel.js');
const sample = ['33101', '5106', -19.9123, -43.9612, 1798035090, 80, 17, '1', 0, 14790427, 0, 2, 1350];
test('Hora local de BH no arquivo CSV', () => {
  assert.equal(clock('20261223111130'), Date.parse('2026-12-23T11:11:30-03:00') / 1000);
  assert.equal(clock(''), 0);
});
test('NL decodifica a linha e EV identifica o evento', () => {
  const value = '105;20261223111130;-19,9123;-43,9612;33101;17;307;80;1;1350';
  const t = clock('20261223111130');
  const data = parseCSV(value, new Map([[307, ['5106', '1']]]), t + 25);
  assert.equal(data.length, 1);
  assert.deepEqual(data[0].slice(0, 4), sample.slice(0, 4));
  assert.equal(parseCSV(value, new Map(), t).length, 0);
  assert.equal(parseCSV(value.replace(/^105/, '100'), new Map([[307, ['5106', '1']]]), t).length, 0);
});
test('Não publica sinal antigo, implausível ou fora da região', () => {
  const t = sample[4];
  assert.equal(valid(sample, t + 149), true);
  assert.equal(valid(sample, t + 154), false);
  assert.equal(valid(sample, t - 40), false);
  const v = [...sample];
  v[2] = 0;
  assert.equal(valid(v, t), false);
});
test('Uma posição por carro, com prioridade ao GPS recente', () => {
  const v = [...sample];
  v[4] -= 19;
  v[10] = 1;
  v[9] = 123;
  const a = merge([[sample], [v]]);
  assert.equal(a.length, 1);
  assert.equal(a[0][9], 123);
  assert.equal(a[0][4], sample[4]);
});
test('Previsão exige ponto à frente, percurso válido e sinal recente', () => {
  const q = {
    path: [
      [-19.9123, -43.9632, 0],
      [-19.9123, -43.9612, 200],
      [-19.9123, -43.9592, 400],
    ],
    k: '1',
    d: 0,
    stops: [
      [1, 0, 0, '', 1],
      [2, 200, 60, '', 2],
      [3, 400, 360, '', 3],
    ],
  };
  const m = match(sample, [q]),
    t = sample[4];
  assert.equal(minutes(m, 0, t), null);
  assert.equal(minutes(m, 2, t), 5);
  assert.equal(minutes(m, 2, t + 96), null);
  q.reliable = false;
  assert.equal(minutes(m, 2, t), null);
});
test('Calendário respeita o dia de BH, exceções e viagens após 24h', () => {
  const d = {
    services: { a: { days: '1111111', start: '20240101', end: '20301231', exceptions: {} } },
    times: [[{ a: [0, 65, 90, 1450] }]],
  };
  const t = Date.parse('2026-12-23T00:05:00-03:00') / 1000;
  assert.deepEqual(planned(d, 0, 0, t), ['00:10', '01:05', '01:30']);
  d.services.a.exceptions['20261223'] = 2;
  assert.deepEqual(planned(d, 0, 0, t), ['00:10']);
});
test('Os itinerários têm geometria, pontos, horários e referências válidas', () => {
  const lines = require('../public/dados/linhas.json'),
    stops = new Map(require('../public/dados/pontos.json').map((x) => [x[0], x]));
  assert(lines.lines.length > 250);
  assert.equal(lines.count, stops.size);
  let total = 0,
    invalid = 0;
  for (const [code] of lines.lines) {
    const paths = require('../public/dados/' + code + '.json'),
      tt = require('../public/dados/h-' + code + '.json');
    assert.equal(paths.length, tt.times.length);
    assert.equal(tt.version, lines.version);
    paths.forEach((path, i) => {
      total++;
      if (!path.reliable) invalid++;
      assert(path.path.length >= 2);
      assert(path.stops.length > 0);
      assert.equal(path.stops.length, tt.times[i].length);
      path.stops.forEach(([id], j) => {
        assert(stops.get(id)[4].includes(code));
        assert(Object.keys(tt.times[i][j]).length > 0);
      });
    });
  }
  console.log({ lines: lines.lines.length, stops: stops.size, total, invalid });
});
