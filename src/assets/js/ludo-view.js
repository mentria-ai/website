(() => {
  'use strict';
  const { clamp, lerp, span, ease, CURVE, random, calm, Track } = window.LudoFx;
  const { TRACK, LANE, SAFE, HOME, spot, facing, choices } = window.LudoModel;
  const { TONE, FORM, PAWN, token, board, lit, litStar, star, wedge, strokes } = window.LudoArt;
  const TAU = Math.PI * 2;
  const HEAD = 0.49;
  const PAIR = [[-0.21, 0.8], [0.21, 0.8]];
  const BASE = 1.32;
  const IN = 0.5;
  const PODIUM = 2.15;
  const AROUND = 0.75;
  const LOCAL = facing(0);
  const CELLS = TRACK.concat(...LANE).map((at) => ({ at, far: Math.hypot(at[0] - 7.5, at[1] - 7.5) }));
  const arc = (q) => 4 * q * (1 - q);
  const nameOf = (m) => `${m.p}-${m.t}`;

  function rests({ seats, pos, order, top, lead, won, geo = LOCAL }) {
    const { SLOTS, REST, point } = geo;
    const pawns = new Map();
    const crowds = new Map();
    const cells = new Map();
    for (const p of seats) {
      const line = order[p].map((t, i) => ({ t, at: REST[p][i] })).sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
      pos[p].forEach((v, t) => {
        const key = `${p}-${t}`;
        if (v < 0) {
          const [x, y] = SLOTS[p][t];
          pawns.set(key, { x, y, k: BASE, z: Math.round(y * 10), o: 1, cell: key });
        } else if (v === HOME) {
          const i = Math.max(0, order[p].indexOf(t));
          const [x, y] = REST[p][i];
          pawns.set(key, won === p
            ? { x: 7.5 + (line.findIndex((o) => o.t === t) - (line.length - 1) / 2) * 1.9, y: 7.25, k: PODIUM, z: 900, o: 1, cell: key }
            : { x, y: y + 0.07, k: IN, z: Math.round(y * 10) + 2, o: 1, cell: key });
        } else {
          const at = point(p, v);
          const cell = at.join();
          if (!cells.has(cell)) cells.set(cell, { at, list: [] });
          cells.get(cell).list.push({ key, p });
        }
      });
    }
    for (const [cell, { at: [x, y], list }] of cells) {
      const n = list.length;
      const z = Math.round(y * 10) + 1;
      if (n < 3) {
        list.forEach(({ key }, i) => {
          const [dx, k] = n > 1 ? PAIR[i] : [0, 1];
          pawns.set(key, { x: x + dx, y, k, z, o: 1, cell });
        });
        continue;
      }
      const mine = list.filter((o) => o.p === top);
      const pool = mine.length ? mine : list;
      const shown = pool.find((o) => o.key === lead) || pool[pool.length - 1];
      list.forEach((o) => pawns.set(o.key, { x, y, k: 1, z: o === shown ? z + 1 : z, o: o === shown ? 1 : 0, cell }));
      const who = seats.map((p) => [p, list.filter((o) => o.p === p).length]).filter(([, c]) => c);
      crowds.set(cell, { x, y, n, who });
    }
    return { pawns, crowds };
  }

  const landing = (m, order, geo) => (m.to === HOME ? geo.REST[m.p][order[m.p].length] : geo.point(m.p, m.to));

  function touch(x, y, s) {
    const head = s.y - HEAD * s.k;
    const dy = y < head ? (head - y) * 1.9 : y > s.y ? y - s.y : 0;
    return Math.hypot(x - s.x, dy);
  }

  function pickAt(x, y, moves, pawns, order, px, geo = LOCAL) {
    if (!moves.length) return null;
    const finger = 20 / px;
    const lands = moves.map((m) => {
      const at = landing(m, order, geo);
      return { m, cell: at.join(), far: Math.hypot(x - at[0], y - at[1]) };
    }).sort((a, b) => a.far - b.far);
    const onCell = (cell) => moves.find((m) => pawns.get(nameOf(m)).cell === cell);
    if (lands[0].far <= 0.45 && !onCell(lands[0].cell)) return lands[0].m;

    const near = [...pawns].filter(([, s]) => s.o).map(([key, s]) => ({ key, s, far: touch(x, y, s) })).sort((a, b) => a.far - b.far)[0];
    const reach = near.s.k === BASE ? 1 : clamp(finger, 0.7, 0.78);
    if (near.far <= reach) {
      const mover = onCell(near.s.cell);
      if (mover) return mover;
      const target = lands.find((o) => o.cell === near.s.cell);
      if (target) return target.m;
      const mine = near.s.k === IN && Number(near.key[0]) === moves[0].p;
      return (mine && moves.find((m) => m.to === HOME)) || null;
    }
    return lands[0].far <= clamp(finger, 0.6, 0.72) ? lands[0].m : null;
  }

  const paths = {};
  const path2d = (key, make) => paths[key] || (paths[key] = new Path2D(make()));
  const pawnPath = () => path2d('pawn', () => PAWN.body);
  const wedgePath = (p) => path2d(`wedge${p}`, () => `M${wedge(p).map(([x, y]) => `${x} ${y}`).join('L')}Z`);

  function burst(seed, dir) {
    const rnd = random(seed);
    const parts = [];
    const fly = (cx, cy, hx, hy, more) => {
      const ox = cx - hx;
      const oy = cy - hy;
      const far = Math.hypot(ox, oy) || 1;
      const go = lerp(34, 80, rnd());
      const part = {
        cx, cy,
        dx: ox / far * go + dir.x * lerp(16, 52, rnd()),
        dy: oy / far * go * 0.8 + dir.y * lerp(16, 52, rnd()) - lerp(4, 22, rnd()),
        fall: lerp(6, 24, rnd()),
        spin: (rnd() - 0.5) * 2.4,
        wait: rnd() * 0.09,
        ...more
      };
      part.near = part.dy > 4;
      parts.push(part);
    };
    strokes().forEach((pts) => {
      const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
      const cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
      fly(cx, cy, 50, 52, { pts: pts.map(([x, y]) => [x - cx, y - cy]) });
    });
    for (let i = 0; i < 30; i++) {
      let x;
      let y;
      if (i % 3) {
        y = lerp(48, 88, rnd());
        x = 50 + (rnd() - 0.5) * lerp(16, 46, (y - 48) / 40);
      } else {
        const a = rnd() * TAU;
        const r = Math.sqrt(rnd()) * 16;
        x = 50 + Math.cos(a) * r;
        y = 27 + Math.sin(a) * r;
      }
      fly(x, y, 50, 55, { dot: lerp(3.4, 8.2, rnd()), pale: rnd() < 0.35 });
    }
    return (c, u, o, p, back, near) => {
      const tone = TONE[p];
      const k = FORM.size * o.k / 100;
      c.save();
      c.translate(o.x, o.y + FORM.drop * o.k);
      c.scale(k, k);
      c.translate(-FORM.gx, -FORM.gy);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      if (near !== true) {
        const body = back ? ease.inOut(span(u, 0.5, 0.8)) * (1 - span(u, 0.85, 1)) : 1 - ease.out(span(u, 0, 0.3));
        if (body > 0) {
          c.globalAlpha = body;
          c.fillStyle = tone.fill;
          c.fill(pawnPath());
        }
      }
      for (const f of parts) {
        if (near !== undefined && f.near !== near) continue;
        const go = back ? 1 - ease.out(span(u, f.wait, 0.72 + f.wait * 2)) : ease.out(span(u, f.wait * 0.6, 1));
        const show = back
          ? (f.dot ? span(u, f.wait, 0.3) * (1 - span(u, 0.6, 0.86)) : span(u, f.wait, 0.4)) * (1 - span(u, 0.8, 1))
          : 1 - ease.inOut(span(u, 0.4 + f.wait * 1.5, 0.92 + f.wait * 0.8));
        if (show <= 0) continue;
        const far = back ? 0.62 : 1;
        c.save();
        c.translate(f.cx + f.dx * go * far, f.cy + f.dy * go * far + (back ? 0 : f.fall * go * go));
        c.rotate(f.spin * go);
        if (f.pts) {
          c.beginPath();
          f.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
          for (const [w, a, color] of [[17, 0.13, tone.glow], [9.5, 0.3, tone.glow], [4.4, 1, tone.core]]) {
            c.globalAlpha = show * a;
            c.lineWidth = w;
            c.strokeStyle = color;
            c.stroke();
          }
        } else {
          const s = f.dot * lerp(1, 0.55, back ? 0 : go);
          const early = back ? 1 : span(u, 0, 0.12);
          c.globalAlpha = show * early * 0.24;
          c.fillStyle = tone.glow;
          c.fillRect(-s * 1.1, -s * 1.1, s * 2.2, s * 2.2);
          c.globalAlpha = show * early;
          c.fillStyle = f.pale ? tone.core : tone.glow;
          c.fillRect(-s / 2, -s / 2, s, s);
        }
        c.restore();
      }
      c.restore();
    };
  }

  const tf = (r) => `translate(${((r.x - 0.5) * 100).toFixed(2)}%, ${((r.y - 0.5) * 100).toFixed(2)}%) scale(${r.k.toFixed(4)})`;
  const same = (a, b) => a.o === b.o && tf(a) === tf(b);

  function ringOf(who, n) {
    let at = 0;
    const parts = who.map(([p, c]) => {
      const from = at;
      at += c / n * 100;
      return `${TONE[p].glow} ${from.toFixed(2)}% ${at.toFixed(2)}%`;
    });
    return `conic-gradient(${parts.join(', ')})`;
  }

  class Board {
    constructor(host, { label = () => '' } = {}) {
      this.host = host;
      this.label = label;
      this.tracks = new Set();
      this.pawns = new Map();
      this.badges = new Map();
      this.seats = [0, 1, 2, 3];
      this.pos = [0, 1, 2, 3].map(() => [-1, -1, -1, -1]);
      this.order = [[], [], [], []];
      this.starState = {};
      this.won = -1;
      this.top = -1;
      this.lead = '';
      this.turn = -1;
      this.moves = [];
      this.stops = [];
      this.seed = 5;
      this.px = 24;
      this.k = 0;
      this.geo = LOCAL;
      host.innerHTML = '<div class="lb-art"></div><div class="lb-turns"></div><canvas class="lb-under" aria-hidden="true"></canvas><div class="lb-lit"></div><div class="lb-stars"></div><div class="lb-marks"></div><div class="lb-pawns"><div class="lb-veil"></div><div class="lb-podium"></div></div><canvas class="lb-over" aria-hidden="true"></canvas>';
      const $ = (s) => host.querySelector(s);
      this.el = { art: $('.lb-art'), turns: $('.lb-turns'), under: $('.lb-under'), lit: $('.lb-lit'), stars: $('.lb-stars'), pawns: $('.lb-pawns'), veil: $('.lb-veil'), podium: $('.lb-podium'), marks: $('.lb-marks'), over: $('.lb-over') };
      host.style.setProperty('--a', FORM.size);
      host.style.setProperty('--al', 0.5 - FORM.size * FORM.gx / 100);
      host.style.setProperty('--at', 0.5 + FORM.drop - FORM.size * FORM.gy / 100);
      this.place();
    }

    place() {
      const { YARD, TRACK: way } = this.geo;
      this.el.lit.innerHTML = lit(this.geo);
      this.wedges = [...this.el.lit.querySelectorAll('.lb-wedge')];
      this.el.turns.innerHTML = [0, 1, 2, 3].map((p) => `<i class="lb-turn" style="--cx:${YARD[p][0]};--cy:${YARD[p][1]};--tone:${TONE[p].glow};--soft:${TONE[p].core}"></i>`).join('');
      this.el.stars.innerHTML = SAFE.map((i) => `<i class="lb-star" data-i="${i}" style="--cx:${way[i][0]};--cy:${way[i][1]}">${litStar()}</i>`).join('');
      this.stars = new Map([...this.el.stars.children].map((s) => [Number(s.dataset.i), s]));
    }

    face(k) {
      if (k === this.k) return;
      this.finish();
      this.k = k;
      this.geo = facing(k);
      this.place();
      this.turnTo(this.turn);
      if (!this.pawns.size) return;
      this.el.art.innerHTML = board(this.seats, this.geo);
      const held = [...this.pawns.values()].find((pawn) => pawn.el.classList.contains('is-cursor'));
      this.choose(this.moves);
      if (held) this.cursor(held);
      this.sync();
    }

    dress(seats) {
      this.seats = seats.slice();
      this.el.art.innerHTML = board(seats, this.geo);
      this.pawns.forEach((pawn) => pawn.el.remove());
      this.pawns.clear();
      for (const p of seats) {
        for (let t = 0; t < 4; t++) {
          const el = document.createElement('div');
          el.className = 'tk';
          el.dataset.pawn = `${p}-${t}`;
          el.style.setProperty('--tone', TONE[p].glow);
          el.style.setProperty('--soft', TONE[p].core);
          el.innerHTML = `<i class="tk-ground"></i><i class="tk-ring"></i><div class="tk-body">${token(p)}</div>`;
          this.el.pawns.append(el);
          this.pawns.set(`${p}-${t}`, { p, t, el, ground: el.children[0], body: el.children[2] });
        }
      }
    }

    load(seats, pos) {
      this.finish();
      if (seats.join() !== this.seats.join() || !this.pawns.size) this.dress(seats);
      this.won = -1;
      this.top = -1;
      this.lead = '';
      this.pos = pos.map((list) => list.slice());
      this.order = this.pos.map((list) => list.map((v, t) => (v === HOME ? t : -1)).filter((t) => t >= 0));
      this.choose([]);
      this.sync();
    }

    size(px) {
      this.px = px;
      this.host.style.setProperty('--s', `${px}px`);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const wide = Math.round((15 + AROUND * 2) * px * dpr);
      for (const c of [this.el.under, this.el.over]) if (c.width !== wide) { c.width = wide; c.height = wide; }
      this.scale = wide / (15 + AROUND * 2);
      this.paint();
    }

    rests() { return rests(this); }

    sync() {
      const { pawns, crowds } = this.rests();
      for (const [key, pawn] of this.pawns) this.rest(pawn, pawns.get(key));
      this.badges.forEach((b) => b.remove());
      this.badges.clear();
      crowds.forEach((c, cell) => this.badge(cell, c));
      SAFE.forEach((i) => {
        const who = this.owner(i);
        this.starState[i] = who;
        const s = this.stars.get(i);
        s.style.opacity = who ? 1 : 0;
        if (who) this.tint(s, who);
      });
      this.wedges.forEach((w, p) => { w.style.opacity = this.wedgeLevel(p); });
      this.el.veil.style.opacity = this.won >= 0 ? 1 : 0;
      this.el.podium.style.opacity = this.won >= 0 ? 1 : 0;
    }

    rest(pawn, r) {
      pawn.el.style.transform = tf(r);
      pawn.el.style.zIndex = r.z;
      pawn.el.style.opacity = r.o;
    }

    badge(cell, c) {
      const el = document.createElement('b');
      el.className = 'lb-count';
      el.style.setProperty('--cx', c.x);
      el.style.setProperty('--cy', c.y);
      el.append(document.createElement('span'));
      this.fill(el, c);
      this.el.pawns.append(el);
      this.badges.set(cell, el);
      return el;
    }

    fill(el, c) {
      el.style.backgroundImage = ringOf(c.who, c.n);
      el.firstChild.textContent = c.n;
    }

    recount(track, before, after, leave, land) {
      for (const [cell, el] of [...this.badges]) {
        const was = before.get(cell);
        const now = after.get(cell);
        const when = cell === leave ? 60 : land;
        if (!now) {
          this.badges.delete(cell);
          el.style.opacity = 0;
          track.move(el, [{ opacity: 1 }, { opacity: 0 }], when, 140, CURVE.inOut);
          track.after(() => el.remove());
        } else if (was && (was.n !== now.n || ringOf(was.who, was.n) !== ringOf(now.who, now.n))) {
          track.at(calm() ? 0 : when, () => this.fill(el, now));
          track.after(() => this.fill(el, now));
        }
      }
      for (const [cell, c] of after) if (!this.badges.has(cell)) track.move(this.badge(cell, c), [{ opacity: 0 }, { opacity: 1 }], cell === leave ? 60 : land, 180, CURVE.inOut);
    }

    wedgeLevel(p) { return this.seats.includes(p) ? this.order[p].length * 0.075 : 0; }

    owner(i) { return this.seats.filter((p) => this.pos[p].some((v) => v >= 0 && v <= 50 && spot(p, v) === i)).join(''); }

    tint(el, who) {
      const tone = who.length > 1 ? { core: '#dbe4ec', glow: '#9fb2c2' } : TONE[Number(who)];
      el.style.setProperty('--core', tone.core);
      el.style.setProperty('--glow', tone.glow);
    }

    turnTo(p) {
      this.turn = p;
      [...this.el.turns.children].forEach((el, i) => el.classList.toggle('is-on', i === p));
    }

    raise(p) {
      if (p === this.top) return;
      const before = this.rests().pawns;
      this.top = p;
      const after = this.rests().pawns;
      const track = new Track(this);
      for (const [key, pawn] of this.pawns) {
        const a = before.get(key);
        const b = after.get(key);
        this.rest(pawn, b);
        if (!same(a, b)) track.move(pawn.el, [{ transform: tf(a), opacity: a.o }, { transform: tf(b), opacity: b.o }], 0, 160, CURVE.inOut);
      }
      track.play();
    }

    choose(moves) {
      this.moves = moves;
      const { pawns } = this.rests();
      this.stops = choices(moves).map((c) => moves.find((m) => m.from === c.from && pawns.get(nameOf(m)).o) || c);
      this.host.classList.toggle('has-choice', moves.length > 0);
      for (const [key, pawn] of this.pawns) {
        const live = moves.some((m) => nameOf(m) === key);
        const stop = this.stops.find((m) => nameOf(m) === key);
        pawn.el.classList.remove('is-cursor');
        pawn.el.classList.toggle('is-live', live);
        pawn.el.classList.toggle('is-still', !live && moves.length > 0 && pawn.p === moves[0].p && this.pos[pawn.p][pawn.t] !== HOME);
        if (stop) {
          pawn.el.tabIndex = 0;
          pawn.el.setAttribute('role', 'button');
          pawn.el.setAttribute('aria-label', this.label(stop));
        } else ['tabindex', 'role', 'aria-label'].forEach((name) => pawn.el.removeAttribute(name));
      }
      this.el.marks.innerHTML = this.stops.map((m) => {
        const [x, y] = landing(m, this.order, this.geo);
        return `<i class="lb-mark${m.hits.length ? ' is-hit' : ''}${m.to === HOME ? ' is-home' : ''}" data-pawn="${nameOf(m)}" style="--cx:${x};--cy:${y};--tone:${TONE[m.p].glow};--soft:${TONE[m.p].core}"></i>`;
      }).join('');
    }

    cursor(m, focus) {
      const key = m ? nameOf(m) : '';
      this.pawns.forEach((pawn, k) => pawn.el.classList.toggle('is-cursor', k === key));
      [...this.el.marks.children].forEach((el) => el.classList.toggle('is-cursor', el.dataset.pawn === key));
      if (m && focus) this.pawns.get(key).el.focus({ preventScroll: true });
    }

    find(clientX, clientY) {
      const r = this.host.getBoundingClientRect();
      return pickAt((clientX - r.left) / this.px, (clientY - r.top) / this.px, this.moves, this.rests().pawns, this.order, this.px, this.geo);
    }

    finish() {
      [...this.tracks].forEach((t) => t.end(false));
      this.paint();
    }

    paint() {
      const live = [...this.tracks].some((t) => t.draws.length);
      const pens = ['under', 'over'].map((name) => {
        const node = this.el[name];
        node.style.display = live ? 'block' : 'none';
        if (!live) return null;
        const c = node.getContext('2d');
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1;
        c.clearRect(0, 0, node.width, node.height);
        c.setTransform(this.scale, 0, 0, this.scale, AROUND * this.scale, AROUND * this.scale);
        return c;
      });
      if (live) for (const track of this.tracks) for (const fn of track.draws) fn(pens[0], pens[1], track.t);
    }

    cell(c, [x, y], p, a) {
      if (a <= 0) return;
      const tone = TONE[p];
      c.beginPath();
      c.roundRect(x - 0.465, y - 0.465, 0.93, 0.93, 0.15);
      c.globalAlpha = a * 0.3;
      c.fillStyle = tone.glow;
      c.fill();
      c.strokeStyle = tone.glow;
      c.globalAlpha = a * 0.26;
      c.lineWidth = 0.17;
      c.stroke();
      c.globalAlpha = a * 0.9;
      c.strokeStyle = tone.core;
      c.lineWidth = 0.045;
      c.stroke();
    }

    shiftStars(track, when) {
      SAFE.forEach((i) => {
        const was = this.starState[i];
        const now = this.owner(i);
        if (was === now) return;
        const el = this.stars.get(i);
        this.starState[i] = now;
        el.style.opacity = now ? 1 : 0;
        if (!now) {
          track.move(el, [{ opacity: 1 }, { opacity: 0 }], 60, 260, CURVE.inOut);
          return;
        }
        if (was) {
          track.at(when, () => this.tint(el, now));
          track.after(() => this.tint(el, now));
        } else this.tint(el, now);
        if (was && now.length <= was.length) return;
        track.move(el, [{ opacity: was ? 1 : 0, transform: 'translate(-50%, -50%) rotate(-72deg) scale(0.45)' }, { opacity: 1, transform: 'translate(-50%, -50%) rotate(0deg) scale(1)' }], when, 520, CURVE.out);
        const tone = TONE[Number([...now].find((p) => !was.includes(p)) ?? now[0])];
        const shape = path2d('star', () => star(0, 0, 0.5, 0.5));
        const at = this.geo.TRACK[i];
        track.draw(when + 760, (u, o, t) => {
          for (const lag of [0, 130]) {
            const q = span(t, when + 60 + lag, when + 630 + lag);
            if (q <= 0 || q >= 1) continue;
            const k = lerp(1.1, 2.3, ease.out(q));
            const a = (1 - ease.inOut(q)) * (lag ? 0.4 : 0.75);
            u.save();
            u.translate(at[0], at[1]);
            u.scale(k, k);
            u.lineJoin = 'round';
            u.strokeStyle = tone.glow;
            u.globalAlpha = a;
            u.lineWidth = 0.05 / k;
            u.stroke(shape);
            u.globalAlpha = a * 0.25;
            u.lineWidth = 0.17 / k;
            u.stroke(shape);
            u.restore();
          }
        });
      });
    }

    swap(track, pawn, a, b) {
      track.add(pawn.el, [{ transform: tf(a), opacity: a.o, offset: 0 }, { transform: tf(a), opacity: 0, offset: 0.48 }, { transform: tf(b), opacity: 0, offset: 0.52 }, { transform: tf(b), opacity: b.o, offset: 1 }], { delay: 0, duration: 300, easing: 'linear' });
    }

    legs(m, first, last) {
      const { point } = this.geo;
      if (m.from < 0) return [{ t0: 0, t1: 520, a: first, b: last, h: 1.5, lean: 9, at: point(m.p, 0) }];
      const out = [];
      const n = m.to - m.from;
      let t = 0;
      for (let i = 1; i <= n; i++) {
        const at = point(m.p, m.from + i);
        const end = i === n;
        const hit = end && m.hits.length > 0;
        const home = end && m.to === HOME;
        const long = hit ? 300 : home ? 360 : n === 1 ? 260 : i === 1 ? 190 : end ? 200 : 165;
        out.push({ t0: t, t1: t + long, a: i === 1 ? first : out[out.length - 1].b, b: end ? last : { x: at[0], y: at[1], k: 1 }, h: hit ? 0.95 : home ? 0.75 : 0.42, lean: hit ? 9 : 5, at: home ? null : at });
        t += long;
      }
      return out;
    }

    go(m) {
      const track = new Track(this);
      const me = nameOf(m);
      this.top = m.p;
      this.lead = me;
      const before = this.rests();
      this.choose([]);
      m.hits.forEach((h) => { this.pos[h.p][h.t] = -1; });
      this.pos[m.p][m.t] = m.to;
      if (m.to === HOME) this.order[m.p].push(m.t);
      const after = this.rests();
      const first = before.pawns.get(me);
      const last = after.pawns.get(me);

      if (calm()) {
        for (const [key, pawn] of this.pawns) {
          const a = before.pawns.get(key);
          const b = after.pawns.get(key);
          this.rest(pawn, b);
          if (same(a, b)) continue;
          this.swap(track, pawn, a, b);
        }
        this.recount(track, before.crowds, after.crowds, first.cell, 0);
        this.shiftStars(track, 0);
        this.wedges[m.p].style.opacity = this.wedgeLevel(m.p);
        track.ready = track.done;
        return track.play();
      }

      const legs = this.legs(m, first, last);
      const final = legs[legs.length - 1];
      const land = final.t1;
      const contact = final.t0 + (final.t1 - final.t0) * 0.82;
      const way = { x: final.b.x - final.a.x, y: final.b.y - final.a.y };
      const far = Math.hypot(way.x, way.y) || 1;
      way.x /= far;
      way.y /= far;

      const state = (ms) => {
        const leg = legs.find((l) => ms <= l.t1) || final;
        const p = span(ms, leg.t0, leg.t1);
        const q = span(p, 0.05, 0.95);
        const go = lerp(q, ease.inOut(q), 0.3);
        const dx = leg.b.x - leg.a.x;
        return { x: lerp(leg.a.x, leg.b.x, go), y: lerp(leg.a.y, leg.b.y, go), k: lerp(leg.a.k, leg.b.k, go), h: leg.h * arc(q), rot: Math.sign(Math.abs(dx) < 0.2 ? 0 : dx) * lerp(-leg.lean, leg.lean * 0.7, q) * Math.sin(Math.PI * q) };
      };

      const mover = this.pawns.get(me);
      this.rest(mover, last);
      mover.el.style.zIndex = 700;
      track.after(() => { mover.el.style.zIndex = this.rests().pawns.get(me).z; });
      track.film(mover.el, land, (ms) => ({ transform: tf(state(ms)) }));
      track.film(mover.body, land, (ms) => {
        const s = state(ms);
        return { transform: `translateY(${(-s.h / FORM.size * 100).toFixed(2)}%) rotate(${s.rot.toFixed(2)}deg)` };
      });
      track.film(mover.ground, land, (ms) => {
        const { h } = state(ms);
        return { opacity: 1 - Math.min(0.75, h * 0.7), transform: `scale(${(1 - h * 0.2).toFixed(3)})` };
      });

      const struck = new Set(m.hits.map(nameOf));
      for (const [key, pawn] of this.pawns) {
        if (key === me || struck.has(key)) continue;
        const a = before.pawns.get(key);
        const b = after.pawns.get(key);
        this.rest(pawn, b);
        if (same(a, b)) continue;
        const joins = b.cell === last.cell;
        const frames = b.o >= a.o
          ? [{ transform: tf(a), opacity: b.o }, { transform: tf(b), opacity: b.o }]
          : [{ transform: tf(a), opacity: a.o }, { transform: tf(b), opacity: a.o, offset: 0.98 }, { transform: tf(b), opacity: b.o }];
        track.move(pawn.el, frames, joins ? Math.max(0, land - 170) : 40, 200, CURVE.inOut);
      }
      this.recount(track, before.crowds, after.crowds, first.cell, land - 40);

      m.hits.forEach((h, n) => this.strike(track, h, before.pawns.get(nameOf(h)), after.pawns.get(nameOf(h)), contact + n * 60, way));

      const lights = legs.filter((l) => l.at).map((l) => ({ at: l.at, t: l.t1 - 8, power: l === final ? 1 : 0.8 }));
      track.draw(land + 460, (u, o, ms) => {
        for (const l of lights) this.cell(u, l.at, m.p, l.power * span(ms, l.t, l.t + 40) * (1 - ease.inOut(span(ms, l.t + 80, l.t + 460))));
      });
      this.shiftStars(track, land - 20);
      if (m.to === HOME) this.arrive(track, m.p, last, land);

      track.land = land;
      track.ready = new Promise((go) => {
        track.at(land + (m.hits.length ? 560 : m.to === HOME ? 460 : 60), go);
        track.after(go);
      });
      return track.play();
    }

    strike(track, h, a, b, gone, way) {
      const pawn = this.pawns.get(nameOf(h));
      const back = gone + 430;
      const whole = back + 520;
      const part = (ms) => Math.min(0.999, ms / whole);
      this.rest(pawn, b);
      track.add(pawn.el, [
        { transform: tf(a), opacity: a.o, offset: 0 },
        { transform: tf(a), opacity: a.o, offset: part(gone) },
        { transform: tf(a), opacity: 0, offset: part(gone + 1) },
        { transform: tf(b), opacity: 0, offset: part(gone + 2) },
        { transform: tf(b), opacity: 0, offset: part(back + 300) },
        { transform: tf(b), opacity: 1, offset: part(back + 440) },
        { transform: tf(b), opacity: 1, offset: 1 }
      ], { delay: 0, duration: whole, easing: 'linear' });
      const out = a.o ? burst(this.seed++ * 7 + 3, way) : null;
      const home = burst(this.seed++ * 7 + 3, { x: 0, y: -0.4 });
      track.draw(whole, (u, o, ms) => {
        if (out && ms >= gone && ms < gone + 720) {
          out(u, (ms - gone) / 720, a, h.p, false, false);
          out(o, (ms - gone) / 720, a, h.p, false, true);
        }
        if (ms >= back && ms < whole) home(o, (ms - back) / (whole - back), b, h.p, true);
      });
    }

    arrive(track, p, at, land) {
      const w = this.wedges[p];
      const to = this.wedgeLevel(p);
      const was = w.style.opacity;
      const tone = TONE[p];
      const shape = wedgePath((p + this.k) % 4);
      w.style.opacity = to;
      track.move(w, [{ opacity: was }, { opacity: to }], land, 700, CURVE.inOut);
      track.draw(land + 900, (u, o, ms) => {
        const q = span(ms, land - 10, land + 520);
        const a = 1 - ease.inOut(span(ms, land + 240, land + 900));
        if (q <= 0 || a <= 0) return;
        u.save();
        u.save();
        u.clip(shape);
        const soft = u.createRadialGradient(at.x, at.y, 0, at.x, at.y, 0.3 + 3.4 * ease.out(q));
        soft.addColorStop(0, tone.glow);
        soft.addColorStop(0.55, tone.glow);
        soft.addColorStop(1, `${tone.glow}00`);
        u.fillStyle = soft;
        u.globalAlpha = a * 0.5;
        u.fillRect(5.5, 5.5, 4, 4);
        u.restore();
        u.lineJoin = 'round';
        u.strokeStyle = tone.glow;
        u.globalAlpha = a * ease.out(q) * 0.3;
        u.lineWidth = 0.26;
        u.stroke(shape);
        u.strokeStyle = tone.core;
        u.globalAlpha = a * ease.out(q);
        u.lineWidth = 0.055;
        u.stroke(shape);
        u.restore();
      });
    }

    win(p) {
      const track = new Track(this);
      const before = this.rests().pawns;
      this.won = p;
      this.choose([]);
      const after = this.rests().pawns;
      const { veil, podium } = this.el;
      podium.style.setProperty('--tone', TONE[p].glow);
      veil.style.opacity = 1;
      podium.style.opacity = 1;
      track.move(veil, [{ opacity: 0 }, { opacity: 1 }], 620, 900, CURVE.inOut);
      track.move(podium, [{ opacity: 0 }, { opacity: 1 }], 1250, 1000, CURVE.inOut);
      const line = this.order[p].slice().sort((a, b) => after.get(`${p}-${a}`).x - after.get(`${p}-${b}`).x);
      line.forEach((t, i) => {
        const pawn = this.pawns.get(`${p}-${t}`);
        const a = before.get(`${p}-${t}`);
        const b = after.get(`${p}-${t}`);
        this.rest(pawn, b);
        if (calm()) {
          track.move(pawn.el, [{ opacity: 0 }, { opacity: 1 }], 0, 160);
          return;
        }
        const from = 760 + i * 110;
        const glide = (ms) => ease.inOut(span(ms, from, from + 760));
        track.film(pawn.el, from + 760, (ms) => {
          const q = glide(ms);
          return { transform: tf({ x: lerp(a.x, b.x, q), y: lerp(a.y, b.y, q), k: lerp(a.k, b.k, q) }) };
        });
        track.film(pawn.body, from + 760, (ms) => ({ transform: `translateY(${(-0.4 * arc(glide(ms)) / FORM.size * 100).toFixed(2)}%)` }));
      });
      track.draw(1700, (u, o, ms) => {
        for (const { at, far } of CELLS) {
          const t = ms - 40 - far * 95;
          if (t > 0 && t < 820) this.cell(u, at, p, ease.out(span(t, 0, 130)) * (1 - ease.inOut(span(t, 130, 820))) * 0.85);
        }
      });
      return track.play();
    }

    unveil() {
      const p = this.won;
      if (p < 0) return;
      const track = new Track(this);
      const before = this.rests().pawns;
      this.won = -1;
      const after = this.rests().pawns;
      for (const el of [this.el.veil, this.el.podium]) {
        el.style.opacity = 0;
        track.move(el, [{ opacity: 1 }, { opacity: 0 }], 0, 300, CURVE.inOut);
      }
      this.order[p].forEach((t) => {
        const key = `${p}-${t}`;
        this.rest(this.pawns.get(key), after.get(key));
        this.swap(track, this.pawns.get(key), before.get(key), after.get(key));
      });
      track.play();
    }

    warm() {
      burst(3, { x: 0, y: 0 });
      pawnPath();
    }
  }

  window.LudoView = { rests, pickAt, Board };
})();
