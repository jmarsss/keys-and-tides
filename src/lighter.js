// Lighter copies of a model. Points closer together than `cell` metres become one point, and triangles that shrink to nothing are left out.
// Points on opposite sides of a thin rod face different ways, so they stay apart and the rod keeps its thickness. The copy shares the points with the original.
import * as THREE from 'three';
/** pic: into how many squares the texture is divided; points in different squares stay apart, so pictures do not smear. rough: tell only 8 directions apart instead of 27 */
export function lighter(mesh, cell, pic, rough) {
  const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index; if (!I || !N || I.count < 600) return g;
  mesh.updateWorldMatrix(true, false); const k = mesh.isSkinnedMesh ? 1 : mesh.matrixWorld.getMaxScaleOnAxis(), c = cell / k, seen = new Map(), to = new Uint32Array(P.count), q = rough ? v => v < 0 ? 0 : 1 : v => v > .38 ? 2 : v < -.38 ? 0 : 1;
  for (let i = 0; i < P.count; i++) {
    const key = Math.floor(P.getX(i) / c) + ',' + Math.floor(P.getY(i) / c) + ',' + Math.floor(P.getZ(i) / c) + ',' + (q(N.getX(i)) * 9 + q(N.getY(i)) * 3 + q(N.getZ(i))) + (U ? ',' + Math.floor(U.getX(i) * pic) + ',' + Math.floor(U.getY(i) * pic) : '');
    const s = seen.get(key); if (s === undefined) { seen.set(key, i); to[i] = i; } else to[i] = s;
  }
  const out = [], had = new Set();
  for (let i = 0; i < I.count; i += 3) { const a = to[I.getX(i)], b = to[I.getX(i + 1)], d = to[I.getX(i + 2)]; if (a === b || b === d || a === d) continue; const id = [a, b, d].sort((x, y) => x - y).join(); if (had.has(id)) continue; had.add(id); out.push(a, b, d); }
  if (out.length > I.count * .9) return g;
  const l = new THREE.BufferGeometry(); for (const n in g.attributes) l.setAttribute(n, g.attributes[n]); l.setIndex(out); l.boundingSphere = g.boundingSphere; l.boundingBox = g.boundingBox; return l;
}
/** A simpler plant for far away: two out of five leaf cards, each larger so the plant stays just as full, and the round clumps inside with 8 triangles instead of 24 */
export function sparse(g) {
  const I = g.index.array, P = g.attributes.position, up = Int32Array.from({ length: P.count }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, parts = new Map();
  for (let i = 0; i < I.length; i += 3) { up[root(I[i + 1])] = root(I[i]); up[root(I[i + 2])] = root(I[i]); }
  for (let i = 0; i < I.length; i++) { const r = root(I[i]); if (!parts.has(r)) parts.set(r, []); parts.get(r).push(I[i]); }
  const from = [], pos = [], out = []; let n = 0;
  for (const t of parts.values()) {
    const v = [...new Set(t)], c = [0, 1, 2].map(k => v.reduce((a, i) => a + P.getComponent(i, k), 0) / v.length), put = (i, s) => { from.push(i); for (let k = 0; k < 3; k++) pos.push(c[k] + (P.getComponent(i, k) - c[k]) * s); return from.length - 1; };
    if (t.length < 60) { if (n++ % 5 > 1) continue; const m = new Map(v.map(i => [i, put(i, 1.5)])); out.push(...t.map(i => m.get(i))); continue; }
    const far = (k, s) => put(v.reduce((a, i) => (P.getComponent(i, k) - P.getComponent(a, k)) * s > 0 ? i : a), 1.12), [x, X, y, Y, z, Z] = [far(0, -1), far(0, 1), far(1, -1), far(1, 1), far(2, -1), far(2, 1)]; out.push(Y, Z, X, Y, X, z, Y, z, x, Y, x, Z, y, X, Z, y, z, X, y, x, z, y, Z, x);
  }
  // getComponent, because the file leaves gaps between some of the values
  const l = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k], s = a.itemSize, A = new Float32Array(from.length * s); from.forEach((i, j) => { for (let q = 0; q < s; q++) A[j * s + q] = k === 'position' ? pos[j * 3 + q] : a.getComponent(i, q); }); l.setAttribute(k, new THREE.BufferAttribute(A, s)); } l.setIndex(out); return l;
}
