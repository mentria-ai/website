const KIND_GLYPH = { fall: 'drop', falls: 'drop', mist: 'drop', water: 'drop', cable: 'bar', wire: 'bar', over: 'house', village: 'house', bridge: 'bar', wall: 'peak', ridge: 'peak', low: 'dot' };

export function createValleyMap(opts) {
  const heightAt = opts && opts.heightAt;
  const wrap = document.createElement('div');
  wrap.className = 'wf-map';
  const base = document.createElement('canvas');
  const over = document.createElement('canvas');
  base.className = 'wf-map-base';
  over.className = 'wf-map-over';
  wrap.appendChild(base);
  wrap.appendChild(over);
  let box = null;
  let baseKey = '';
  let W = 0, H = 0, dpr = 1;

  const GW = 384, GH = 192;
  let grid = null;
  let gfb = null;
  let job = null;
  function setBounds(points, pad) {
    let z0 = Infinity, z1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const p of points) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    }
    if (!Number.isFinite(z0)) { z0 = -4000; z1 = 3000; x0 = -800; x1 = 2400; }
    const m = pad || 700;
    const nb = { z0: z0 - m, z1: z1 + m, x0: x0 - m, x1: x1 + m };
    if (box && nb.z0 === box.z0 && nb.z1 === box.z1 && nb.x0 === box.x0 && nb.x1 === box.x1) return;
    box = nb;
    baseKey = '';
    grid = null;
    gfb = fitBox(2, 1);
    startJob();
  }

  function fitBox(w, h) {
    const b = Object.assign({}, box);
    const want = w / h;
    const zr = b.z1 - b.z0, xr = b.x1 - b.x0;
    if (zr / xr > want) { const nx = zr / want, c = (b.x0 + b.x1) / 2; b.x0 = c - nx / 2; b.x1 = c + nx / 2; }
    else { const nz = xr * want, c = (b.z0 + b.z1) / 2; b.z0 = c - nz / 2; b.z1 = c + nz / 2; }
    return b;
  }

  let fb = null;
  function toPx(x, z) {
    return [(z - fb.z0) / (fb.z1 - fb.z0) * W, (fb.x1 - x) / (fb.x1 - fb.x0) * H];
  }

  function startJob() {
    if (job) job.dead = true;
    const j = { dead: false, row: 0, hs: new Float32Array(GW * GH), lo: Infinity, hi: -Infinity, fb: gfb };
    job = j;
    const idle = typeof requestIdleCallback === 'function' ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 16);
    const step = () => {
      if (j.dead) return;
      runRows(j, 5);
      if (j.row < GH) idle(step);
      else finishJob(j);
    };
    idle(step);
  }
  function runRows(j, budgetMs) {
    const t0 = performance.now();
    const f = j.fb;
    while (j.row < GH && (budgetMs == null || performance.now() - t0 < budgetMs)) {
      const jj = j.row++;
      const x = f.x1 - (jj + 0.5) / GH * (f.x1 - f.x0);
      for (let i = 0; i < GW; i++) {
        const z = f.z0 + (i + 0.5) / GW * (f.z1 - f.z0);
        let h = 0;
        try { h = heightAt ? heightAt(x, z) : 0; } catch (_) { h = 0; }
        if (!Number.isFinite(h)) h = 0;
        j.hs[jj * GW + i] = h;
        if (h < j.lo) j.lo = h;
        if (h > j.hi) j.hi = h;
      }
    }
  }
  function finishJob(j) {
    if (j.dead || grid) return;
    if (j.row < GH) runRows(j, null);
    const hs = j.hs, lo = j.lo, hi = j.hi, f = j.fb;
    const gw = GW, gh = GH;
    const cellM = (f.z1 - f.z0) / gw;
    const img = new ImageData(gw, gh);
    const d = img.data;
    const lx = -0.55, ly = 0.62, lz = 0.56;
    for (let jj = 0; jj < gh; jj++) {
      for (let i = 0; i < gw; i++) {
        const k = jj * gw + i;
        const h = hs[k];
        const hl = hs[jj * gw + Math.max(0, i - 1)], hr = hs[jj * gw + Math.min(gw - 1, i + 1)];
        const hu = hs[Math.max(0, jj - 1) * gw + i], hd = hs[Math.min(gh - 1, jj + 1) * gw + i];
        const nx = (hl - hr) / (2 * cellM), ny = (hd - hu) / (2 * cellM);
        const nl = Math.hypot(nx, ny, 1);
        const shade = Math.max(0, (nx * lx + ny * ly + lz) / nl);
        const t = hi > lo ? (h - lo) / (hi - lo) : 0;
        const steep = Math.min(1, Math.hypot(nx, ny) / 1.6);
        let r = 44 + 40 * t, g = 58 + 38 * t, b = 70 + 42 * t;
        if (t < 0.1) { const v = t / 0.1; r = 38 + 10 * v; g = 70 + 4 * v; b = 56 + 12 * v; }
        if (t > 0.7) { const s = (t - 0.7) / 0.3; r += 90 * s; g += 88 * s; b += 80 * s; }
        r -= 10 * steep; g -= 12 * steep; b -= 8 * steep;
        const k2 = 0.5 + 0.95 * shade;
        let cr = r * k2, cg = g * k2, cb = b * k2;
        const c100 = Math.floor(h / 100);
        const edge = Math.floor(hr / 100) !== c100 || Math.floor(hd / 100) !== c100;
        const c500 = Math.floor(h / 500);
        const edge5 = Math.floor(hr / 500) !== c500 || Math.floor(hd / 500) !== c500;
        if (edge5) { cr += 34; cg += 34; cb += 32; } else if (edge) { cr += 14; cg += 15; cb += 15; }
        d[k * 4] = Math.min(255, cr); d[k * 4 + 1] = Math.min(255, cg); d[k * 4 + 2] = Math.min(255, cb); d[k * 4 + 3] = 255;
      }
    }
    const tmp = document.createElement('canvas');
    tmp.width = gw; tmp.height = gh;
    tmp.getContext('2d').putImageData(img, 0, 0);
    grid = tmp;
    if (job === j) job = null;
    baseKey = '';
    if (wrap.isConnected && wrap.getBoundingClientRect().width > 20 && lastState) render(lastState);
  }

  function drawBase() {
    if (!grid && job) finishJob(job);
    base.width = Math.round(W * dpr); base.height = Math.round(H * dpr);
    const c = base.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    if (grid) c.drawImage(grid, 0, 0, base.width, base.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.strokeStyle = 'rgba(242,239,232,0.5)';
    c.fillStyle = 'rgba(242,239,232,0.62)';
    c.lineWidth = 1.2;
    const ax = 16, ay = H - 14;
    c.beginPath(); c.moveTo(ax + 20, ay); c.lineTo(ax, ay); c.stroke();
    c.beginPath(); c.moveTo(ax - 1, ay); c.lineTo(ax + 6, ay - 4); c.lineTo(ax + 6, ay + 4); c.closePath(); c.fill();
    c.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    c.textBaseline = 'middle';
    c.fillText('N', ax + 25, ay + 0.5);
    const km = 1000 / (fb.z1 - fb.z0) * W;
    c.beginPath(); c.moveTo(W - 16 - km, ay); c.lineTo(W - 16, ay); c.moveTo(W - 16 - km, ay - 3); c.lineTo(W - 16 - km, ay + 3); c.moveTo(W - 16, ay - 3); c.lineTo(W - 16, ay + 3); c.stroke();
    c.textAlign = 'right';
    c.fillText('1 km', W - 22 - km, ay + 0.5);
  }

  function ensure() {
    const r = wrap.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    if (!(w > 20 && h > 20) || !box) return false;
    const dp = Math.min(2, window.devicePixelRatio || 1);
    const key = w + 'x' + h + '@' + dp + ':' + box.z0 + ',' + box.x0;
    if (key !== baseKey) {
      W = w; H = h; dpr = dp;
      fb = gfb || fitBox(2, 1);
      baseKey = key;
      drawBase();
    }
    if (over.width !== Math.round(W * dpr) || over.height !== Math.round(H * dpr)) { over.width = Math.round(W * dpr); over.height = Math.round(H * dpr); }
    return true;
  }

  function glyphPath(c, kind, x, y, s) {
    const g = KIND_GLYPH[kind] || 'dot';
    c.beginPath();
    if (g === 'drop') { c.moveTo(x, y - s * 1.2); c.quadraticCurveTo(x + s, y, x, y + s * 0.9); c.quadraticCurveTo(x - s, y, x, y - s * 1.2); }
    else if (g === 'house') { c.moveTo(x - s, y + s * 0.8); c.lineTo(x - s, y - s * 0.1); c.lineTo(x, y - s); c.lineTo(x + s, y - s * 0.1); c.lineTo(x + s, y + s * 0.8); c.closePath(); }
    else if (g === 'bar') { c.rect(x - s * 1.1, y - s * 0.45, s * 2.2, s * 0.9); }
    else if (g === 'peak') { c.moveTo(x - s, y + s * 0.8); c.lineTo(x, y - s); c.lineTo(x + s, y + s * 0.8); c.closePath(); }
    else { c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); }
  }

  let K = 1;
  function label(c, text, x, y, color, align) {
    c.font = '700 ' + Math.round(11 * K) + 'px "Bahnschrift", "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif';
    c.textAlign = align || 'left';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(6,9,13,0.85)';
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }

  let lastState = null;
  function render(state) {
    lastState = state;
    if (!ensure()) return false;
    K = Math.max(1, Math.min(1.7, W / 760));
    const c = over.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const exits = state.exits || [];
    const pois = state.pois || [];
    const focus = state.focus;
    const fe = exits[focus];
    const near = [];
    if (fe) for (const p of pois) near.push([Math.hypot(p.x - fe.x, p.z - fe.z), p]);
    near.sort((a, b) => a[0] - b[0]);
    const boxes = [];
    if (fe) {
      const [ex, ey] = toPx(fe.x, fe.z);
      const right = ex < W * 0.7;
      const w = (7 * String(fe.name || '').length + 20) * K;
      boxes.push(right ? [ex - 12 * K, ey - 22 * K, ex + 15 * K + w, ey + 12 * K] : [ex - 15 * K - w, ey - 22 * K, ex + 12 * K, ey + 12 * K]);
    }
    const free = (b) => !boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const named = near.slice(0, 4).map((e) => e[1]).filter((p) => !fe || p.name !== fe.name);
    for (const p of pois) {
      const [px, py] = toPx(p.x, p.z);
      if (px < -10 || py < -10 || px > W + 10 || py > H + 10) continue;
      glyphPath(c, p.kind, px, py, 3.8 * K);
      if (p.done) { c.fillStyle = '#7cf0c8'; c.fill(); }
      else { c.fillStyle = 'rgba(6,9,13,0.55)'; c.fill(); c.lineWidth = 1.3; c.strokeStyle = p.found ? '#7cf0c8' : 'rgba(242,239,232,0.78)'; c.stroke(); }
    }
    let shown = 0;
    for (const p of named) {
      if (shown >= 3) break;
      const [px, py] = toPx(p.x, p.z);
      const w = (6.2 * String(p.name || '').length + 4) * K, o = 8 * K, hh = 7 * K;
      const cands = [[px + o, py, 'left', [px + o - 2, py - hh, px + o + 2 + w, py + hh]], [px - o, py, 'right', [px - o - 2 - w, py - hh, px - o + 2, py + hh]], [px, py + 13 * K, 'center', [px - w / 2, py + 6 * K, px + w / 2, py + 20 * K]], [px, py - 13 * K, 'center', [px - w / 2, py - 20 * K, px + w / 2, py - 6 * K]]];
      const pick = cands.find((cd) => cd[3][0] > 2 && cd[3][2] < W - 2 && cd[3][1] > 2 && cd[3][3] < H - 22 && free(cd[3]));
      if (!pick) continue;
      boxes.push(pick[3]);
      label(c, p.name, pick[0], pick[1], p.done ? '#7cf0c8' : 'rgba(242,239,232,0.92)', pick[2]);
      shown++;
    }
    exits.forEach((e, i) => {
      if (i === focus) return;
      const [px, py] = toPx(e.x, e.z);
      drawExit(c, e, px, py, false);
    });
    const pk = state.pick;
    if (pk && Number.isFinite(pk.x) && Number.isFinite(pk.z)) {
      const [px, py] = toPx(pk.x, pk.z);
      const on = !!state.pickOn;
      c.strokeStyle = on ? 'rgba(255,122,46,0.95)' : 'rgba(242,239,232,0.7)';
      c.lineWidth = 1.5;
      c.setLineDash(on ? [] : [3, 3]);
      c.beginPath(); c.arc(px, py, 9 * K, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(px - 15 * K, py); c.lineTo(px - 5 * K, py); c.moveTo(px + 5 * K, py); c.lineTo(px + 15 * K, py); c.moveTo(px, py - 15 * K); c.lineTo(px, py - 5 * K); c.moveTo(px, py + 5 * K); c.lineTo(px, py + 15 * K); c.stroke();
      c.setLineDash([]);
      if (Number.isFinite(pk.heading)) {
        const fx = -Math.sin(pk.heading), fz = -Math.cos(pk.heading);
        const [qx, qy] = toPx(pk.x + fx * 900, pk.z + fz * 900);
        const grd = c.createLinearGradient(px, py, qx, qy);
        grd.addColorStop(0, on ? 'rgba(255,122,46,0.9)' : 'rgba(242,239,232,0.6)');
        grd.addColorStop(1, 'rgba(255,122,46,0)');
        c.strokeStyle = grd; c.lineWidth = 2; c.setLineDash([5, 4]);
        c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke(); c.setLineDash([]);
      }
      if (pk.label) { const right = px < W * 0.7; label(c, String(pk.label).toUpperCase(), px + (right ? 16 : -16) * K, py - 14 * K, on ? '#f2efe8' : 'rgba(242,239,232,0.75)', right ? 'left' : 'right'); }
    }
    if (fe) {
      const [px, py] = toPx(fe.x, fe.z);
      const fx = -Math.sin(fe.heading || 0), fz = -Math.cos(fe.heading || 0);
      const [qx, qy] = toPx(fe.x + fx * 900, fe.z + fz * 900);
      const grd = c.createLinearGradient(px, py, qx, qy);
      grd.addColorStop(0, 'rgba(255,122,46,0.9)');
      grd.addColorStop(1, 'rgba(255,122,46,0)');
      c.strokeStyle = grd;
      c.lineWidth = 2;
      c.setLineDash([5, 4]);
      c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke();
      c.setLineDash([]);
      c.beginPath(); c.arc(px, py, 11 * K, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,122,46,0.55)'; c.lineWidth = 1.5; c.stroke();
      drawExit(c, fe, px, py, true);
      const right = px < W * 0.7;
      label(c, String(fe.name || '').toUpperCase(), px + (right ? 15 : -15) * K, py - 13 * K, '#f2efe8', right ? 'left' : 'right');
    }
    return true;
  }

  function drawExit(c, e, px, py, on) {
    const ang = Math.atan2(Math.sin(e.heading || 0), -Math.cos(e.heading || 0));
    c.save();
    c.translate(px, py);
    c.rotate(ang);
    const s = (on ? 7 : 5.5) * K;
    c.beginPath(); c.moveTo(s * 1.3, 0); c.lineTo(-s * 0.8, -s * 0.85); c.lineTo(-s * 0.35, 0); c.lineTo(-s * 0.8, s * 0.85); c.closePath();
    c.fillStyle = on ? '#ff7a2e' : 'rgba(242,239,232,0.92)';
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = 'rgba(6,9,13,0.8)';
    c.stroke();
    c.restore();
  }

  function toWorld(clientX, clientY) {
    if (!fb) return null;
    const r = wrap.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    const u = (clientX - r.left) / r.width, v = (clientY - r.top) / r.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return { x: fb.x1 - v * (fb.x1 - fb.x0), z: fb.z0 + u * (fb.z1 - fb.z0) };
  }
  function metresPerPx() {
    return fb && W ? (fb.z1 - fb.z0) / W : 10;
  }
  return { el: wrap, setBounds, render, toWorld, metresPerPx, invalidate() { baseKey = ''; } };
}
