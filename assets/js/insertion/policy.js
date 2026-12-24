/* The trained policies: small networks with two layers of tanh, as they were after different amounts of practice.
 * scripts/insertion/pack.py writes them with one byte per number and one scale per row. */
import { read } from '../handover/shapes.js';
import { MOVES, READINGS } from './peg.js';

export async function loadPolicies(url) {
  const { info, data } = await read(url);
  return { ...info, sets: Object.fromEntries(Object.entries(info.sets).map(([name, set]) => [name, set.map(item => ({ ...item, act: network(data, item.at, info.hidden) }))])) };
}

export function network(data, at, hidden) {
  const sizes = [[hidden, READINGS], [hidden, hidden], [MOVES, hidden]], view = new DataView(data.buffer, data.byteOffset + at); let place = 0;
  const layers = sizes.map(([rows, columns]) => {
    const w = new Float32Array(rows * columns), b = new Float32Array(rows), scale = Array.from({ length: rows }, (_, i) => view.getFloat32(place + i * 4, true)); place += rows * 4;
    for (let i = 0; i < rows; i++) { for (let k = 0; k < columns; k++) w[i * columns + k] = view.getInt8(place++) * scale[i]; b[i] = view.getInt8(place++) * scale[i]; }
    return { rows, columns, w, b, out: new Float64Array(rows) };
  });
  /* From the readings to what the arm should do next. */
  return readings => layers.reduce((x, { rows, columns, w, b, out }, n) => {
    for (let i = 0; i < rows; i++) { let s = b[i]; for (let k = 0, j = i * columns; k < columns; k++, j++) s += w[j] * x[k]; out[i] = n < 2 ? Math.tanh(s) : s; }
    return out;
  }, readings);
}
