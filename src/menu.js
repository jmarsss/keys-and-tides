// Main menu: weathered wood signs on an old dock post. The signs are painted here, pixel by pixel: grain, cracks, peeling paint, rusty nails.
import { CHANGES } from './changelog.js';
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
const hash = (i, j, s) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return mix(mix(hash(i, j, s), hash(i + 1, j, s), a), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b); };
const fbm = (x, y, s) => noise(x, y, s) * .54 + noise(x * 2.1, y * 2.1, s + 1) * .28 + noise(x * 4.3, y * 4.3, s + 2) * .18;
const SCRIPT = 'SignPainter, "Brush Script MT", "Snell Roundhand", cursive';

/** paints one sign. planks = how many boards; arrow = pointed right end; write(ctx) draws the lettering in white (alpha = paint) */
function sign(cv, w, h, { paint, ink, planks = 1, arrow = 0, seed = 1, wear = 0, write }) {
  const K = 2, W = cv.width = w * K, H = cv.height = h * K; cv.style.width = w + 'px'; cv.style.height = h + 'px'; const c = cv.getContext('2d');
  c.scale(K, K); c.fillStyle = '#fff'; write(c); c.setTransform(1, 0, 0, 1, 0, 0); const T = c.getImageData(0, 0, W, H).data, img = c.createImageData(W, H), D = img.data, ph = h / planks;
  const nails = []; for (let p = 0; p < planks; p++) for (const x of [.075, arrow ? .80 : .925]) nails.push([x * w + hash(p, 1, seed) * 5, (p + .5) * ph + (hash(p, 2, seed) - .5) * ph * .25]);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const x = X / K, y = Y / K, p = Math.min(planks - 1, Math.floor(y / ph)), q = y - p * ph, sd = seed * 17 + p * 5, o = 4 * (Y * W + X);
    // outline: rough sawn ends, slightly wavy long sides, narrow gaps between boards
    const l = 3 + hash(p, 7, seed) * (planks > 1 ? 13 : 2) + 3.5 * fbm(y * .22, 3, sd), end = w - 3 - hash(p, 8, seed) * (planks > 1 ? 15 : 2) - 3.5 * fbm(y * .22, 9, sd) - (arrow ? Math.abs(q - ph / 2) / (ph / 2) * arrow : 0), t = 1.2 + 1.6 * fbm(x * .02, 1, sd), b = ph - 1.4 - 1.8 * fbm(x * .02, 5, sd);
    const e = Math.min(x - l, end - x, q - t, b - q), a = ss(-.4, .5, e); if (a <= 0) continue;
    // wood: long fibres that bend around knots, silver grey from sun and salt
    let kx = (hash(p, 11, seed) * .7 + .15) * w, ky = ph * (.3 + .4 * hash(p, 12, seed)), r = Math.hypot((x - kx) / 2.6, q - ky), knot = Math.exp(-r * r / 40), yy = q + knot * 9 * Math.sign(q - ky) + 3.5 * noise(x * .008, q * .03, sd + 3);
    const g = noise(x * .011, yy * .62, sd) * .5 + noise(x * .03, yy * 1.7, sd + 1) * .32 + noise(x * .25, yy * 2.6, sd + 2) * .18, crack = ss(.80, .86, noise(x * .007, yy * .48, sd + 21)) * ss(.35, .6, noise(x * .02, yy * .1, sd + 22));
    let R = mix(88, 178, g), G = mix(76, 165, g), B = mix(64, 146, g); const k = knot * ss(.2, 1, knot); R = mix(R, 70, k * .8); G = mix(G, 50, k * .8); B = mix(B, 36, k * .8);
    // paint: gone first along the grain, at the edges and round the cracks
    const m = fbm(x * .022, q * .06, sd + 30) * .62 + g * .38 + ss(9, 0, e) * -.20 - crack * .3 - wear, cover = ss(.335, .375, m), rim = ss(.335, .35, m) - ss(.375, .41, m), dirt = .80 + .26 * g - .14 * fbm(x * .012, y * .02, sd + 40);
    R = mix(R, paint[0] * dirt, cover); G = mix(G, paint[1] * dirt, cover); B = mix(B, paint[2] * dirt, cover);
    const ta = T[o + 3] / 255 * ss(.30, .36, m + .045 + .05 * noise(x * .5, y * .5, sd + 50)); R = mix(R, ink[0] * (.86 + .18 * g), ta); G = mix(G, ink[1] * (.86 + .18 * g), ta); B = mix(B, ink[2] * (.86 + .18 * g), ta);
    let s = 1 - rim * .16 - crack * .55; s *= 1 + .30 * ss(3, 0, q - t) - .42 * ss(4.5, 0, b - q) - .22 * ss(3, 0, end - x);        // light from above
    for (const [nx, ny] of nails) { const d = Math.hypot(x - nx, y - ny); if (y > ny && Math.abs(x - nx) < 2.6) { const st = ss(26, 0, y - ny) * ss(2.6, .4, Math.abs(x - nx)) * .5; R = mix(R, 118, st); G = mix(G, 62, st); B = mix(B, 30, st); } if (d < 3.6) { const n = ss(3.6, 2.9, d), z = 1 + (ny - y + nx - x) * .11; R = mix(R, 104 * z, n); G = mix(G, 74 * z, n); B = mix(B, 58 * z, n); } else if (d < 5.2) s *= mix(1, .72, ss(5.2, 3.6, d)); }
    D[o] = R * s; D[o + 1] = G * s; D[o + 2] = B * s; D[o + 3] = a * 255;
  }
  c.putImageData(img, 0, 0);
}

