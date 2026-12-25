(() => {
  'use strict';
  const { clamp, lerp, span, ease, CURVE, random, calm, Clock, Track, Stage } = window.SudokuFx;
  const Art = window.SudokuArt;
  const Model = window.SudokuModel;
  const { ALL, gap, peers } = Model;
  const STEP = { unit: 58, win: 96, deal: 58 };
  const HINT = { land: 650, mint: 1200, blend: 420 };

  class Board extends Stage {
    constructor(host) {
      super();
      this.host = host;
      this.sel = -1;
      this.spot = -1;
      this.show = 'live';
      this.lit = new Set();
      this.minted = new Set();
      host.classList.add('sd');
      this.lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.lines.setAttribute('class', 'sd-lines');
      this.lines.setAttribute('aria-hidden', 'true');
      this.grid = document.createElement('div');
      this.grid.className = 'sd-grid';
      this.cells = ALL.map((i) => {
        const el = document.createElement('div');
        el.className = 'c';
        el.dataset.i = i;
        el.setAttribute('role', 'gridcell');
        const n = document.createElement('span');
        n.className = 'n';
        el.append(n);
        return { el, n, box: null, notes: null, cls: 'c', text: '', mask: 0, hot: 0 };
      });
      for (let r = 0; r < 9; r++) {
        const row = document.createElement('div');
        row.className = 'sd-row';
        row.setAttribute('role', 'row');
        row.append(...this.cells.slice(r * 9, r * 9 + 9).map((c) => c.el));
        this.grid.append(row);
      }
      this.ring = document.createElement('div');
      this.ring.className = 'sd-ring';
      this.canvas.className = 'sd-fx';
      host.append(this.lines, this.grid, this.ring, this.canvas);
    }

    size(px) {
      const dpr = window.devicePixelRatio || 1;
      if (px === this.s && dpr === this.dpr) return;
      this.s = px;
      this.dpr = dpr;
      this.grain = px * Math.min(dpr, 2) > 104 ? 160 : 100;
      this.host.style.setProperty('--s', `${px}px`);
      this.canvas.style.setProperty('--pad', `${this.rim()}px`);
      this.lines.setAttribute('width', px * 9);
      this.lines.setAttribute('height', px * 9);
      this.lines.innerHTML = Art.lines(px, dpr);
      this.moveRing(this.spot, true);
      this.paint();
    }
    rim() { return Math.round(this.s * 0.5); }
    room() {
      const pad = this.rim();
      const side = this.s * 9 + pad * 2;
      return { w: side, h: side, unit: this.s, pad };
    }
    at(i) { return { x: Model.colOf(i) + 0.5, y: Model.rowOf(i) + 0.5 }; }

    load(g, sel = -1) {
      this.stop();
      this.state = g;
      this.sel = sel;
      this.lit.clear();
      this.minted.clear();
      this.sync();
      this.moveRing(sel, true);
    }
    kind(i) {
      const g = this.state;
      if (this.lit.has(i)) return g.given[i] ? 'litgiven' : 'lit';
      if (this.marks.wrong[i]) return 'wrong';
      if (g.given[i]) return 'given';
      return g.hint[i] && this.minted.has(i) ? 'hint' : 'mine';
    }
    shot(d, kind) { return Art.shot(this.host, d, kind, this.grain); }
    snap() {
      const g = this.state;
      return { val: g.val.slice(), note: g.note.slice(), kind: g.val.map((v, i) => (v ? this.kind(i) : '')) };
    }

    sync() {
      const g = this.state;
      const { sel } = this;
      this.marks = Model.marks(g, this.show);
      const near = new Set(sel >= 0 ? peers[sel] : []);
      const val = sel >= 0 ? g.val[sel] : 0;
      this.cells.forEach((cell, i) => {
        const v = g.val[i];
        let cls = 'c';
        if (v) cls += ` is-${this.kind(i)}`;
        if (this.marks.clash[i]) cls += ' is-clash';
        if (near.has(i)) cls += ' is-peer';
        if (i === sel) cls += ' is-sel';
        else if (val && v === val) cls += ' is-same';
        if (cls !== cell.cls) {
          cell.el.className = cls;
          cell.cls = cls;
        }
        const text = v ? String(v) : '';
        if (text !== cell.text) {
          cell.n.textContent = text;
          cell.text = text;
        }
        const mask = v ? 0 : g.note[i];
        const hot = val && mask & (1 << val) ? val : 0;
        if (mask && !cell.notes) this.pencil(cell);
        if (cell.notes && (mask !== cell.mask || hot !== cell.hot)) {
          for (let d = 1; d < 10; d++) cell.notes[d].className = `${mask & (1 << d) ? 'on' : ''}${d === hot ? ' hot' : ''}`;
        }
        cell.mask = mask;
        cell.hot = hot;
      });
      this.ring.classList.toggle('is-bad', sel >= 0 && this.marks.wrong[sel]);
    }
    pencil(cell) {
      const box = document.createElement('span');
      box.className = 'p';
      cell.notes = [null];
      for (let d = 1; d < 10; d++) {
        const el = document.createElement('i');
        el.textContent = d;
        box.append(el);
        cell.notes.push(el);
      }
      cell.el.append(box);
      cell.box = box;
    }

    select(i) {
      if (i === this.sel) return;
      this.sel = i;
      this.sync();
      this.moveRing(i);
    }
    moveRing(i, plain) {
      const from = this.spot;
      this.spot = i;
      const { ring } = this;
      if (i < 0 || !this.s) { ring.style.opacity = 0; return; }
      const to = `translate(${Model.colOf(i) * this.s}px, ${Model.rowOf(i) * this.s}px)`;
      const was = ring.style.transform;
      ring.style.transform = to;
      ring.style.opacity = 1;
      if (plain || calm.matches || from === i || document.hidden) return;
      const near = from >= 0 && gap(from, i) < 1.5;
      const a = near
        ? ring.animate([{ transform: was }, { transform: to }], { duration: 110, easing: CURVE.out })
        : ring.animate([{ opacity: 0, transform: `${to} scale(1.14)` }, { opacity: 1, transform: to }], { duration: 150, easing: CURVE.out });
      a.playbackRate = Clock.rate;
    }

    warm() {
      const jobs = [
        () => ['--syn-cyan-soft', '--accent', '--syn-amber'].forEach((name) => Art.flare(name, true)),
        () => ['--syn-cyan', '--accent'].forEach((name) => Art.flare(name)),
        () => ['--accent', '--syn-amber'].forEach(Art.glow)
      ];
      for (const kind of ['mine', 'flash', 'lit', 'litgiven', 'hint', 'wrong']) for (let d = 1; d < 10; d++) jobs.push(() => this.shot(d, kind));
      const soon = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 6 }), 40));
      const go = (left) => {
        do { jobs.shift()(); } while (jobs.length && left.timeRemaining() > 4);
        if (jobs.length) soon(go);
      };
      soon(go);
    }

    act(change, { from = this.sel, hint = -1, quiet = false } = {}) {
      const before = this.snap();
      change(this.state);
      if (hint >= 0) this.minted.add(hint);
      this.sync();
      const track = new Track(this);
      const g = this.state;
      this.cells.forEach((cell, i) => {
        const a = before.val[i];
        const b = g.val[i];
        if (a !== b) {
          if (a) this.crumble(track, i, a, before.kind[i], b ? 0.7 : 1);
          if (b && i === hint) this.gather(track, i);
          else if (b) this.land(track, i, quiet);
        }
        const x = a ? 0 : before.note[i];
        const y = b ? 0 : g.note[i];
        if (x === y || !cell.notes) return;
        for (let d = 1; d < 10; d++) {
          const bit = 1 << d;
          if ((x & bit) !== (y & bit)) this.jot(track, cell.notes[d], !!(y & bit), i === from || from < 0 ? 0 : 90 + gap(from, i) * 34);
        }
      });
      return track.play();
    }

    jot(track, el, on, wait) {
      if (on) track.move(el, [{ opacity: 0, transform: 'scale(1.7)' }, { opacity: 1, transform: 'none' }], wait, 170);
      else track.move(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.6)' }], wait, 190, CURVE.inOut);
    }
    land(track, i, quiet) {
      track.move(this.cells[i].n, [{ opacity: 0, transform: 'scale(1.34)' }, { opacity: 1, offset: 0.55 }, { opacity: 1, transform: 'none' }], 0, 200);
      if (!quiet && !this.marks.wrong[i]) this.shine(track, [{ i, wait: 60 }], '--syn-cyan', { rise: 70, fall: 300, strength: 0.8, from: 1.02, to: 1 });
    }
    crumble(track, i, d, kind, strength) {
      if (calm.matches) return;
      const s = this.shot(d, kind);
      const p = this.at(i);
      track.draw(460, (pen, t) => {
        Art.stamp(pen, s, p.x, p.y, 1 - span(t, 0, 70));
        Art.dust(pen, s, p, (f) => {
          const u = t - f.wait * 60;
          const q = ease.out(span(u, 0, 400));
          return { x: f.x + Math.cos(f.a) * f.go * q, y: f.y + Math.sin(f.a) * f.go * q, w: lerp(1, f.keep * 0.8, q), a: strength * span(t, 0, 50) * (1 - ease.inOut(span(u, 110, 390))) };
        });
      });
    }
    gather(track, i) {
      const { n } = this.cells[i];
      const p = this.at(i);
      track.after(() => {
        if (!this.minted.delete(i)) return;
        this.sync();
      });
      track.at(HINT.land + HINT.mint, () => this.blend(i));
      if (calm.matches) {
        track.move(n, [{ opacity: 0 }, { opacity: 1 }], 0, 140);
        return;
      }
      const s = this.shot(this.state.val[i], this.kind(i));
      track.move(n, [{ opacity: 0 }, { opacity: 1 }], 520, 130, CURVE.inOut);
      this.bloom(track, [{ i, wait: 60 }], '--accent', { rise: 420, fall: 420, strength: 0.34, from: 1.1, to: 2 });
      track.draw(760, (pen, t) => {
        if (t > 700) return;
        Art.dust(pen, s, p, (f) => {
          const q = ease.inOut(span(t, f.wait * 170, 400 + f.wait * 130));
          const r = 0.3 + f.go * 1.05;
          return { x: lerp(Math.cos(f.a) * r, f.x, q), y: lerp(Math.sin(f.a) * r, f.y, q), w: lerp(0.8, 1, q), a: ease.out(span(t, f.wait * 170, 160 + f.wait * 170)) * (1 - span(t, 560, 690)) };
        });
      });
      this.shine(track, [{ i, wait: 480 }], '--accent', { rise: 100, fall: 420, strength: 0.75 });
    }
    blend(i) {
      if (!this.minted.delete(i)) return;
      const was = this.state.val[i] && !this.lit.has(i) ? Art.token('--ink-hint', this.host) : '';
      this.sync();
      if (!was || calm.matches || document.hidden) return;
      const a = this.cells[i].n.animate([{ color: was }, { color: Art.token('--ink-mine', this.host) }], { duration: HINT.blend, easing: CURVE.inOut });
      a.playbackRate = Clock.rate;
    }

    shine(track, spots, name, { rise = 80, fall = 320, strength = 0.8, from = 1, to = 0.94, soft = false } = {}) {
      if (calm.matches) return;
      const list = spots.map((s) => ({ ...this.at(s.i), wait: s.wait, a: s.a ?? 1 }));
      const img = Art.flare(name, soft);
      track.draw(Math.max(...list.map((s) => s.wait)) + rise + fall, (pen, now) => {
        for (const s of list) {
          const t = now - s.wait;
          if (t <= 0 || t >= rise + fall) continue;
          const k = 1.58 * lerp(from, to, ease.out(span(t, 0, rise + fall)));
          pen.globalAlpha = strength * s.a * (t < rise ? ease.inOut(t / rise) : 1 - ease.inOut((t - rise) / fall));
          pen.drawImage(img, s.x - k / 2, s.y - k / 2, k, k);
        }
      });
    }
    bloom(track, spots, name, { rise = 160, fall = 460, strength = 0.5, from = 1.1, to = 2.1 } = {}) {
      if (calm.matches) return;
      const list = spots.map((s) => ({ ...this.at(s.i), wait: s.wait }));
      const img = Art.glow(name);
      track.draw(Math.max(...list.map((s) => s.wait)) + rise + fall, (pen, now) => {
        for (const s of list) {
          const t = now - s.wait;
          if (t <= 0 || t >= rise + fall) continue;
          const k = lerp(from, to, ease.out(t / (rise + fall)));
          pen.globalAlpha = strength * (t < rise ? ease.inOut(t / rise) : 1 - ease.inOut((t - rise) / fall));
          pen.drawImage(img, s.x - k / 2, s.y - k / 2, k, k);
        }
      });
    }

    warn(i, wait = 40) {
      const track = new Track(this);
      const d = this.state.val[i];
      const twins = peers[i].filter((j) => this.state.val[j] === d && this.marks.clash[j]);
      const spots = [{ i, wait }, ...twins.map((j) => ({ i: j, wait: wait + 110 + gap(i, j) * 26 }))];
      this.shine(track, spots, '--syn-amber', { rise: 190, fall: 620, strength: 1, from: 1, to: 1, soft: true });
      this.bloom(track, spots, '--syn-amber', { rise: 210, fall: 640, strength: 0.34, from: 1.6, to: 2.5 });
      for (const s of spots.slice(1)) track.move(this.cells[s.i].el, [{ opacity: 0 }, { opacity: 1 }], s.wait, 240, CURVE.inOut, '::after');
      return track.play();
    }

    ripple(origin, units, wait = 110) {
      const track = new Track(this);
      if (calm.matches) return track.play();
      const spots = [...new Set(units.flatMap((u) => u.cells))].map((i) => ({ i, wait: wait + gap(origin, i) * STEP.unit, a: lerp(1, 0.72, clamp(gap(origin, i) / 8)) }));
      this.shine(track, spots, '--syn-cyan-soft', { rise: 150, fall: 460, strength: 1, from: 1, to: 1, soft: true });
      const inks = spots.map((s) => ({ ...this.at(s.i), wait: s.wait, s: this.shot(this.state.val[s.i], 'flash') }));
      track.draw(1, (pen, now) => {
        for (const o of inks) {
          const t = now - o.wait;
          Art.stamp(pen, o.s, o.x, o.y, 0.9 * (t < 150 ? ease.inOut(span(t, 0, 150)) : 1 - ease.inOut(span(t, 150, 610))));
        }
      });
      return track.play();
    }

    solve(origin, wait = 0) {
      const track = new Track(this);
      const g = this.state;
      const rise = 150;
      const light = (list) => {
        list.forEach((i) => this.lit.add(i));
        this.sync();
      };
      if (this.sel >= 0) {
        this.sel = -1;
        this.sync();
        this.moveRing(-1);
      }
      track.after(() => light(ALL));
      if (calm.matches) {
        light(ALL);
        return track.play();
      }
      const spots = ALL.map((i) => ({ i, ...this.at(i), wait: wait + gap(origin, i) * STEP.win, s: this.shot(g.val[i], g.given[i] ? 'litgiven' : 'lit') }));
      this.shine(track, spots, '--accent', { rise, fall: 560, strength: 0.95, from: 1, to: 1, soft: true });
      track.draw(1, (pen, now) => {
        for (const o of spots) if (!this.lit.has(o.i)) Art.stamp(pen, o.s, o.x, o.y, ease.inOut(span(now - o.wait, 0, rise)));
      });
      const beats = new Map();
      for (const o of spots) {
        const ms = Math.round((o.wait + rise) / 16) * 16 + 8;
        beats.set(ms, [...(beats.get(ms) || []), o.i]);
      }
      for (const [ms, list] of beats) track.at(ms, () => light(list));
      return track.play();
    }

    deal() {
      const track = new Track(this);
      this.cells.forEach((cell, i) => {
        const el = this.state.val[i] ? cell.n : cell.box;
        if (el) track.move(el, [{ opacity: 0, transform: 'scale(0.86)' }, { opacity: 1, transform: 'none' }], gap(40, i) * STEP.deal, 260);
      });
      return track.play();
    }
  }

  class Marks extends Stage {
    constructor(host, count) {
      super();
      this.host = host;
      host.classList.add('pips');
      this.pips = Array.from({ length: count }, () => {
        const el = document.createElement('i');
        el.className = 'pip';
        el.append(document.createElement('b'), document.createElement('u'));
        host.append(el);
        return el;
      });
      this.canvas.className = 'pips-fx';
      host.append(this.canvas);
      this.used = 0;
    }
    room() {
      const w = this.pips[0].offsetWidth || 12;
      return { w: this.host.offsetWidth + w * 4, h: this.host.offsetHeight + w * 4, unit: w, pad: w * 2 };
    }
    set(n) {
      this.stop();
      this.used = Math.min(n, this.pips.length);
      this.pips.forEach((el, k) => el.classList.toggle('is-used', k < n));
    }
    lose() {
      const k = this.used;
      const el = this.pips[k];
      const track = new Track(this);
      if (!el) return track.play();
      this.used++;
      el.classList.add('is-used');
      track.move(el.firstChild, [{ opacity: 1 }, { opacity: 0 }], 0, 110, CURVE.inOut);
      track.move(el.lastChild, [{ opacity: 0 }, { opacity: 0.55 }], 260, 300, CURVE.inOut);
      if (calm.matches || !el.offsetWidth) return track.play();
      const size = el.offsetWidth;
      const at = { x: el.offsetLeft / size + 0.5, y: el.offsetTop / size + 0.5 };
      const rnd = random(41 + k);
      const n = 5;
      const parts = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const cx = (x + 0.5) / n - 0.5;
        const cy = (y + 0.5) / n - 0.5;
        parts.push({ cx, cy, a: Math.atan2(cy, cx || 0.001) + (rnd() - 0.5) * 0.9, go: lerp(0.35, 1.5, rnd()), wait: rnd() * 60, keep: lerp(0.45, 0.95, rnd()), pale: rnd() < 0.2 });
      }
      const pink = Art.token('--syn-pink');
      const halo = Art.glow('--syn-pink');
      track.draw(620, (pen, t) => {
        const b = span(t, 0, 520);
        const r = lerp(1.4, 3.6, ease.out(b));
        pen.globalAlpha = 0.5 * (b < 0.2 ? ease.inOut(b / 0.2) : 1 - ease.inOut((b - 0.2) / 0.8));
        pen.drawImage(halo, at.x - r / 2, at.y - r / 2, r, r);
        for (const f of parts) {
          const u = t - f.wait;
          const q = ease.out(span(u, 40, 540));
          const w = lerp(1 / n, f.keep / n, q);
          pen.globalAlpha = span(t, 0, 60) * (1 - ease.inOut(span(u, 220, 540)));
          pen.fillStyle = f.pale ? '#ffd3e8' : pink;
          pen.fillRect(at.x + f.cx + Math.cos(f.a) * f.go * q - w / 2, at.y + f.cy + Math.sin(f.a) * f.go * q - w / 2, w * 0.92, w * 0.92);
        }
      });
      return track.play();
    }
  }

  window.SudokuView = { Board, Marks, STEP, HINT };
})();
