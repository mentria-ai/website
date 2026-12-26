(() => {
  'use strict';
  const Model = window.SolitaireModel;
  const Fx = window.SolitaireFx;
  const Art = window.SolitaireArt;
  const { clamp, lerp, span, ease, calm, play } = Fx;
  const { last } = Model;
  const READ = 16;
  const TUCK = 3;
  const SLIP = { mouse: 4, touch: 12, held: 7 };
  const BRIEF = 500;
  const NEAR = 24;
  const HELD = 'scale(1.05)';
  const put = (p) => `translate(${p.x}px, ${p.y}px)`;
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const names = (letter, n) => Array.from({ length: n }, (_, i) => letter + i);

  const PACE = {
    move: (d, i) => ({ dur: clamp(200 + d * 0.3, 230, 430), delay: i * 12, lift: 1, top: 1000 + i }),
    drop: (d, i) => ({ dur: clamp(140 + d * 0.6, 170, 300), delay: i * 9, curve: 'settle', top: 1000 + i }),
    back: (d, i) => ({ dur: clamp(230 + d * 0.35, 260, 480), delay: i * 10, curve: 'heavy', top: 1000 + i }),
    draw: (d, i) => ({ dur: 300, delay: i * 75, lift: 1, top: 1000 + i }),
    auto: (d) => ({ dur: clamp(230 + d * 0.3, 260, 430), delay: 0, lift: 1, top: 1500 }),
    quick: (d) => ({ dur: clamp(210 + d * 0.22, 230, 350), delay: 0 }),
    undo: (d, i) => ({ dur: clamp(180 + d * 0.22, 210, 340), delay: 0, lift: 0.6, top: 1000 + i }),
    row: (d, i) => ({ dur: 340, delay: i * 45, lift: 1, top: 2000 - i })
  };

  function layout({ kind, draw, W, H, dpr = 1 }) {
    const snap = (v) => Math.round(v * dpr) / dpr;
    const n = { klondike: 7, spider: 10, freecell: 8 }[kind];
    const cols = names('t', n);
    const founds = names('f', kind === 'spider' ? 8 : 4);
    const cells = names('c', kind === 'freecell' ? 4 : 0);
    const slim = W < 560;
    const side = W > H * 1.45 && H < 470;
    const at = {};
    const floor = {};
    const set = (p, x, y, zone) => { at[p] = { x: snap(x), y: snap(y), zone }; };
    let w;
    let gap;
    let fanWaste = { x: 0, y: 0 };
    let fanStock = { x: 0, y: 0 };
    let low = false;
    if (side) {
      const L = kind === 'freecell' ? 2 : 1;
      const Q = kind === 'spider' ? 1 : 2;
      const units = n + L + Q;
      const pad = 6;
      const rail = 16;
      w = snap(Math.min((W - pad * 2 - rail * 2 - 5 * (units - 3)) / units, H * 0.215));
      const h = w * 1.4;
      gap = Math.min((W - pad * 2 - rail * 2 - units * w) / (units - 3), w * 0.3);
      const x0 = (W - units * w - (units - 3) * gap - rail * 2) / 2;
      const room = H - pad * 2 - h * 2;
      const rows = room > gap ? Math.min(gap + 4, room) : 4;
      const X = (i) => x0 + i * (w + gap) + (i >= L ? rail - gap : 0) + (i >= L + n ? rail - gap : 0);
      const Y = (j) => pad + j * (h + rows);
      cols.forEach((t, i) => { set(t, X(L + i), pad, 'cols'); floor[t] = H - pad; });
      cells.forEach((c, i) => set(c, X(i % 2), Y(i >> 1), 'left'));
      if (kind !== 'freecell') set('stock', X(0), pad, 'left');
      if (kind === 'klondike') set('waste', X(0), Y(1), 'left');
      if (kind === 'spider') founds.forEach((f, i) => set(f, X(L + n), pad + i * Math.min(h * 0.3, (H - pad * 2 - h) / 7), 'right'));
      else founds.forEach((f, i) => set(f, X(L + n + (i % 2)), Y(i >> 1), 'right'));
      const under = H - pad - Y(1) - h;
      fanWaste = { x: 0, y: Math.min(h * 0.3, under / 2) };
      fanStock = { x: 0, y: h * 0.13 };
    } else {
      const pad = slim ? 5 : 14;
      const tight = slim ? (n > 8 ? 2 : 3.5) : 8;
      w = snap(Math.min((W - pad * 2 - (n - 1) * tight) / n, Math.min(104, H * 0.165)));
      const h = w * 1.4;
      gap = Math.min((W - pad * 2 - n * w) / (n - 1), w * 0.3);
      const x0 = (W - n * w - (n - 1) * gap) / 2;
      const X = (i) => x0 + i * (w + gap);
      const step = Math.max(8, h * 0.13);
      const tab = pad + h + step;
      const base = H - pad - h;
      low = slim && kind !== 'freecell' && base - step - (kind === 'spider' ? pad : tab) - h >= h * 2.4;
      const top = low && kind === 'spider' ? pad : tab;
      cols.forEach((t, i) => { set(t, X(i), top, 'cols'); floor[t] = H - pad; });
      if (kind === 'klondike') {
        const mid = (W - 4 * w - 3 * gap) / 2;
        fanWaste = { x: w * 0.44 * (low ? -1 : 1), y: 0 };
        set('stock', X(low ? 6 : 0), low ? base : pad, low ? 'low' : 'top');
        set('waste', X(low ? 5 : 1), low ? base : pad, low ? 'low' : 'top');
        founds.forEach((f, i) => set(f, low ? mid + i * (w + gap) : X(3 + i), pad, 'top'));
        if (low) cols.slice(draw === 3 ? 4 : 5).forEach((t) => { floor[t] = base - step; });
      } else if (kind === 'spider') {
        fanStock = { x: -w * 0.16, y: 0 };
        set('stock', X(9), low ? base : pad, low ? 'low' : 'top');
        founds.forEach((f, i) => set(f, X(0) + i * w * 0.42, low ? base : pad, low ? 'low' : 'top'));
        if (low) [0, 1, 2, 3, 8, 9].forEach((i) => { floor[cols[i]] = base - step; });
      } else {
        cells.forEach((c, i) => set(c, X(i), pad, 'top'));
        founds.forEach((f, i) => set(f, X(4 + i), pad, 'top'));
      }
    }
    return { w, h: w * 1.4, gap, side, low, small: w < 62, at, floor, fanWaste, fanStock };
  }

  function fan({ downs, ups, free, w, h, small, see = Infinity }) {
    const need = w * (small ? 0.54 : 0.36);
    const easy = small ? Math.max(need + 1.5, Math.min(31, w * 0.74)) : w * 0.39;
    const least = Math.min(READ, need);
    const a = Math.max(0, ups - 1);
    const b = ups ? downs : Math.max(0, downs - 1);
    const open = Math.max(free, 8);
    let up = easy;
    let dn = small ? Math.max(6, h * 0.12) : h * 0.11;
    let most = 0;
    let slip = TUCK;
    if (a * up + b * dn > open) {
      up = a ? clamp((open - b * dn) / a, need, easy) : up;
      if (a * up + b * dn > open) {
        dn = b ? clamp((open - a * up) / b, TUCK, dn) : dn;
        up = a ? clamp((open - b * dn) / a, least, up) : up;
      }
      if (a * up + b * dn > open + 0.01) {
        dn = b ? Math.min(TUCK, open / (b + a + 1)) : dn;
        most = Math.min(a, Math.ceil((a * least + b * dn - open) / (least - TUCK)));
        if (a > most) up = Math.max(least, (open - b * dn - most * slip) / (a - most));
        else slip = (open - b * dn) / a;
      }
    }
    const from = clamp(Math.round(Math.min(see, most)), 0, most);
    const out = { y: [], k: [], tight: [], up, dn, most, see: from };
    let y = 0;
    for (let i = 0; i < downs + ups; i++) {
      const j = i - downs;
      const end = i === downs + ups - 1;
      const tight = !end && j >= 0 && most > 0 && (j < from || j >= from + a - most);
      out.y.push(y);
      out.tight.push(tight);
      out.k.push(end || j < 0 ? 1 : tight ? least / need : Math.min(1, up / need));
      y += j < 0 ? dn : tight ? slip : up;
    }
    return out;
  }

  class Table {
    constructor(host, opt = {}) {
      this.host = host;
      this.opt = opt;
      this.cards = [];
      this.W = 0;
      this.H = 0;
      this.quickTop = 0;
      this.views = {};
      host.innerHTML = '<div class="sol-bed"></div><div class="sol-cards"></div>';
      [this.bed, this.pack] = host.children;
      this.light = new Fx.Light(host, (s) => Art.tone(s, host.dataset.colours === '4'));
      this.aim = this.ring('sol-aim');
      this.spot = this.ring('sol-spot');
      this.pick = this.ring('sol-pick');
      this.glow = this.ring('sol-hint');
      this.listen();
    }

    ring(cls) {
      const el = document.createElement('div');
      el.className = `sol-ring ${cls}`;
      this.host.append(el);
      return el;
    }

    load(g) {
      this.stop();
      this.g = g;
      this.views = {};
      this.gone = false;
      this.untip();
      this.unpoint();
      const key = g.cards.map((c) => c.s * 13 + c.r).join();
      if (key !== this.key) {
        this.key = key;
        this.cards = g.cards.map((c, id) => {
          const el = Art.card(c, g.up[id]);
          el.dataset.id = id;
          return { id, el, inn: el.firstChild, ix: el.querySelector('.cd-ix'), k: 1, at: { x: 0, y: 0, z: 0, up: g.up[id], k: 1 }, trip: 0, flip: 0 };
        });
        this.pack.replaceChildren(...this.cards.map((c) => c.el));
      }
      const marks = [];
      this.marks = {};
      const mark = (pile, kind, s) => {
        const el = Art.mark(kind, s);
        el.dataset.pile = pile;
        this.marks[pile] = el;
        marks.push(el);
      };
      if (g.piles.stock) mark('stock', 'stock');
      if (g.kind !== 'spider') g.founds.forEach((f) => mark(f, 'found', Number(f[1])));
      else mark('f0', 'done');
      g.cells.forEach((c) => mark(c, 'cell'));
      g.cols.forEach((t) => mark(t, g.kind === 'klondike' ? 'king' : 'col'));
      this.bed.replaceChildren(...marks);
      if (this.W) this.lay();
    }

    size(W, H) {
      if (!W || !H || (W === this.W && H === this.H)) return;
      this.W = W;
      this.H = H;
      this.light.size(W, H);
      if (this.g) { this.stop(); this.lay(); }
    }

    lay() {
      this.arrange();
      const goals = this.goals();
      this.cards.forEach((c) => this.place(c, goals[c.id]));
      if (this.gone) this.hide();
      this.redraw();
    }

    arrange() {
      const { g, W, H } = this;
      const l = layout({ kind: g.kind, draw: g.option, W, H, dpr: window.devicePixelRatio || 1 });
      Object.assign(this, l);
      this.host.style.setProperty('--w', `${l.w}px`);
      this.host.classList.toggle('is-small', l.small);
      for (const p in this.marks) this.marks[p].style.transform = put(l.at[p]);
    }

    fanOf(t) {
      const { g, w, h, small } = this;
      const p = g.piles[t];
      const downs = p.filter((c) => !g.up[c]).length;
      const sign = `${p.length}:${last(p)}`;
      const view = this.views[t];
      const see = view && view.sign === sign ? view.see : Infinity;
      const f = fan({ downs, ups: p.length - downs, free: this.floor[t] - this.at[t].y - h, w, h, small, see });
      this.views[t] = { sign, see: f.most && see !== Infinity ? f.see : Infinity };
      return Object.assign(f, { downs });
    }

    goals() {
      const { g, at } = this;
      const out = new Array(g.cards.length);
      this.strips = {};
      for (const pile in g.piles) {
        const p = g.piles[pile];
        const o = at[pile];
        const n = p.length;
        if (pile[0] === 't') {
          const f = this.fanOf(pile);
          this.strips[pile] = f;
          p.forEach((c, i) => {
            const up = g.up[c];
            out[c] = { x: o.x, y: o.y + f.y[i], z: i + 1, up, k: f.k[i], tight: f.tight[i], under: up && i < n - 1, pile };
          });
          continue;
        }
        p.forEach((c, i) => {
          let { x, y } = o;
          let wide = false;
          if (pile === 'waste' && g.option === 3) {
            const shown = Math.min(n, 3);
            const k = this.fanWaste.x < 0 ? n - 1 - Math.max(i, n - shown) : Math.max(0, i - (n - shown));
            x += k * this.fanWaste.x;
            y += k * this.fanWaste.y;
            wide = i < n - 1 && !!this.fanWaste.x;
          }
          if (pile === 'stock') {
            if (g.kind === 'spider') {
              const k = Math.floor(i / 10);
              x += (this.fanStock.x < 0 ? Math.floor((n - 1) / 10) - k : k) * this.fanStock.x;
              y += k * this.fanStock.y;
            } else y += Math.floor((n - 1 - i) / 6) * 0.8;
          }
          const z = g.kind === 'spider' && pile[0] === 'f' ? 14 - i + Number(pile[1]) * 20 : i + 1;
          out[c] = { x, y, z, up: g.up[c], k: 1, wide, pile };
        });
      }
      if (this.marks.stock) this.marks.stock.classList.toggle('is-done', !g.piles.stock.length && !(g.piles.waste && g.piles.waste.length));
      return out;
    }

    place(c, goal) {
      c.trip++;
      c.flip++;
      Fx.cancel(c.fly);
      Fx.cancel(c.spin);
      c.held = false;
      c.at = goal;
      const { el, inn } = c;
      el.classList.remove('is-held', 'is-turn');
      el.classList.toggle('is-under', !!goal.under);
      el.style.cssText = `z-index:${goal.z};transform:${put(goal)}`;
      this.squeeze(c, goal);
      inn.style.transform = '';
      if (el.dataset.up !== (goal.up ? '1' : '0')) this.show(c, goal.up);
    }

    squeeze(c, { k, tight, wide }) {
      c.el.classList.toggle('is-tight', !!tight);
      c.el.classList.toggle('is-fan', !!wide);
      if (c.k === k) return;
      c.k = k;
      c.ix.style.transform = k === 1 ? '' : `scale(${k})`;
    }

    cover(c, goal) {
      if (!goal.under) c.el.classList.remove('is-under');
      else if (!c.el.classList.contains('is-under')) Fx.after(340, () => { if (c.at.under) c.el.classList.add('is-under'); }, this);
    }

    where(c) {
      if (c.held) return c.pos;
      if (c.fly && Fx.live.has(c.fly)) {
        const m = new DOMMatrix(getComputedStyle(c.el).transform);
        return { x: m.m41, y: m.m42 };
      }
      return c.at;
    }

    show(c, up) { c.el.dataset.up = up ? 1 : 0; }

    turn(c, up, delay, dur) {
      const trip = ++c.flip;
      const go = () => {
        if (c.flip !== trip) return;
        const { el, inn } = c;
        this.show(c, up);
        el.classList.add('is-turn');
        const p = `perspective(${this.w * 7}px)`;
        const a = up ? 180 : 0;
        c.spin = play(inn, [{ transform: `${p} rotateY(${a}deg) scale(1)` }, { transform: `${p} rotateY(90deg) scale(1.05)` }, { transform: `${p} rotateY(${180 - a}deg) scale(1)` }], { dur, curve: 'even', owner: this });
        Fx.after(dur, () => { if (c.flip === trip) el.classList.remove('is-turn'); }, this);
      };
      Fx.cancel(c.spin);
      if (delay > 0) Fx.after(delay, go, this); else go();
    }

    fly(c, goal, { dur = 220, delay = 0, curve = 'carry', lift = 0, top = 0, flipAt = delay, flip = dur, flipDur, flat } = {}) {
      const from = this.where(c);
      const { el, inn } = c;
      Fx.cancel(c.fly);
      const { held } = c;
      const turns = c.at.up !== goal.up;
      const trip = ++c.trip;
      c.held = false;
      c.at = goal;
      this.cover(c, goal);
      el.classList.remove('is-held');
      el.style.opacity = '';
      el.style.transform = put(goal);
      this.squeeze(c, goal);
      const thin = flat && turns;
      if (thin) {
        const mid = { x: (from.x + goal.x) / 2, y: (from.y + goal.y) / 2 };
        const flipped = ++c.flip;
        Fx.cancel(c.spin);
        el.classList.remove('is-turn');
        c.fly = play(el, [{ transform: `${put(from)} scaleX(1)` }, { transform: `${put(mid)} scaleX(0.02)`, offset: 0.5 }, { transform: `${put(goal)} scaleX(1)` }], { dur, delay, owner: this });
        Fx.after(delay + dur * 0.306, () => { if (c.flip === flipped) this.show(c, goal.up); }, this);
      } else if (far(from, goal) > 0.4) c.fly = play(el, [{ transform: put(from) }, { transform: put(goal) }], { dur, delay, curve, owner: this });
      if (held) {
        inn.style.transform = '';
        play(inn, [{ transform: HELD }, { transform: 'none' }], { dur, delay, curve: 'even', owner: this });
        play(el, [{ opacity: 1 }, { opacity: 0 }], { dur, delay, curve: 'even', owner: this, pseudo: '::after' });
      } else if (lift && !thin) {
        play(el, [{ opacity: 0 }, { opacity: lift, offset: 0.25 }, { opacity: lift, offset: 0.6 }, { opacity: 0 }], { dur, delay, curve: 'linear', owner: this, pseudo: '::after' });
        if (!turns) play(inn, [{ transform: 'none' }, { transform: `scale(${1 + 0.045 * lift})`, offset: 0.4 }, { transform: 'none' }], { dur, delay, curve: 'even', owner: this });
      }
      if (turns && !flat) this.turn(c, goal.up, flipAt, flipDur || flip);
      el.style.zIndex = top || goal.z;
      if (top) Fx.after(delay + dur, () => { if (c.trip === trip) el.style.zIndex = goal.z; }, this);
      return delay + dur;
    }

    sync(kind, out = {}) {
      this.letGo();
      this.untip();
      this.unpoint();
      const goals = this.goals();
      const lead = new Map((out.ids || []).map((id, i) => [id, i]));
      const turned = new Set(out.turned || []);
      if (calm()) return this.swap(goals);
      let end = 0;
      let first = 0;
      const flat = kind === 'undo' && this.cards.filter((c) => c.at.up !== goals[c.id].up).length > 4;
      const packs = kind === 'recycle' || kind === 'undo' ? this.packs(goals) : null;
      const list = this.cards.filter((c) => {
        const a = c.at;
        const b = goals[c.id];
        if (c.held || a.x !== b.x || a.y !== b.y || a.up !== b.up || a.pile !== b.pile) return true;
        c.at = b;
        this.cover(c, b);
        this.squeeze(c, b);
        if (!(c.fly && Fx.live.has(c.fly))) c.el.style.zIndex = b.z;
        return false;
      });
      for (const c of list) {
        const goal = goals[c.id];
        const i = lead.get(c.id);
        if (packs && packs.hide.has(c.id)) {
          const trip = c.trip + 1;
          this.place(c, goal);
          c.el.style.opacity = 0;
          Fx.after(320, () => { if (c.trip === trip) c.el.style.opacity = ''; }, this);
          continue;
        }
        if (c.at.pile === 'stock' && goal.pile === 'stock' && (this.g.kind !== 'spider' || goal.z % 10)) { this.place(c, goal); continue; }
        const d = far(this.where(c), goal);
        let o;
        if (packs && packs.show.has(c.id)) o = { dur: 320, lift: 0.8, top: 1000 + packs.show.get(c.id) };
        else if (kind === 'undo') o = c.at.pile === goal.pile ? { dur: 220 } : PACE.undo(d, goal.z);
        else if (i !== undefined) {
          o = PACE[kind](d, i);
          if (kind === 'quick') o.top = 1500 + this.quickTop++;
          if (kind === 'row') { o.flipAt = o.delay + 40; o.flipDur = 260; }
        } else if (turned.has(c.id)) o = { dur: 220, flipAt: 110, flipDur: 300 };
        else o = { dur: 230, delay: kind === 'drop' || kind === 'back' ? 0 : 40 };
        const t = this.fly(c, goal, { ...o, flat });
        end = Math.max(end, t, turned.has(c.id) ? 410 : 0);
        if (i === 0) first = t;
      }
      const { to } = out;
      if (to && to[0] === 'f' && this.g.kind !== 'spider' && lead.size === 1) {
        this.light.land({ ...this.at[to], w: this.w, h: this.h }, this.g.cards[out.ids[0]].s, first * 0.8, kind === 'quick' ? 0.7 : 1);
      }
      return end;
    }

    packs(goals) {
      const both = /^(stock|waste)$/;
      const move = this.cards.filter((c) => both.test(c.at.pile) && both.test(goals[c.id].pile) && c.at.pile !== goals[c.id].pile);
      if (move.length < 4) return null;
      const down = goals[move[0].id].pile === 'stock';
      move.sort((a, b) => (down ? b.at.z - a.at.z : goals[b.id].z - goals[a.id].z));
      return { show: new Map(move.slice(0, 3).reverse().map((c, i) => [c.id, i])), hide: new Set(move.slice(3).map((c) => c.id)) };
    }

    swap(goals) {
      for (const c of this.cards) {
        const goal = goals[c.id];
        const same = !c.held && c.at.x === goal.x && c.at.y === goal.y && c.at.up === goal.up && c.at.pile === goal.pile;
        this.place(c, goal);
        if (!same) play(c.el, [{ opacity: 0 }, { opacity: 1 }], { dur: 160, curve: 'even', owner: this });
      }
      return 160;
    }

    run(out) {
      this.letGo();
      this.untip();
      this.unpoint();
      const goals = this.goals();
      if (calm()) return this.swap(goals);
      const { ids, to } = out;
      const n = ids.length;
      const box = { ...this.at[to], w: this.w, h: this.h };
      ids.slice().reverse().forEach((id, i) => {
        const c = this.cards[id];
        const from = this.where(c);
        const delay = i * 34;
        const h = i === 0 ? this.h : Math.min(this.h, this.cards[ids[n - i]].at.y - from.y) || this.h;
        this.light.carry({ x: from.x, y: from.y, w: this.w, h: Math.max(4, h) }, box, this.g.cards[id].s, delay, 640);
        play(c.el, [{ opacity: 1 }, { opacity: 0 }], { delay, dur: 130, curve: 'even', owner: this });
        const { trip } = c;
        Fx.after(delay + 130, () => {
          if (c.trip !== trip) return;
          this.place(c, goals[id]);
          play(c.el, [{ opacity: 0 }, { opacity: id === ids[0] ? 1 : 0 }], { delay: n * 34 + 500 - (delay + 130), dur: 200, curve: 'even', owner: this });
        }, this);
      });
      const mine = new Set(ids);
      for (const c of this.cards) {
        if (mine.has(c.id)) continue;
        const goal = goals[c.id];
        if (c.held || c.at.x !== goal.x || c.at.y !== goal.y || c.at.up !== goal.up) this.fly(c, goal, { dur: 260, delay: 260, flipAt: 260, flipDur: 300 });
        else { c.at = goal; this.squeeze(c, goal); }
      }
      this.light.land(box, this.g.cards[ids[0]].s, n * 34 + 560);
      return n * 34 + 720;
    }

    order() {
      const { g } = this;
      const rows = Math.max(...g.cols.map((t) => g.piles[t].length));
      const out = [];
      for (let r = 0; r < rows; r++) for (const t of g.cols) if (g.piles[t][r] !== undefined) out.push(g.piles[t][r]);
      return out;
    }

    deal() {
      this.stop();
      const goals = this.goals();
      if (calm()) {
        this.cards.forEach((c) => this.place(c, goals[c.id]));
        play(this.pack, [{ opacity: 0 }, { opacity: 1 }], { dur: 180, curve: 'even', owner: this });
        return 180;
      }
      const { g } = this;
      const cell = g.kind === 'freecell';
      const home = this.at.stock || { x: (this.W - this.w) / 2, y: Math.min(this.H - this.h * 1.08, this.H * 0.72) };
      const list = this.order();
      const inHand = new Set(list);
      const gap = { klondike: 46, spider: 24, freecell: 27 }[g.kind];
      const tops = new Set(g.cols.map((t) => last(g.piles[t])));
      this.cards.forEach((c) => { if (!inHand.has(c.id)) this.place(c, goals[c.id]); });
      let end = 0;
      list.forEach((id, i) => {
        const c = this.cards[id];
        const goal = goals[id];
        const from = { x: home.x, y: home.y - Math.floor((list.length - i) / 8) * 0.6 };
        const delay = 90 + i * gap;
        const dur = clamp(250 + far(home, goal) * 0.22, 270, 400);
        const opens = tops.has(id) && !cell;
        this.place(c, { ...goal, up: false, under: false });
        c.at = goal;
        const mid = { x: lerp(from.x, goal.x, 0.5), y: lerp(from.y, goal.y, 0.5) };
        c.fly = play(c.el, cell
          ? [{ transform: `${put(from)} scaleX(1)` }, { transform: `${put(mid)} scaleX(0.02)`, offset: 0.5 }, { transform: `${put(goal)} scaleX(1)` }]
          : [{ transform: put(from) }, { transform: put(goal) }], { dur, delay, owner: this });
        if (cell) Fx.after(delay + dur * 0.306, () => this.show(c, true), this);
        else if (opens) this.turn(c, true, delay + dur - 40, 280);
        end = Math.max(end, delay + dur + (opens ? 240 : 0));
      });
      Fx.after(end + 60, () => list.forEach((id) => this.cards[id].el.classList.toggle('is-under', !!this.cards[id].at.under)), this);
      this.dealing = true;
      Fx.after(end, () => { this.dealing = false; if (this.opt.rest) this.opt.rest(); }, this);
      return end;
    }

    stop() {
      this.dealing = false;
      this.quickTop = 0;
      this.letGo();
      this.roll = null;
      Fx.drop(this);
      this.light.clear();
      this.dropCopy();
      this.clearGhosts();
    }

    dropCopy() {
      if (!this.copy) return;
      Fx.drop(this.copy);
      this.copy.remove();
      this.copy = null;
    }

    clearGhosts() { this.host.querySelectorAll('.sol-ghost').forEach((x) => x.remove()); }

    finish() {
      this.stop();
      if (!this.g || !this.W) return;
      const goals = this.goals();
      this.cards.forEach((c) => this.place(c, goals[c.id]));
      if (this.gone) this.hide();
      this.redraw();
    }

    hide() {
      this.gone = true;
      this.cards.forEach((c) => { c.el.style.opacity = 0; });
    }

    boxOf(pile, i) {
      const { g, w, h, at } = this;
      const p = g.piles[pile];
      if (!p.length || i < 0) return { x: at[pile].x, y: at[pile].y, w, h };
      const a = this.cards[p[i]].at;
      const b = this.cards[last(p)].at;
      return { x: a.x, y: a.y, w, h: pile[0] === 't' ? b.y - a.y + h : h };
    }

    spotOf(pile, i) {
      const { g } = this;
      const box = this.boxOf(pile, i);
      const p = g.piles[pile];
      if (pile[0] !== 't' || i < 0 || i >= p.length - 1 || Model.lift(g, pile, i)) return box;
      return { ...box, h: Math.max(6, this.cards[p[i + 1]].at.y - box.y) };
    }

    outline(cls, box, dur = 1500) {
      const el = this.ring(cls);
      el.style.cssText = `transform:${put(box)};width:${box.w}px;height:${box.h}px`;
      const quick = cls === 'sol-no';
      play(el, [{ opacity: 0 }, { opacity: 1, offset: quick ? 0.25 : 0.12 }, { opacity: 1, offset: quick ? 0.45 : 0.75 }, { opacity: 0 }], { dur, curve: 'linear', owner: this });
      Fx.after(dur, () => el.remove(), this);
      el.classList.add('sol-ghost');
    }

    refuse(pile, i) {
      this.untip();
      this.outline('sol-no', this.boxOf(pile, i), 520);
    }

    untip() {
      this.tip = null;
      this.glow.classList.remove('is-on');
      this.dropCopy();
    }

    hint(from, at, to) {
      this.untip();
      this.clearGhosts();
      const { g } = this;
      const i = from === 'stock' ? g.piles.stock.length - 1 : at;
      if (from[0] === 't') this.reveal(from, i);
      this.tip = { pile: from, i, card: g.piles[from][i] };
      this.redraw();
      if (from === 'stock') return;
      const box = this.boxOf(from, i);
      const p = g.piles[to];
      const o = p.length ? this.cards[last(p)].at : this.at[to];
      const goal = { x: o.x, y: o.y + (to[0] === 't' && p.length ? this.strips[to].up : 0) };
      const el = document.createElement('div');
      el.className = 'sol-copy';
      this.copy = el;
      el.setAttribute('aria-hidden', 'true');
      g.piles[from].slice(i).forEach((id) => {
        const copy = this.cards[id].el.cloneNode(true);
        ['id', 'role', 'tabindex', 'aria-label', 'data-id'].forEach((a) => copy.removeAttribute(a));
        copy.classList.remove('is-turn', 'is-held');
        copy.style.cssText = `z-index:${this.cards[id].at.z};transform:translate(0, ${this.cards[id].at.y - box.y}px)`;
        el.append(copy);
      });
      this.host.insertBefore(el, this.light.el);
      el.style.transform = put(goal);
      if (calm()) play(el, [{ opacity: 0 }, { opacity: 0.7, offset: 0.2 }, { opacity: 0.7, offset: 0.7 }, { opacity: 0 }], { dur: 1300, curve: 'linear', owner: el });
      else {
        play(el, [{ opacity: 0 }, { opacity: 0.85, offset: 0.12 }, { opacity: 0.85, offset: 0.72 }, { opacity: 0 }], { delay: 260, dur: 1250, curve: 'linear', owner: el });
        play(el, [{ transform: put(box) }, { transform: put(goal) }], { delay: 330, dur: 700, curve: 'heavy', owner: el });
      }
      Fx.after(1560, () => this.dropCopy(), el);
    }

    scroll(t, see, glide) {
      const f = this.strips[t];
      if (!f || !f.most) return false;
      const to = clamp(Math.round(see), 0, f.most);
      if (to === f.see) return false;
      this.views[t].see = to;
      const goals = this.goals();
      for (const id of this.g.piles[t]) {
        const c = this.cards[id];
        if (c.at.y === goals[id].y && c.at.tight === goals[id].tight) continue;
        if (glide && !calm()) this.fly(c, goals[id], { dur: 160, curve: 'settle' });
        else this.place(c, goals[id]);
      }
      this.redraw();
      return true;
    }

    reveal(t, i) {
      const f = this.strips[t];
      if (!f || !f.tight[i]) return;
      const j = i - f.downs;
      const shown = f.y.length - f.downs - 1 - f.most;
      this.scroll(t, j < f.see ? j : j - shown + 1, true);
    }

    zone(pile) {
      const { w, h, gap } = this;
      const o = this.at[pile];
      const p = this.g.piles[pile];
      if (pile[0] !== 't') return { x: o.x - gap / 2, y: o.y - 8, w: w + gap, h: h + 16 };
      const low = p.length ? this.cards[last(p)].at.y + h : o.y + h;
      return { x: o.x - gap / 2, y: o.y - 6, w: w + gap, h: low - o.y + h * 0.7 };
    }

    hit(x, y, touch) {
      const { g } = this;
      const reach = touch ? 5 : 1;
      const inside = (b, m) => x >= b.x - m && x <= b.x + b.w + m && y >= b.y - m && y <= b.y + b.h + m;
      const top = ['stock', 'waste', ...g.cells, ...(g.kind === 'spider' ? [] : g.founds)].filter((p) => g.piles[p]);
      for (const pile of top) {
        const i = g.piles[pile].length - 1;
        if (inside(this.boxOf(pile, i), reach)) return { pile, i };
      }
      for (const t of g.cols) {
        const z = this.zone(t);
        if (x < z.x || x > z.x + z.w || y < z.y || y > z.y + z.h) continue;
        const p = g.piles[t];
        let i = p.length - 1;
        while (i > 0 && y < this.cards[p[i]].at.y) i--;
        return { pile: t, i };
      }
      return null;
    }

    grab(from, i, px, py, touch) {
      const ids = Model.lift(this.g, from, i);
      if (!ids) return false;
      this.untip();
      this.unpoint();
      const home = this.where(this.cards[ids[0]]);
      const strip = this.strips[from] ? this.strips[from].up : 0;
      const targets = [...this.g.founds, ...this.g.cells, ...this.g.cols].filter((to) => Model.fits(this.g, ids, from, to));
      this.drag = { from, i, ids, touch, strip, targets, dx: clamp(px - home.x, 0, this.w), dy: clamp(py - home.y, 0, this.h), px, py, t: 0, to: null };
      ids.forEach((id, k) => {
        const c = this.cards[id];
        c.pos = { ...this.where(c) };
        Fx.cancel(c.fly);
        c.trip++;
        c.held = true;
        c.el.classList.remove('is-tight', 'is-fan');
        c.el.classList.add('is-held');
        c.el.style.zIndex = 3000 + k;
        c.el.style.transform = put(c.pos);
        if (!calm()) {
          c.inn.style.transform = HELD;
          play(c.inn, [{ transform: 'none' }, { transform: HELD }], { dur: 130, curve: 'even', owner: this });
          play(c.el, [{ opacity: 0 }, { opacity: 1 }], { dur: 130, curve: 'even', owner: this, pseudo: '::after' });
        }
      });
      this.host.classList.add('is-dragging');
      this.hand = {};
      Fx.draw(1e9, (t, ms) => this.follow(ms), this.hand);
      return true;
    }

    carry(px, py) { if (this.drag) { this.drag.px = px; this.drag.py = py; } }

    follow(ms) {
      const d = this.drag;
      if (!d) return;
      d.t += ms;
      const rise = this.h * (d.touch ? 0.2 : 0.03) * ease.even(clamp(d.t / 140));
      const k = calm() ? 1 : 1 - Math.exp(-ms / 20);
      d.ids.forEach((id, i) => {
        const c = this.cards[id];
        if (i === 0) c.pos = { x: d.px - d.dx, y: d.py - d.dy - rise };
        else {
          const a = this.cards[d.ids[i - 1]].pos;
          c.pos.x += (a.x - c.pos.x) * k;
          c.pos.y += (a.y + d.strip - c.pos.y) * k;
        }
        c.el.style.transform = put(c.pos);
      });
      this.aimAt(this.under());
    }

    under() {
      const d = this.drag;
      const { w, h, g } = this;
      const a = this.cards[d.ids[0]].pos;
      const over = (z) => Math.max(0, Math.min(a.x + w, z.x + z.w) - Math.max(a.x, z.x)) * Math.max(0, Math.min(a.y + h, z.y + z.h) - Math.max(a.y, z.y));
      let best = null;
      let most = w * h * 0.12;
      for (const p of d.targets) {
        const v = over(this.zone(p));
        if (v > most) { most = v; best = p; }
      }
      const near = [...g.founds, ...g.cells, ...g.cols].find((p) => {
        if (p === d.from) return false;
        const z = this.zone(p);
        return d.px >= z.x && d.px <= z.x + z.w && d.py >= z.y && d.py <= z.y + z.h;
      });
      d.over = near || null;
      return near && d.targets.includes(near) ? near : best;
    }

    aimAt(to) {
      const d = this.drag;
      if (d.to === to) return;
      d.to = to;
      if (to) this.frame(this.aim, this.boxOf(to, this.g.piles[to].length - 1));
      this.aim.classList.toggle('is-on', !!to);
    }

    frame(el, box) {
      el.style.transform = put(box);
      el.style.width = `${box.w}px`;
      el.style.height = `${box.h}px`;
    }

    letGo() {
      const d = this.drag;
      if (!d) return null;
      this.drag = null;
      Fx.drop(this.hand);
      this.aim.classList.remove('is-on');
      this.host.classList.remove('is-dragging');
      return d;
    }

    elementOf({ pile, i }) {
      const p = this.g.piles[pile];
      return p.length && i >= 0 ? this.cards[p[Math.min(i, p.length - 1)]].el : this.marks[pile];
    }

    point(stop, picked = null) {
      if (!stop) { this.unpoint(); return; }
      if (picked) this.untip();
      if (stop.pile[0] === 't' && stop.i >= 0) this.reveal(stop.pile, stop.i);
      this.pointed = { stop, picked };
      this.redraw();
    }

    unpoint() {
      this.pointed = null;
      this.redraw();
    }

    redraw() {
      const { pointed: at, tip } = this;
      if (tip && this.g.piles[tip.pile][tip.i] !== tip.card) this.untip();
      else if (tip && this.at) {
        this.frame(this.glow, this.boxOf(tip.pile, tip.i));
        this.glow.classList.add('is-on');
      }
      this.spot.classList.toggle('is-on', !!at);
      this.pick.classList.toggle('is-on', !!(at && at.picked));
      if (!at || !this.at) return;
      this.frame(this.spot, this.spotOf(at.stop.pile, at.stop.i));
      if (at.picked) this.frame(this.pick, this.boxOf(at.picked.pile, at.picked.i));
    }

    keep(press) {
      const p = this.g.piles[press.at.pile];
      if (press.card === undefined) return !p.length;
      press.at.i = p.indexOf(press.card);
      return press.at.i >= 0;
    }

    rollFrom(press) {
      const f = this.strips[press.at.pile];
      if (!f || !f.most || press.at.i < 0) return false;
      const { i, pile } = press.at;
      if (i >= f.downs && !f.tight[i] && Model.lift(this.g, pile, i)) return false;
      this.roll = { pile, see: f.see, y: press.y };
      return true;
    }

    listen() {
      const { host, opt } = this;
      let press = null;
      let before = { at: -1e9, x: 0, y: 0 };
      const brief = (e, was) => e.timeStamp - was.since < BRIEF;
      const spot = (e) => {
        const b = host.getBoundingClientRect();
        return { x: e.clientX - b.left - host.clientLeft, y: e.clientY - b.top - host.clientTop };
      };
      host.addEventListener('pointerdown', (e) => {
        if (press || e.button || !this.g || e.target.closest('button, .sol-card')) return;
        if (!opt.ready()) return;
        if (this.dealing) { this.finish(); if (opt.rest) opt.rest(); return; }
        const p = spot(e);
        const touch = e.pointerType !== 'mouse';
        const at = this.hit(p.x, p.y, touch);
        if (!at) return;
        press = { id: e.pointerId, ...p, at, card: this.g.piles[at.pile][at.i], touch, moved: false, since: e.timeStamp, most: 0, told: false };
        try { host.setPointerCapture(e.pointerId); } catch (err) { press.loose = true; }
      });
      host.addEventListener('pointermove', (e) => {
        if (!press || e.pointerId !== press.id) return;
        const p = spot(e);
        const away = far(p, press);
        press.most = Math.max(press.most, away);
        if (this.drag) { this.carry(p.x, p.y); return; }
        if (this.roll) { this.scroll(this.roll.pile, this.roll.see - (p.y - this.roll.y) / READ); return; }
        if (press.moved || away < (!press.touch ? SLIP.mouse : brief(e, press) ? SLIP.touch : SLIP.held)) return;
        press.moved = true;
        if (press.at.pile === 'stock' || press.at.i < 0) return;
        opt.before();
        if (!opt.ready() || !this.keep(press) || this.rollFrom(press)) return;
        if (this.grab(press.at.pile, press.at.i, press.x, press.y, press.touch)) this.carry(p.x, p.y);
        else {
          press.told = true;
          opt.stuck(press.at.pile, press.at.i);
        }
      });
      const strike = (was) => {
        if (was.at.pile !== 'stock' && !this.keep(was)) return false;
        const now = performance.now();
        const twice = now - before.at < 260 && far(was, before) < 10;
        before = { at: twice ? -1e9 : now, x: was.x, y: was.y };
        if (twice && was.at.pile !== 'stock') return false;
        const f = this.strips[was.at.pile];
        if (!f || !f.tight[was.at.i]) {
          this.untip();
          return opt.tap(was.at.pile, was.at.i);
        }
        this.reveal(was.at.pile, was.at.i);
        return false;
      };
      const release = (e, was) => {
        if (this.roll) { this.roll = null; return; }
        const p = spot(e);
        const lifted = e.type === 'pointerup';
        const slipped = lifted && was.touch && !was.told && brief(e, was) && Math.max(was.most, far(p, was)) <= NEAR;
        if (this.drag) {
          this.carry(p.x, p.y);
          this.follow(0);
          const d = this.letGo();
          if (lifted && d.to) { opt.drop(d.from, d.i, d.to); return; }
          if (slipped && !d.over && strike(was)) return;
          this.sync('back', { ids: d.ids });
          if (lifted && d.over) opt.miss(d.from, d.i, d.over);
        } else if (lifted && (!was.moved || slipped)) {
          opt.before();
          strike(was);
        }
      };
      const up = (e) => {
        if (!press || e.pointerId !== press.id) return;
        const was = press;
        press = null;
        release(e, was);
        opt.after();
      };
      host.addEventListener('pointerup', up);
      host.addEventListener('pointercancel', up);
      host.addEventListener('click', (e) => {
        if (e.detail || !this.g || !opt.ready()) return;
        const el = e.target.closest('.cd, .mk');
        if (!el) return;
        opt.before();
        const id = Number(el.dataset.id);
        const pile = el.dataset.pile || Object.keys(this.g.piles).find((p) => this.g.piles[p].includes(id));
        opt.tap(pile, el.dataset.pile ? -1 : this.g.piles[pile].indexOf(id));
        opt.after();
      });
      host.addEventListener('wheel', (e) => {
        if (e.ctrlKey || !this.g || !this.strips || this.drag) return;
        const p = spot(e);
        const t = this.g.cols.find((c) => { const z = this.zone(c); return p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h; });
        const f = t && this.strips[t];
        if (!f || !f.most) return;
        e.preventDefault();
        this.wheel = (this.wheel || 0) + e.deltaY * (e.deltaMode ? 16 : 1);
        const n = Math.trunc(this.wheel / READ);
        if (!n) return;
        this.wheel -= n * READ;
        this.scroll(t, f.see + n);
      }, { passive: false });
      host.addEventListener('contextmenu', (e) => e.preventDefault());
      host.addEventListener('dragstart', (e) => e.preventDefault());
    }

    win() {
      const { g, W, H, w, h } = this;
      this.unpoint();
      if (calm()) return Fx.wait(200, this);
      const rows = g.founds.map((f) => g.piles[f].slice().sort((a, b) => g.cards[a].r - g.cards[b].r));
      const n = rows.length;
      const lead = Math.min(h * 1.1, (H - 16 - h) / Math.max(1, n - 1));
      const y0 = (H - lead * (n - 1) - h) / 2;
      const step = Math.min(w * 0.66, (W - 16 - w) / 12);
      const x0 = (W - step * 12 - w) / 2;
      const lag = n > 4 ? 60 : 100;
      const spread = 960;
      const all = rows.flatMap((ids, r) => ids.map((id, j) => ({ c: this.cards[id], from: { ...this.cards[id].at }, x: x0 + j * step, y: y0 + r * lead, j, r, s: g.cards[id].s })));
      const total = lag * (n - 1) + 400 + spread;
      const path = (q, t) => {
        const at = q.r * lag;
        const go = ease.carry(span(t, at, at + 460));
        const hand = ease.heavy(span(t, at + 400, at + 400 + spread)) * step * 12;
        return { x: lerp(q.from.x, x0, go) + Math.min(hand, q.x - x0), y: lerp(q.from.y, q.y, go) };
      };
      const beats = Array.from({ length: 41 }, (_, i) => i / 40);
      for (const q of all) {
        q.c.trip++;
        this.squeeze(q.c, { k: 1 });
        q.c.at = { ...q.c.at, x: q.x, y: q.y };
        q.c.el.style.zIndex = 1000 + q.r * 20 + q.j;
        q.c.el.style.transform = put(q);
        q.c.fly = play(q.c.el, beats.map((p) => ({ transform: put(path(q, p * total)), offset: p })), { dur: total, curve: 'linear', owner: this });
      }
      return new Promise((done) => {
        Fx.after(total + 560, () => {
          let end = 0;
          for (const q of all) {
            const delay = q.j * 34 + q.r * (n > 4 ? 40 : 80);
            const edge = q.j === 12;
            this.light.fade({ x: q.x, y: q.y, w: edge ? w : step, h: n > 4 && q.r < n - 1 ? Math.min(h, lead) : h }, q.s, delay, 1050, edge ? 4 : 2, n > 4 ? 4 : 6);
            q.c.el.style.opacity = 0;
            play(q.c.el, [{ opacity: 1 }, { opacity: 0 }], { delay, dur: 150, curve: 'even', owner: this });
            end = Math.max(end, delay);
          }
          this.gone = true;
          Fx.after(end + 380, done, this);
        }, this);
      });
    }
  }

  window.SolitaireView = { Table, layout, fan, READ };
})();
