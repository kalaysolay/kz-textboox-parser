import test from 'node:test';
import assert from 'node:assert/strict';
import { createShapeRenderers } from '../lib/illustration-shapes.js';

const texts = [];
const R = createShapeRenderers({
  STYLE: { bg: '#fff', stroke: '#000', strokeMuted: '#555', fillSoft: 'soft', fillSoftB: 'softB', fillOverlap: 'ov', strokeWidth: 2 },
  text: (x, y, label) => {
    texts.push({ x, y, label });
    return `<text x="${x}" y="${y}">${String(label).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
  },
});
const render = (scene) => {
  texts.length = 0;
  return { ...R[scene.kind](scene), texts: texts.map((t) => t.label) };
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const lines = (body) => [...body.matchAll(/<line x1="([\d.e+-]+)" y1="([\d.e+-]+)" x2="([\d.e+-]+)" y2="([\d.e+-]+)"/g)].map((m) => m.slice(1).map(Number));

test('circle: points sit exactly where the angle and t say', () => {
  const { body } = render({ kind: 'circle', cx: 200, cy: 180, radius: 100, points: [{ id: 'A', deg: 90 }, { id: 'K', deg: 0, t: 1.5 }] });
  assert.match(body, /<circle cx="200" cy="80(\.0+\d)?" r="4"/);
  assert.match(body, /<circle cx="350" cy="180" r="4"/);
});

test('circle: diameter label stays centred or is refused', () => {
  const base = { kind: 'circle', points: [{ id: 'A', deg: 180 }, { id: 'B', deg: 0 }], segments: [{ from: 'A', to: 'B', label: '8 см' }] };
  render(base);
  assert.equal(texts.find((t) => t.label === '8 см').x, 210);
});

test('sector and pie: angular sizes are exact', () => {
  const ends = (body) => lines(body).map(([x1, y1, x2, y2]) => (Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI);
  const [a, b] = ends(render({ kind: 'sector', sectors: [{ fromDeg: 20, toDeg: 90, shade: true }] }).body);
  close(a, 20);
  close(b, 90);
  const pie = render({ kind: 'pie_chart', cx: 230, cy: 180, radius: 100, slices: [{ value: 1 }, { value: 3 }] }).body;
  // coordinates rounded only for comparison: trigonometry leaves binary tails
  const rounded = pie.replace(/\d+\.\d+/g, (n) => String(Number(Number(n).toFixed(6))));
  assert.ok(rounded.includes('M 230 180 L 330 180 A 100 100 0 0 0 230 80 Z'));
  assert.ok(rounded.includes('M 230 180 L 230 80 A 100 100 0 1 0 330 180 Z'));
});

test('protractor: 181 ticks, both scales, arm at the exact angle, no measure printed', () => {
  const out = render({ kind: 'protractor', rays: [{ deg: 0, label: 'A' }, { deg: 37, label: 'B' }] });
  assert.equal(lines(out.body).length, 181 + 2 + 2);
  const [x1, y1, x2, y2] = lines(out.body).at(-1);
  close((Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI, 37);
  assert.ok(!out.texts.includes('37') && !out.body.includes('37°'));
  assert.equal(out.texts.filter((t) => t === '90').length, 2);
});

test('line chart: ticks are linear and values stay hidden by default', () => {
  const scene = { kind: 'line_chart', categories: ['I', 'II', 'III'], series: [{ values: [3, 0, 9] }], yStep: 3 };
  const out = render(scene);
  const y = (v) => texts.find((t) => t.label === v).y;
  close(y('0') - y('3'), y('6') - y('9'));
  assert.equal(out.texts.filter((t) => t === '3').length, 1);
  assert.equal(render({ ...scene, showValues: true }).texts.filter((t) => t === '3').length, 2);
});

test('table: cells escaped, decimal comma, empty cells allowed', () => {
  const out = render({ kind: 'table', rows: [['<b>', 7.5], [null, 2]] });
  assert.ok(out.body.includes('&lt;b>'));
  assert.ok(out.texts.includes('7,5'));
});

test('bad scenes are rejected, not drawn', () => {
  const bad = [
    [{ kind: 'circle', raduis: 10 }, /unknown field/],
    [{ kind: 'circle', points: [{ id: 'A', deg: 0, t: 0.97 }] }, /looks like/],
    [{ kind: 'circle', segments: [{ from: 'O', to: 'Z' }] }, /no point/],
    [{ kind: 'circle', points: [{ id: 'A', deg: '30' }] }, /number expected/],
    [{ kind: 'circle', points: [{ id: 'A', deg: 0 }, { id: 'B', deg: 0 }] }, /coincides/],
    [{ kind: 'circle', width: 160, height: 160, radius: 70, points: [{ id: 'WWWWWWWWWWWWWWWW', deg: 0 }] }, /without overlap/],
    [{ kind: 'sector', sectors: [{ fromDeg: 0, toDeg: 90 }, { fromDeg: 45, toDeg: 100 }] }, /overlaps/],
    [{ kind: 'sector', sectors: [{ fromDeg: 90, toDeg: 0 }] }, /3\.\.360/],
    [{ kind: 'pie_chart', total: 100, slices: [{ value: 40 }, { value: 40 }] }, /add up/],
    [{ kind: 'pie_chart', showPercent: true, slices: [{ value: 1 }, { value: 2 }] }, /rounded/],
    [{ kind: 'table', rows: [[1, 2], [3]] }, /2 cells expected/],
    [{ kind: 'table', rows: [['Это предложение слишком длинное']] }, /longer than/],
    [{ kind: 'line_chart', categories: ['a', 'b'], series: [{ values: [1] }] }, /values expected/],
    [{ kind: 'line_chart', categories: ['a', 'b'], series: [{ values: [1, 7] }], yStep: 5 }, /cannot be read/],
    [{ kind: 'line_chart', categories: ['a', 'b'], series: [{ values: [1, 7] }], yStep: 1, yMax: 5 }, /outside the y axis/],
    [{ kind: 'protractor', rays: [{ deg: 200 }] }, /outside 0\.\.180/],
    [{ kind: 'protractor', showDegree: true }, /unknown field/],
  ];
  for (const [scene, message] of bad) assert.throws(() => render(scene), message, JSON.stringify(scene));
});

test('fraction_grid: cells and shading are exact, bad input is refused', () => {
  const rects = (scene) => [...render({ kind: 'fraction_grid', ...scene }).body.matchAll(/<rect [^>]*fill="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(rects({ cols: 9, shaded: 4 }), [...Array(4).fill('softB'), ...Array(5).fill('none')]);
  assert.deepEqual(rects({ cols: 2, rows: 2, shaded: [{ row: 1, col: 1 }] }), ['none', 'none', 'none', 'softB']);
  for (const bad of [{ cols: 4 }, { cols: 4, shaded: 5 }, { cols: 1, shaded: 0 }, { cols: 2.5, shaded: 1 }, { cols: 4, shaded: 1, label: 'x' },
    { cols: 4, shaded: [{ row: 0, col: 4 }] }, { cols: 4, shaded: [{ row: 0, col: 0 }, { row: 0, col: 0 }] }, { cols: 24, shaded: 1, width: 200 }]) {
    assert.throws(() => render({ kind: 'fraction_grid', ...bad }), JSON.stringify(bad));
  }
});
