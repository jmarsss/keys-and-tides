// The fish that live around the boat. They all use the mangrove snapper's model and skeleton; each kind has its own pictures (tools/make_species.py), body shape, size, depth and price.
import * as THREE from 'three';
import { Fish } from './fish.js';
const ss = (x, a, b) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// cm: smallest and largest; k: weight in kilos is k * (cm/100)^3; price in dollars a pound; deep: shallowest water it lives in (m); bite: how often it takes a bait; fight: how hard it pulls for its weight
export const KINDS = [
  { id: 'snapper', name: 'Mangrove snapper', count: 27, school: 9, cm: [24, 48], k: 14.5, price: 5.5, deep: 1.4, bite: 1, fight: 1 },
  { id: 'grunt', name: 'Bluestriped grunt', count: 18, school: 9, cm: [18, 34], k: 16, price: 2.5, deep: 1.6, bite: 1.2, fight: .8, shape: (x, y, z) => [x * 1.04, y * (z < 0 ? 1.05 : 1.0), z] },
  { id: 'yellowtail', name: 'Yellowtail snapper', count: 18, school: 9, cm: [26, 56], k: 11, price: 6.5, deep: 2.2, bite: .8, fight: 1.3, shape: (x, y, z) => { const t = Math.max(0, z - .165); return [x * .92, y * (.84 + .26 * ss(z, .17, .22)), z + t * .45]; } },
  { id: 'mutton', name: 'Mutton snapper', count: 6, school: 3, cm: [38, 78], k: 14, price: 8, deep: 2.4, bite: .35, fight: 1.4, shape: (x, y, z) => [x * 1.03, y * (1.07 - .05 * ss(z, .05, .2)), z] },
  { id: 'grouper', name: 'Black grouper', count: 2, school: 1, cm: [50, 105], k: 14.5, price: 12, deep: 2.6, bite: .12, fight: 1.6, shape: (x, y, z) => { const t = Math.max(0, z - .175); return [x * 1.16, y * .95, z - t * Math.min(1, Math.abs(y) / .085) * .62]; } },
];
const TEX = { Fish_Skin: 'skin', Fish_Parts: 'parts', Fish_Far: 'far' };
/** the snapper's file, dressed as another fish */
async function dress(gltf, kind) {
  const done = new Map(), jobs = [], shaped = new Set();
  gltf.scene.traverse(o => {
    if (!o.isMesh) return; const g = o.geometry, m = o.material;
    if (kind.shape && !shaped.has(g) && o.name !== 'snapper_hook') { shaped.add(g); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...kind.shape(p.getX(i), p.getY(i), p.getZ(i))); p.needsUpdate = true; }
    const t = TEX[m.name]; if (!t || kind.id === 'snapper' || done.has(m)) return; done.set(m, 1);
    jobs.push(new THREE.TextureLoader().loadAsync(`assets/fish/${kind.id}_${t}.jpg`).then(x => { x.flipY = false; x.colorSpace = THREE.SRGBColorSpace; x.wrapS = m.map.wrapS; x.wrapT = m.map.wrapT; x.anisotropy = 4; m.map = x; }));
  });
  await Promise.all(jobs); return gltf;
}
/** all the kinds together, used by the game like one */
export class Shoals {
  static async load(parse, ocean, water, shore) { const all = []; for (const kind of KINDS) all.push([kind, await dress(await parse(), kind)]); return new Shoals(all, ocean, water, shore); }
  constructor(all, ocean, water, shore) {
    this.group = new THREE.Group(); this.mark = { value: 0 }; this.kinds = all.map(([kind, gltf]) => { const f = new Fish(gltf, ocean, water, shore, kind); f.mark = this.mark; this.group.add(f.group); return f; }); this.next = 0;
  }
  get list() { return this.kinds.flatMap(k => k.list); }
  get size() { return this.kinds.reduce((a, k) => a + k.list.length, 0); }
  get spawned() { return this.kinds.reduce((a, k) => a + k.spawned, 0); }
  get trough() { return this.kinds[0].trough; }
  get seen() { return this.kinds.map(k => k.seen); }
  /** a school of one kind, a different kind each time */
  spawn(n, x, z, y) { n = Math.min(n, 400 - this.size); for (let i = 0; i < this.kinds.length; i++) { const k = this.kinds[this.next++ % this.kinds.length], got = k.spawn(n, x, z, y); if (got) { this.last = k.kind; return got; } } return 0; }
  clear() { for (const k of this.kinds) k.clear(); }
  /** from above the water you only see shapes, so each kind takes turns: a third of them per frame, with the time they missed */
  update(dt, boat) {
    this.turn = ((this.turn || 0) + 1) % 3; this.kinds.forEach((k, i) => { k.late = (k.late || 0) + dt; if (!this.group.visible && i % 3 !== this.turn && k.late < .06) return; k.update(k.late, boat); k.late = 0; }); }
  show(cam) { for (const k of this.kinds) k.show(cam); }
  /** the closest school to a spot, and how far it is */
  nearest(x, z) { let best = null; for (const k of this.kinds) for (const s of k.schools) { const d = Math.hypot(s.x - x, s.z - z); if (!s.solo && (!best || d < best.d)) best = { k, s, d }; } return best; }
}
