(() => {
  'use strict';
  const { SIZE, MOUTH, HIGH, random } = window.PivotModel;
  const { PIECES, TONES, WARM, PALE, cellsOf, light, mix, css } = window.PivotArt;
  const { REST, QUICK, calm, ease: { clamp, lerp, soft, out } } = window.PivotView;

  const DUR = { lock: 260, warn: 560, turn: 720, level: 900 };
  const PULL = 1.84e-4;
  const SHUT = { a: [0.5, 1, 0.95, 0.4], w: [0, 1, 0, 0] };
  const FONT = '"JetBrains Mono", Menlo, monospace';

  const span = (t, a, b) => clamp((t - a) / (b - a));
  const heavy = (p) => p * p * p * (p * (p * 6 - 15) + 10);
  const bell = (p) => (p <= 0 || p >= 1 ? 0 : p < 0.28 ? soft(p / 0.28) : 1 - soft((p - 0.28) / 0.72));

  function drop(well, piece, rows) {
    if (calm.matches || rows < 1) return Promise.resolve();
    const len = 46 + Math.min(rows, 14) * 5;
    const cells = PIECES[piece.kind][piece.r];
    const from = well.shown();
    const goal = piece.y;
    well.setPiece(null);
    const at = (t) => { const p = span(t, 0, len); return lerp(from.y, goal, p * p); };
    return well.run(len, {
      over: (g, t) => {
        for (const [back, alpha] of [[30, 0.14], [15, 0.3], [0, 1]]) {
          if (t < back) continue;
          const y = at(t - back);
          g.globalAlpha = alpha;
          for (const c of cells) well.tiles.put(g, 'live', c, well.pad + (piece.x + c.x) * well.px, well.pad + (y + c.y) * well.px);
        }
      }
    }).done;
  }

  function lock(well, cells, kind, force = 0, rows = []) {
    const form = cells.filter((c) => !rows.includes(c.y)).map((c) => {
      const own = well.cells.find((q) => q.x === c.x && q.y === c.y);
      return own || { ...c, kind, corners: 0 };
    });
    const taken = new Set(well.cells.map((c) => c.y * 100 + c.x));
    const mine = new Set(cells.map((c) => c.y * 100 + c.x));
    const under = cells.filter((c) => !rows.includes(c.y) && !mine.has((c.y + 1) * 100 + c.x) && (c.y + 1 >= HIGH || taken.has((c.y + 1) * 100 + c.x)));
    const tone = TONES[kind];
    const dust = [];
    if (force && under.length && !calm.matches) {
      const rnd = random(cells[0].x * 31 + cells[0].y * 7 + kind);
      const xs = under.map((c) => c.x);
      const left = under.find((c) => c.x === Math.min(...xs));
      const right = under.find((c) => c.x === Math.max(...xs));
      for (let i = 0; i < 10; i++) {
        const side = i % 2 ? 1 : -1;
        const c = side < 0 ? left : right;
        dust.push({ x: c.x + (side < 0 ? 0.04 : 0.96), y: c.y + 0.95, dx: side * lerp(0.25, 1.05, rnd()) * force, dy: -lerp(0.04, 0.34, rnd()), life: lerp(170, 300, rnd()), s: lerp(0.06, 0.11, rnd()) });
      }
    }
    return well.run(DUR.lock + 60, {
      over: (g, t) => {
        const { px, pad, ratio } = well;
        const p = soft(span(t, 0, DUR.lock));
        g.globalAlpha = 1 - p;
        for (const c of form) well.tiles.put(g, 'live', c, pad + c.x * px, pad + c.y * px);
        const hot = 1 - out(span(t, 0, 200));
        if (hot > 0.01) {
          g.globalAlpha = hot * (force ? 0.72 : 0.42);
          for (const c of form) well.tiles.put(g, 'lit', c, pad + c.x * px, pad + c.y * px);
        }
        const touch = 1 - soft(span(t, 40, 280));
        if (touch > 0) {
          g.globalAlpha = touch * 0.95;
          g.fillStyle = css(mix(tone, PALE, 0.6));
          const h = 2 * ratio;
          for (const c of under) g.fillRect(pad + (c.x + 0.07) * px, pad + (c.y + 1) * px - h / 2, px * 0.86, h);
        }
        g.fillStyle = css(tone);
        for (const d of dust) {
          const q = span(t, 0, d.life);
          if (q >= 1) continue;
          const s = d.s * px * lerp(1, 0.6, q);
          g.globalAlpha = 0.9 * (1 - soft(q));
          g.fillRect(pad + (d.x + d.dx * out(q)) * px - s / 2, pad + (d.y + d.dy * out(q) + 0.12 * q * q) * px - s / 2, s, s);
        }
      }
    });
  }

  async function clear(well, report, grid, ox, text) {
    const { rows, before, falls } = report;
    const n = rows.length;
    const big = n >= 4;
    const full = cellsOf(before).filter((c) => rows.includes(c.y));
    const shift = new Map(falls.map((f) => [f.from + f.by, f.by]));
    const after = cellsOf(grid);
    const bottom = Math.max(...rows);

    if (calm.matches) {
      well.setStack(grid);
      points(well, text, ox, rows);
      await well.run(QUICK, { over: (g, t) => {
        const { px, pad, tiles } = well;
        g.globalAlpha = 1 - soft(t / QUICK);
        for (const c of full) tiles.put(g, 'lit', c, pad + c.x * px, pad + c.y * px);
      } }).done;
      return;
    }

    let last = 0;
    full.forEach((c) => {
      c.wait = (bottom - c.y) * (big ? 42 : 24) + Math.abs(c.x + 0.5 - ox) * (big ? 15 : 13);
      last = Math.max(last, c.wait);
    });
    const charge = big ? 90 : 66;
    const go = last * 0.8 + charge + (big ? 40 : 0);
    const most = Math.max(0, ...falls.map((f) => f.by));
    const fall = (by) => 60 + Math.sqrt(by) * 82;
    const len = go + (after.length ? fall(most) : 90);
    shatter(well, full, ox, charge, big, rows);
    if (big) {
      const kind = before[bottom][clamp(Math.floor(ox), 0, SIZE - 1)].kind;
      well.boost = { t: -charge, len: 760, tone: TONES[kind] };
    }
    points(well, text, ox, rows);
    const track = well.run(len, {});
    well.painter = (g) => {
      const { px, pad, tiles } = well;
      const t = track.t;
      for (const c of after) {
        const by = shift.get(c.y) || 0;
        const p = by ? span(t, go, go + fall(by)) : 1;
        tiles.put(g, 'rest', c, pad + c.x * px, pad + (c.y - by * (1 - p * p)) * px);
      }
      for (const c of full) {
        const u = t - c.wait;
        if (u >= charge) continue;
        const x = pad + c.x * px;
        const y = pad + c.y * px;
        g.globalAlpha = 1;
        tiles.put(g, 'rest', c, x, y);
        if (u > 0) {
          g.globalAlpha = soft(u / charge);
          tiles.put(g, 'lit', c, x, y);
          g.globalAlpha = 1;
        }
      }
    };
    const { gen } = well;
    await track.done;
    if (gen !== well.gen) return;
    well.painter = null;
    well.setStack(grid);
  }

  function shatter(well, cells, ox, charge, big, rows) {
    const rnd = random(cells.length * 13 + Math.round(ox * 2));
    const bits = [];
    const cy = (Math.min(...rows) + Math.max(...rows) + 1) / 2;
    let len = 0;
    for (const c of cells) {
      const start = c.wait + charge;
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 4; i++) {
          const rim = i === 0 || j === 0 || i === 3 || j === 3;
          if (rnd() > (rim ? 0.74 : 0.34)) continue;
          const x = c.x + 0.14 + i * 0.24;
          const y = c.y + 0.14 + j * 0.24;
          const bulk = rnd();
          const b = { x, y, kind: c.kind, pale: rnd() < 0.18, s: lerp(0.09, 0.23, bulk * bulk) };
          if (big) {
            const near = 1 - Math.min(1, Math.abs(x - ox) / 9);
            b.dx = (x - ox) * lerp(0.06, 0.34, rnd()) + (rnd() - 0.5) * 1.8;
            b.dy = -lerp(0.6, 2 + near * 4.6, rnd() * rnd()) - 0.3;
            b.life = lerp(480, 1040, rnd());
            b.heft = lerp(1.2, 3.4, rnd());
          } else {
            b.dx = (x - ox) * 0.07 + (rnd() - 0.5) * 1.5;
            b.dy = -lerp(0.1, 1.5, rnd() * rnd());
            b.life = lerp(240, 500, rnd());
            b.heft = lerp(0.3, 1, rnd());
          }
          b.wait = start + rnd() * 36;
          len = Math.max(len, b.wait + b.life);
          bits.push(b);
        }
      }
    }
    const inks = TONES.map((tone) => [css(tone), css(mix(tone, PALE, 0.65))]);
    const origin = cells[0] ? TONES[cells.find((c) => c.wait === Math.min(...cells.map((q) => q.wait))).kind] : PALE;
    well.run(len, {
      over: (g, t) => {
        const { px, pad } = well;
        for (const c of cells) {
          const p = (t - c.wait - charge * 0.5) / 300;
          const a = bell(p);
          if (!a) continue;
          const k = lerp(1.3, 2.4, out(clamp(p))) * px;
          g.globalAlpha = a * (big ? 0.34 : 0.4);
          g.drawImage(light(TONES[c.kind]), pad + (c.x + 0.5) * px - k / 2, pad + (c.y + 0.5) * px - k / 2, k, k);
        }
        if (big) {
          const p = (t - charge * 0.6) / 700;
          const a = bell(p);
          if (a) {
            const k = lerp(5, 13, out(clamp(p))) * px;
            g.globalAlpha = a * 0.5;
            g.drawImage(light(origin), pad + ox * px - k / 2, pad + cy * px - k / 2, k, k);
          }
        }
        for (const b of bits) {
          const u = t - b.wait;
          if (u < 0 || u >= b.life) continue;
          const q = u / b.life;
          const e = out(q);
          const w = b.s * lerp(1, 0.55, q) * px;
          const y = Math.min(HIGH - b.s / 2, b.y + b.dy * e + b.heft * q * q);
          g.globalAlpha = 1 - soft(span(q, big ? 0.34 : 0.16, 1));
          g.fillStyle = inks[b.kind][b.pale ? 1 : 0];
          g.fillRect(pad + (b.x + b.dx * e) * px - w / 2, pad + y * px - w / 2, w, w);
        }
      }
    });
  }

  function points(well, text, ox, rows) {
    if (!text) return;
    const big = rows.length >= 4;
    const tall = big ? 1.15 : 0.78;
    const half = Math.min(SIZE / 2, text.length * tall * 0.31 + 0.3);
    const len = big ? 1250 : 700;
    well.run(len, {
      above: (g, t) => {
        const { px, pad } = well;
        const a = soft(span(t, 90, 230)) * (1 - soft(span(t, len - 380, len)));
        if (a <= 0) return;
        const lift = calm.matches ? 0 : out(span(t, 60, len)) * 0.7;
        const x = pad + clamp(ox, half, SIZE - half) * px;
        const y = pad + (Math.min(...rows) + rows.length / 2 - lift) * px;
        g.font = `600 ${Math.round(px * tall)}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.globalAlpha = a;
        g.lineWidth = px * 0.2;
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(7, 9, 11, 0.85)';
        g.strokeText(text, x, y);
        g.fillStyle = css(PALE);
        g.fillText(text, x, y);
      }
    });
  }

  async function warn(well) {
    well.warned = 1;
    well.toEdges(SHUT, 380);
    const len = calm.matches ? 420 : DUR.warn;
    well.run(len + 200, {
      over: (g, t) => {
        const a = soft(span(t, 40, 200)) * (1 - soft(span(t, len, len + 200)));
        if (a <= 0) return;
        const { px, pad, ratio } = well;
        const shade = g.createRadialGradient(0, 0, 0, 0, 0, px * 3.4);
        [[0, 0.82], [0.55, 0.62], [1, 0]].forEach(([at, dark]) => shade.addColorStop(at, `rgba(7, 9, 11, ${dark})`));
        const r = px * 1.9;
        const p = calm.matches ? 1 : heavy(span(t, 60, len - 40));
        const from = -Math.PI * 0.86;
        const to = from + Math.PI * 1.45 * lerp(0.35, 1, p);
        g.save();
        g.translate(pad + px * SIZE / 2, pad + px * (MOUTH + SIZE * 0.3));
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.globalAlpha = a;
        g.fillStyle = shade;
        g.fillRect(-px * 3.4, -px * 3.4, px * 6.8, px * 6.8);
        const tip = [Math.cos(to) * r, Math.sin(to) * r];
        const head = (turn) => { const q = to + Math.PI / 2 + turn; return [tip[0] - Math.cos(q) * px * 0.72, tip[1] - Math.sin(q) * px * 0.72]; };
        for (const [wide, alpha] of [[10, 0.1], [6, 0.18], [2.4, 1]]) {
          g.globalAlpha = a;
          g.strokeStyle = css(WARM, alpha);
          g.lineWidth = wide * ratio;
          g.beginPath();
          g.arc(0, 0, r, from, to);
          g.moveTo(...head(0.62));
          g.lineTo(...tip);
          g.lineTo(...head(-0.62));
          g.stroke();
        }
        g.restore();
      }
    });
    await well.run(len, {}).done;
  }

  async function turn(well, report, hue) {
    const before = cellsOf(report.before);
    const grid = report.settled;
    const after = cellsOf(grid);
    const moved = new Map(report.moves.map((m) => [(m.y + m.by) * 100 + m.x, m.by]));
    after.forEach((c) => { c.by = moved.get(c.y * 100 + c.x) || 0; });
    const was = well.hue.slice();
    const swap = () => {
      const { a, w } = well.edges;
      well.edges = { a: [a[3], a[0], a[1], a[2]], w: [w[3], w[0], w[1], w[2]] };
      well.warned = 0;
      well.toEdges(REST, 460);
    };

    if (calm.matches) {
      swap();
      well.painter = () => {};
      const track = well.run(QUICK * 1.4, {
        tick: (t) => { well.hue = mix(was, hue, t / (QUICK * 1.4)); },
        over: (g, t) => {
          const { px, pad, tiles } = well;
          const p = soft(t / (QUICK * 1.4));
          g.globalAlpha = 1 - p;
          for (const c of before) tiles.put(g, 'rest', c, pad + c.x * px, pad + c.y * px);
          g.globalAlpha = p;
          for (const c of after) tiles.put(g, 'rest', c, pad + c.x * px, pad + c.y * px);
        }
      });
      const { gen } = well;
      await track.done;
      if (gen !== well.gen) return;
      well.painter = null;
      well.setStack(grid);
      return;
    }

    const quarter = Math.PI / 2;
    const settle = DUR.turn * 0.93;
    const time = (by) => Math.sqrt(2 * by / PULL);
    const most = Math.max(0, ...after.map((c) => c.by));
    const len = Math.max(DUR.turn, settle + time(most) + 90);
    let switched = false;
    const track = well.run(len, {
      tick: (t) => {
        const p = heavy(span(t, 0, DUR.turn));
        const a = p * quarter;
        if (t >= settle && !switched) {
          switched = true;
          swap();
        }
        well.pose.a = switched ? a - quarter : a;
        well.pose.s = 1 / (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
        if (t >= DUR.turn) well.pose = { a: 0, s: 1 };
        well.hue = mix(was, hue, soft(span(t, DUR.turn * 0.3, DUR.turn)));
      },
      end: () => { well.pose = { a: 0, s: 1 }; }
    });
    well.setStack(report.before);
    well.painter = (g) => {
      if (!switched) {
        g.drawImage(well.baked(), 0, 0);
        return;
      }
      const { px, pad, tiles } = well;
      const u = track.t - settle;
      for (const c of after) {
        const gone = Math.min(c.by, 0.5 * PULL * u * u);
        const x = pad + c.x * px;
        const y = pad + (c.y - c.by + gone) * px;
        g.globalAlpha = 1;
        tiles.put(g, 'rest', c, x, y);
        if (c.by && gone >= c.by) {
          const a = 1 - soft(span(u - time(c.by), 0, 170));
          if (a > 0) {
            g.globalAlpha = a * 0.34;
            tiles.put(g, 'lit', c, x, y);
          }
        }
      }
    };
    const { gen } = well;
    await track.done;
    if (gen !== well.gen) return;
    well.painter = null;
    well.setStack(grid);
  }

  function level(well, hue, label) {
    const was = well.hue.slice();
    const len = DUR.level;
    const mid = (SIZE - 1) / 2;
    return well.run(len, {
      tick: (t) => { well.hue = mix(was, hue, soft(span(t, 0, 420))); },
      under: (g, t) => {
        const { px, pad } = well;
        if (!calm.matches) {
          g.fillStyle = css(hue);
          const inset = px * 0.09;
          for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++) {
              const d = Math.hypot(x - mid, y - mid);
              const a = bell((t - d * 44) / 380);
              if (a < 0.01) continue;
              g.globalAlpha = a * 0.2;
              g.fillRect(pad + x * px + inset, pad + (y + MOUTH) * px + inset, px - inset * 2, px - inset * 2);
            }
          }
        }
        const a = soft(span(t, 60, 240)) * (1 - soft(span(t, len - 330, len)));
        if (a > 0 && label) {
          g.globalAlpha = a;
          g.font = `600 ${Math.round(px * 1.2)}px ${FONT}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = css(mix(hue, PALE, 0.55));
          const rise = calm.matches ? 0 : (1 - out(span(t, 60, 420))) * px * 0.5;
          g.fillText(label, pad + SIZE * px / 2, pad + (MOUTH + SIZE * 0.34) * px + rise);
        }
      }
    });
  }

  async function lights(well) {
    const list = well.cells.slice();
    const top = Math.min(HIGH, ...list.map((c) => c.y));
    const step = calm.matches ? 0 : 52;
    const one = calm.matches ? QUICK : 380;
    const len = (HIGH - top) * step + one;
    const track = well.run(len, { tick: (t) => { well.dim = soft(t / len); } });
    well.painter = (g) => {
      const { px, pad, tiles } = well;
      for (const c of list) {
        const u = track.t - (c.y - top) * step;
        const p = soft(span(u, 40, one));
        const x = pad + c.x * px;
        const y = pad + c.y * px;
        if (p < 1) {
          g.globalAlpha = 1 - p;
          tiles.put(g, 'rest', c, x, y);
        }
        if (p > 0) {
          g.globalAlpha = p;
          tiles.put(g, 'dead', c, x, y);
        }
      }
    };
    const { gen } = well;
    await track.done;
    if (gen !== well.gen) return;
    well.painter = null;
    well.cells = list.map((c) => ({ ...c, style: 'dead' }));
    well.fresh = false;
  }

  window.PivotFx = { DUR, drop, lock, clear, warn, turn, level, lights };
})();