const CREAM = [250, 243, 222], NAVY = [24, 52, 74];
// ---- the logo: a cartoon drawing with fat bouncing letters, thick ink outlines and flat tropical colours
const INK = '#12324a', FAT = '"Arial Rounded MT Bold", "Chalkboard SE", "Nunito", system-ui, sans-serif';
function drawLogo(cv) {
  const K = 3, w = 540, h = 330; cv.width = w * K; cv.height = h * K; cv.style.width = w + 'px'; cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.scale(K, K); c.lineJoin = c.lineCap = 'round';
  const shape = (path, fill, lw = 7) => { c.fillStyle = fill; c.strokeStyle = INK; c.lineWidth = lw * 2; c.stroke(path); c.fill(path); };
  // sun and palm leaves peeking out behind the letters
  const sun = new Path2D(); sun.arc(262, 118, 100, 0, 7); shape(sun, '#ffd34d'); c.fillStyle = '#ffe58a'; c.beginPath(); c.arc(250, 104, 74, 0, 7); c.fill();
  const leaf = (x, y, a, l, col) => { c.save(); c.translate(x, y); c.rotate(a); const p = new Path2D(); p.moveTo(0, 0); p.quadraticCurveTo(l * .5, -l * .42, l, -l * .02); for (let k = 5; k > 0; k--) { p.lineTo(l * (k / 6 + .02), l * .035 - l * .10 * (k % 2)); p.lineTo(l * (k / 6 - .05), l * .15 - Math.abs(k - 3) * l * .02); } p.closePath(); shape(p, col, 5); c.strokeStyle = '#1d7a45'; c.lineWidth = 3; c.beginPath(); c.moveTo(6, -2); c.quadraticCurveTo(l * .5, -l * .27, l * .9, -l * .04); c.stroke(); c.restore(); };
  for (const [a, l, col] of [[-2.0, 74, '#2fa35b'], [-1.35, 80, '#47c06d']]) leaf(374, 88, a, l, col);
  c.save(); c.scale(-1, 1); for (const [a, l, col] of [[-1.2, 78, '#2fa35b'], [-.55, 84, '#47c06d']]) leaf(-92, 98, a, l, col); c.restore();
  // fishing rod coming out from behind the letters, bent by the bobber; its tip is where the line in #bob starts
  const rod = t => { const u = 1 - t; return [u * u * 372 + 2 * u * t * 440 + t * t * 513.5, u * u * 190 + 2 * u * t * -34 + t * t * 68.5]; };
  for (const [col, extra] of [[INK, 9], ['#f08a3c', 0]]) { c.strokeStyle = col; for (let k = 0; k < 40; k++) { c.lineWidth = 13 - 7 * k / 40 + extra; c.beginPath(); c.moveTo(...rod(k / 40)); c.lineTo(...rod((k + 1) / 40)); c.stroke(); } }
  for (const t of [.5, .72, 1]) { const [x, y] = rod(t); c.beginPath(); c.arc(x, y + (t < 1 ? 9 : 0), 5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); }
  const place = (word, x, y, size, turn, lift, gap) => { c.font = `${size}px ${FAT}`; let X = x; return [...word].map((ch, k) => { const cw = c.measureText(ch).width, o = { ch, x: X + cw / 2, y: y + lift[k], r: turn[k], size }; X += cw + gap; return o; }); };
  const keys = place('KEYS', 50, 146, 132, [-.12, .05, -.05, .10], [6, -5, 5, -4], 1), amp = place('&', 420, 152, 82, [.14], [0], 0), tides = place('TIDES', 58, 268, 126, [-.08, .06, -.05, .06, -.07], [-3, 5, -4, 5, -5], 3);
  const each = (L, f) => L.forEach(o => { c.save(); c.translate(o.x, o.y); c.rotate(o.r); c.font = `${o.size}px ${FAT}`; c.textAlign = 'center'; f(o); c.restore(); }), all = [...keys, ...amp, ...tides];
  each(all, o => { c.strokeStyle = c.fillStyle = INK; c.lineWidth = 27; for (const d of [0, 5, 10]) { c.strokeText(o.ch, 0, d); } });      // one fat ink outline round everything, thicker below
  each(all, o => { c.strokeStyle = '#fff'; c.lineWidth = 12; c.strokeText(o.ch, 0, 0); });
  const fill = (L, top, bottom, side) => each(L, o => { const S = 220, t = document.createElement('canvas'); t.width = t.height = S * K; const g = t.getContext('2d'); g.scale(K, K); g.translate(S / 2, S * .75); g.font = c.font; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 5;
    g.fillStyle = g.strokeStyle = side; g.fillText(o.ch, 0, 0); g.strokeText(o.ch, 0, 0); g.globalCompositeOperation = 'source-atop'; const q = g.createLinearGradient(0, -o.size * .74, 0, 0); q.addColorStop(0, top); q.addColorStop(1, bottom); g.fillStyle = g.strokeStyle = q; g.fillText(o.ch, 0, -5); g.strokeText(o.ch, 0, -5);
    g.fillStyle = '#ffffff70'; g.beginPath(); g.ellipse(-o.size * .12, -o.size * .73, o.size * .62, o.size * .25, -.10, 0, 7); g.fill(); c.drawImage(t, -S / 2, -S * .75, S, S); });
  fill(keys, '#ffb02e', '#ff5a4f', '#c92f3f'); fill(amp, '#ff8fb1', '#f2437e', '#b71f5c'); fill(tides, '#5cf0dc', '#12a3cf', '#0a6a9d');
  // a cartoon wave rolling along under TIDES
  const wave = new Path2D(); wave.moveTo(34, 300); for (let k = 0; k < 6; k++) { const x = 34 + k * 76; wave.quadraticCurveTo(x + 22, 252 + (k % 2) * 6, x + 58, 268); wave.quadraticCurveTo(x + 44, 278, x + 76, 286); } wave.quadraticCurveTo(470, 316, 400, 316); wave.lineTo(110, 316); wave.quadraticCurveTo(50, 316, 34, 300); wave.closePath(); shape(wave, '#25c4d8', 6);
  c.strokeStyle = '#fff'; c.lineWidth = 6; for (let k = 0; k < 6; k++) { const x = 34 + k * 76; c.beginPath(); c.moveTo(x + 12, 282 + (k % 2) * 3); c.quadraticCurveTo(x + 28, 263 + (k % 2) * 6, x + 52, 270); c.stroke(); } c.strokeStyle = '#8ff3ee'; c.lineWidth = 5; for (const x of [120, 235, 350]) { c.beginPath(); c.moveTo(x, 303); c.quadraticCurveTo(x + 22, 295, x + 46, 303); c.stroke(); }
  for (const [x, y, r] of [[496, 262, 9], [512, 238, 6], [24, 268, 7]]) { const d = new Path2D(); d.arc(x, y, r, 0, 7); shape(d, '#8ff3ee', 4); }
}
/** on = { play, settings, controls, log } */
export function createMenu(root, on) {
  const get = id => root.querySelector('#' + id);
  drawLogo(get('logo'));
  const text = (s, x) => c => { c.textBaseline = 'middle'; c.textAlign = 'center'; c.font = `50px ${SCRIPT}`; c.font = `${Math.min(50, 50 * 196 / c.measureText(s).width)}px ${SCRIPT}`; c.fillText(s, x, 39); };
  sign(get('sPlay'), 330, 74, { seed: 21, arrow: 38, paint: [236, 106, 78], ink: CREAM, write: text('Go Fishing', 146) });
  sign(get('sFree'), 292, 74, { seed: 72, arrow: 38, paint: [92, 150, 118], ink: CREAM, write: text('Free Ride', 128) });
  sign(get('sSet'), 292, 74, { seed: 34, arrow: 38, paint: [242, 193, 78], ink: NAVY, write: text('Settings', 128) });
  sign(get('sHow'), 292, 74, { seed: 47, arrow: 38, paint: [120, 188, 190], ink: NAVY, write: text('Controls', 128) });
  sign(get('sLog'), 292, 74, { seed: 58, arrow: 38, paint: [238, 226, 196], ink: NAVY, write: text('Change Log', 128) });
  get('ver').textContent = 'Version ' + CHANGES[0].v;
  const el = (tag, txt, kids = []) => { const e = document.createElement(tag); e.textContent = txt; e.append(...kids); return e; };
  get('log').append(el('h2', 'Change log'), ...CHANGES.flatMap((e, k) => [el('h3', `${e.v}  ${e.title}`, k ? [] : [el('span', 'Current')]), el('p', `${e.when} · made on ${e.on}`), ...(Array.isArray(e.list[0]) ? e.list : [['', ...e.list]]).flatMap(([h, ...l]) => [...(h ? [el('h4', h)] : []), el('ul', '', l.map(x => el('li', x)))])]));
  const toggle = (id, btn, v) => { get(id).hidden = !v; get(btn).setAttribute('aria-expanded', v); };
  const post = get('post'), P = document.createElement('canvas'); sign(P, 900, 46, { seed: 63, paint: [206, 200, 184], ink: CREAM, wear: .17, write() {} });   // the post is a board turned upright
  post.width = 92; post.height = 1800; const c = post.getContext('2d'); c.translate(92, 0); c.rotate(Math.PI / 2); c.drawImage(P, 0, 0);
  const fit = () => root.style.setProperty('--s', Math.min(1.25, Math.max(.45, Math.min(innerHeight / 780, innerWidth / 1250)))); fit(); addEventListener('resize', fit);   // signs grow and shrink with the window
  get('bPlay').onclick = on.play; get('bFree').onclick = on.free; get('bSet').onclick = () => { toggle('log', 'bLog', false); on.settings(); };
  get('bHow').onclick = () => { const v = get('how').hidden; toggle('log', 'bLog', false); toggle('how', 'bHow', v); on.controls(v); };
  get('bLog').onclick = () => { const v = get('log').hidden; toggle('how', 'bHow', false); toggle('log', 'bLog', v); on.log(v); };
  return { show(v) { root.hidden = !v; document.body.classList.toggle('menu', v); toggle('how', 'bHow', false); toggle('log', 'bLog', false); } };
}
