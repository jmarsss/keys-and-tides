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
