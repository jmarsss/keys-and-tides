// The fishing business: money, gear, boats, crew, the shop at the dock. Saved in the browser after every change. Nothing is ever lost: a snapped line only costs you the fish.
export const GEAR = {
  rod: { title: 'Rod', what: 'Casts farther and lets you hook up later', steps: [{ name: 'Rusty bargain rod', cost: 0, cast: 13, len: 1.75, window: 1.1 }, { name: 'Fiberglass rod', cost: 110, cast: 20, len: 2.0, window: 1.3 }, { name: 'Graphite rod', cost: 420, cast: 28, len: 2.15, window: 1.5 }, { name: 'Custom offshore rod', cost: 1500, cast: 36, len: 2.3, window: 1.8 }] },
  reel: { title: 'Reel', what: 'Winds faster and slips before the line breaks', steps: [{ name: 'Sticky old reel', cost: 0, speed: .8, drag: .12, spool: 45 }, { name: 'Starter spinning reel', cost: 85, speed: 1.15, drag: .45, spool: 70 }, { name: 'Sealed drag reel', cost: 360, speed: 1.55, drag: .75, spool: 110 }, { name: 'Tournament reel', cost: 1300, speed: 2.1, drag: .95, spool: 180 }] },
  line: { title: 'Line', what: 'Holds heavier fish', steps: [{ name: '6 lb line', cost: 0, lb: 6 }, { name: '12 lb line', cost: 30, lb: 12 }, { name: '20 lb braid', cost: 95, lb: 20 }, { name: '40 lb braid', cost: 320, lb: 40 }] },
  bait: { title: 'Bait', what: 'More bites, and bigger fish', steps: [{ name: 'Frozen shrimp', cost: 0, bait: 1, big: 0 }, { name: 'Live shrimp', cost: 45, bait: 1.5, big: .15 }, { name: 'Live pilchards', cost: 180, bait: 2, big: .45 }, { name: 'Pilchards and chum', cost: 750, bait: 2.7, big: .9 }] },
  cooler: { title: 'Cooler', what: 'Room for more fish', steps: [{ name: '6 fish cooler', cost: 0, room: 6 }, { name: '14 fish cooler', cost: 70, room: 14 }, { name: '30 fish cooler', cost: 320, room: 30 }, { name: '80 fish ice box', cost: 1400, room: 80 }] },
  finder: { title: 'Fish finder', what: 'H outlines fish through the water', steps: [{ name: 'None', cost: 0 }, { name: 'Fish finder', cost: 140 }] },
  boat: { title: 'Boat', what: 'Bigger boat, more power', steps: [{ name: 'Old skiff, 25 hp', cost: 0, model: 'skiff', hp: 25 }, { name: 'Motorboat, 150 hp', cost: 2200, model: 'motorboat', hp: 150 }, { name: 'Motorboat, 300 hp', cost: 3200, model: 'motorboat', hp: 300 }, { name: 'Motorboat, 600 hp', cost: 9000, model: 'motorboat', hp: 600 }] },
};
export const PAY = 25, OWN = 25000, MAXCREW = 8, crewCost = n => Math.round(1500 * 1.55 ** n / 50) * 50, usd = n => '$' + Math.round(n).toLocaleString('en-US');
const KEY = 'career', AWAY = 120;

export class Career {
  constructor(on) {
    this.on = on; this.s = { money: 20, gear: {}, cooler: [], best: {}, caught: 0, earned: 0, crew: 0, shop: false, till: 0, at: Date.now() }; try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s.money === 'number' && isFinite(s.money)) Object.assign(this.s, s); } catch {}
    this.free = true; const m = this.hud = document.createElement('div'); m.id = 'cash'; m.className = 'hud'; m.hidden = true; document.body.append(m); this.work(0);
  }
  save() { this.s.at = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch {} this.show(); }
  level(k) { return Math.min(this.s.gear[k] || 0, GEAR[k].steps.length - 1); }
  get(k) { return GEAR[k].steps[this.free ? GEAR[k].steps.length - 1 : this.level(k)]; }
  /** everything the fishing needs to know, in one object */
  gear() { return { ...this.get('rod'), ...this.get('reel'), ...this.get('line'), ...this.get('bait'), rodLook: this.free ? 3 : this.level('rod'), snap: .45 + .35 * this.get('reel').drag }; }
  get room() { return this.get('cooler').room; }
  get rate() { return this.s.crew * PAY * (this.s.shop ? 1.5 : 1); }
  /** crews fish while you do, and for up to two hours while the game is closed */
  work(dt) { if (dt) { this.s.till += this.rate * dt / 60; if ((this.tick = (this.tick || 0) + dt) > 15) { this.tick = 0; if (this.rate) this.save(); } return; } const min = Math.min(Math.max(0, (Date.now() - this.s.at) / 60000), AWAY); if (this.rate && min > 1) this.s.till += this.rate * min; }
  landed(c) { this.newBest = c.lb > (this.s.best[c.id] || 0); if (this.free) return { worth: false }; return { worth: true, record: this.newBest && this.s.best[c.id] > 0, full: this.s.cooler.length >= this.room }; }
  keep(c) { if (this.free) { this.on.say('Nice fish. Free ride does not count it'); return true; } if (this.s.cooler.length >= this.room) { this.on.say('The cooler is full. Sell your fish at the dock'); return false; } this.s.cooler.push([c.id, c.lb, c.value]); this.s.caught++; if (this.newBest) this.s.best[c.id] = c.lb; this.save(); return true; }
  price(c) { return Math.max(1, Math.round(c[2] * (this.s.shop ? 1.4 : 1))); }
  get worth() { return this.s.cooler.reduce((a, c) => a + this.price(c), 0); }
  earn(n) { this.s.money += n; this.s.earned += n; }
  /** sell everything, or just one */
  sell(i) { const one = i !== undefined, list = one ? this.s.cooler.splice(i, 1) : this.s.cooler.splice(0); if (!list.length) return; const v = list.reduce((a, c) => a + this.price(c), 0); this.earn(v); this.save(); this.on.say(`Sold ${one ? 'it' : list.length + ' fish'} for ${usd(v)}`); }
  collect() { const v = Math.floor(this.s.till); if (v < 1) return; this.earn(v); this.s.till -= v; this.save(); }
  buy(k, n) { const x = GEAR[k].steps[n]; if (this.free || !x || n <= this.level(k) || this.s.money < x.cost) return false; this.s.money -= x.cost; this.s.gear[k] = n; this.save(); this.on.say(`${x.name} is yours`); this.on.bought(k); return true; }
  hire() { const c = crewCost(this.s.crew); if (this.s.crew >= MAXCREW || this.s.money < c) return; this.s.money -= c; this.s.crew++; this.save(); this.on.say('A new crew heads out'); }
  own() { if (this.s.shop || this.s.money < OWN) return; this.s.money -= OWN; this.s.shop = true; this.save(); this.on.say('The shop is yours'); }
  show() { this.hud.hidden = this.free; const t = `${usd(this.s.money)}   ${this.s.cooler.length} of ${this.room} fish`; if (this.hud.textContent !== t) this.hud.textContent = t; }
}
