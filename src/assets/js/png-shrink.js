(function (global) {
  'use strict';

  const OPAQUE_BINS = 1 << 16;
  const BINS = OPAQUE_BINS * 2;
  const CELLS = 1 << 15;
  const REACH = 2 * Math.sqrt(3) * 4;
  const ROUNDS = 4;
  const SPREAD = 0.85;

  function colorsFor(quality) {
    const q = Number(quality);
    if (!(q < 100)) return 0;
    return Math.max(8, Math.min(256, Math.round(Math.pow(2, 3 + 5 * Math.max(1, q) / 80))));
  }

  function exact(px, limit) {
    const seen = new Map();
    const list = [];
    const out = new Uint8Array(px.length >> 2);
    let lastKey = -1;
    let last = 0;
    for (let i = 0, k = 0; i < px.length; i += 4, k += 1) {
      const key = px[i + 3] === 0 ? 0 : (px[i] | (px[i + 1] << 8) | (px[i + 2] << 16) | (px[i + 3] << 24)) >>> 0;
      if (key !== lastKey) {
        let at = seen.get(key);
        if (at === undefined) {
          if (list.length === limit) return null;
          at = list.length;
          seen.set(key, at);
          list.push([key & 255, (key >>> 8) & 255, (key >>> 16) & 255, key >>> 24]);
        }
        lastKey = key;
        last = at;
      }
      out[k] = last;
    }
    return { colors: list, index: out };
  }

  function histogram(px) {
    const count = new Uint32Array(BINS);
    const sum = new Float64Array(BINS * 4);
    let clear = false;
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3];
      if (a === 0) { clear = true; continue; }
      let r = px[i];
      let g = px[i + 1];
      let b = px[i + 2];
      let bin;
      if (a === 255) bin = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
      else {
        r = r * a / 255;
        g = g * a / 255;
        b = b * a / 255;
        bin = OPAQUE_BINS | ((r >> 4) << 12) | ((g >> 4) << 8) | ((b >> 4) << 4) | (a >> 4);
      }
      count[bin] += 1;
      const s = bin * 4;
      sum[s] += r;
      sum[s + 1] += g;
      sum[s + 2] += b;
      sum[s + 3] += a;
    }
    let n = 0;
    for (let i = 0; i < BINS; i += 1) if (count[i]) n += 1;
    const points = new Float32Array(n * 4);
    const weight = new Float64Array(n);
    let opaque = 0;
    for (let i = 0, k = 0; i < BINS; i += 1) {
      if (!count[i]) continue;
      for (let c = 0; c < 4; c += 1) points[k * 4 + c] = sum[i * 4 + c] / count[i];
      weight[k] = Math.sqrt(count[i]);
      k += 1;
      if (i < OPAQUE_BINS) opaque = k;
    }
    return { points, weight, n, opaque, clear };
  }

  function measure(box, points, weight) {
    const mean = [0, 0, 0, 0];
    const square = [0, 0, 0, 0];
    let w = 0;
    for (let i = 0; i < box.ids.length; i += 1) {
      const id = box.ids[i];
      const q = weight[id];
      w += q;
      for (let c = 0; c < 4; c += 1) {
        const v = points[id * 4 + c];
        mean[c] += q * v;
        square[c] += q * v * v;
      }
    }
    box.axis = 0;
    box.error = 0;
    let widest = -1;
    for (let c = 0; c < 4; c += 1) {
      const e = square[c] - mean[c] * mean[c] / w;
      box.error += e;
      if (e > widest) { widest = e; box.axis = c; }
    }
    if (box.ids.length < 2) box.error = 0;
    box.mean = mean.map((v) => v / w);
    return box;
  }

  function split(box, points, weight) {
    const axis = box.axis;
    const ids = box.ids.sort((x, y) => points[x * 4 + axis] - points[y * 4 + axis]);
    let total = 0;
    let all = 0;
    for (let i = 0; i < ids.length; i += 1) {
      all += weight[ids[i]];
      total += weight[ids[i]] * points[ids[i] * 4 + axis];
    }
    let w = 0;
    let s = 0;
    let best = -1;
    let at = 1;
    for (let i = 0; i < ids.length - 1; i += 1) {
      w += weight[ids[i]];
      s += weight[ids[i]] * points[ids[i] * 4 + axis];
      const gain = s * s / w + (total - s) * (total - s) / (all - w);
      if (gain > best) { best = gain; at = i + 1; }
    }
    return [ids.subarray(0, at), ids.subarray(at)].map((part) => measure({ ids: part }, points, weight));
  }

  function finder(list) {
    const order = list.map((c, i) => ({ c, i, s: c[0] + c[1] + c[2] + c[3] })).sort((x, y) => x.s - y.s);
    const n = order.length;
    const flat = new Float32Array(n * 4);
    const key = new Float32Array(n);
    order.forEach((o, k) => { flat.set(o.c, k * 4); key[k] = o.s; });
    return (r, g, b, a) => {
      const s = r + g + b + a;
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (key[mid] < s) lo = mid + 1; else hi = mid;
      }
      let down = lo - 1;
      let up = lo;
      let best = Infinity;
      let hit = 0;
      const look = (k) => {
        const i = k * 4;
        const dr = flat[i] - r;
        const dg = flat[i + 1] - g;
        const db = flat[i + 2] - b;
        const da = flat[i + 3] - a;
        const d = dr * dr + dg * dg + db * db + da * da;
        if (d < best) { best = d; hit = k; }
      };
      while (down >= 0 || up < n) {
        const left = down >= 0 ? s - key[down] : Infinity;
        const right = up < n ? key[up] - s : Infinity;
        const near = Math.min(left, right);
        if (near * near > best * 4) break;
        if (left <= right) { look(down); down -= 1; } else { look(up); up += 1; }
      }
      return order[hit].i;
    };
  }

  function solidFinder(list) {
    const n = list.length;
    const flat = new Float32Array(n * 3);
    list.forEach((c, k) => { for (let x = 0; x < 3; x += 1) flat[k * 3 + x] = c[x]; });
    const cells = new Array(CELLS);
    const far = new Float64Array(n);
    const fill = (cell) => {
      const r = ((cell >> 10) << 3) + 3.5;
      const g = (((cell >> 5) & 31) << 3) + 3.5;
      const b = ((cell & 31) << 3) + 3.5;
      let nearest = Infinity;
      for (let k = 0; k < n; k += 1) {
        far[k] = Math.hypot(flat[k * 3] - r, flat[k * 3 + 1] - g, flat[k * 3 + 2] - b);
        if (far[k] < nearest) nearest = far[k];
      }
      const keep = [];
      for (let k = 0; k < n; k += 1) if (far[k] <= nearest + REACH) keep.push(k);
      return (cells[cell] = Uint8Array.from(keep));
    };
    return (r, g, b) => {
      const cell = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const keep = cells[cell] || fill(cell);
      let best = Infinity;
      let hit = 0;
      for (let i = 0; i < keep.length; i += 1) {
        const k = keep[i] * 3;
        const dr = flat[k] - r;
        const dg = flat[k + 1] - g;
        const db = flat[k + 2] - b;
        const d = dr * dr + dg * dg + db * db;
        if (d < best) { best = d; hit = keep[i]; }
      }
      return hit;
    };
  }

  function choose(h, limit) {
    const { points, weight, n, opaque, clear } = h;
    const boxes = [];
    const ids = new Uint32Array(n);
    for (let i = 0; i < n; i += 1) ids[i] = i;
    if (opaque) boxes.push(measure({ ids: ids.subarray(0, opaque) }, points, weight));
    if (n > opaque) boxes.push(measure({ ids: ids.subarray(opaque) }, points, weight));
    const room = limit - (clear ? 1 : 0);
    while (boxes.length < room) {
      let at = 0;
      for (let i = 1; i < boxes.length; i += 1) if (boxes[i].error > boxes[at].error) at = i;
      if (!(boxes[at].error > 0)) break;
      boxes.splice(at, 1, ...split(boxes[at], points, weight));
    }
    const solid = boxes.filter((b) => b.ids[0] < opaque).map((b) => b.mean);
    const soft = boxes.filter((b) => b.ids[0] >= opaque).map((b) => b.mean);
    const settle = (list, from, to) => {
      if (!list.length) return;
      for (let round = 0; round < ROUNDS; round += 1) {
        const near = finder(list);
        const acc = new Float64Array(list.length * 5);
        for (let i = from; i < to; i += 1) {
          const p = i * 4;
          const k = near(points[p], points[p + 1], points[p + 2], points[p + 3]) * 5;
          for (let c = 0; c < 4; c += 1) acc[k + c] += weight[i] * points[p + c];
          acc[k + 4] += weight[i];
        }
        list.forEach((c, k) => {
          const w = acc[k * 5 + 4];
          if (w) for (let x = 0; x < 4; x += 1) c[x] = acc[k * 5 + x] / w;
        });
      }
      list.forEach((c) => {
        const a = Math.max(1, Math.round(c[3]));
        for (let x = 0; x < 3; x += 1) c[x] = Math.min(255, Math.round(c[x] * 255 / a)) * a / 255;
        c[3] = a;
      });
    };
    settle(solid, 0, opaque);
    settle(soft, opaque, n);
    return { solid, soft, clear };
  }

  function map(px, width, height, found) {
    const { solid, soft, clear } = found;
    const first = clear ? 1 : 0;
    const all = soft.concat(solid);
    const plain = (c) => [Math.round(c[0] * 255 / c[3]), Math.round(c[1] * 255 / c[3]), Math.round(c[2] * 255 / c[3]), c[3]];
    const colors = (clear ? [[0, 0, 0, 0]] : []).concat(all.map(plain));
    const nearSolid = solid.length ? solidFinder(solid) : null;
    const nearSoft = soft.length ? finder(soft) : null;
    const solidFrom = first + soft.length;
    const out = new Uint8Array(width * height);
    const flat = new Uint8Array(colors.length * 3);
    colors.forEach((c, k) => { for (let x = 0; x < 3; x += 1) flat[k * 3 + x] = c[x]; });
    const clip = (v) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
    let now = new Float32Array((width + 2) * 3);
    let next = new Float32Array((width + 2) * 3);
    for (let y = 0; y < height; y += 1) {
      const back = (y & 1) === 1;
      const step = back ? -1 : 1;
      for (let n = 0; n < width; n += 1) {
        const x = back ? width - 1 - n : n;
        const k = y * width + x;
        const i = k * 4;
        const a = px[i + 3];
        if (a === 0) continue;
        if (a < 255) {
          out[k] = first + nearSoft(px[i] * a / 255, px[i + 1] * a / 255, px[i + 2] * a / 255, a);
          continue;
        }
        const r0 = px[i];
        const g0 = px[i + 1];
        const b0 = px[i + 2];
        const own = solidFrom + nearSolid(r0, g0, b0);
        const o = own * 3;
        if (Math.abs(flat[o] - r0) <= 1 && Math.abs(flat[o + 1] - g0) <= 1 && Math.abs(flat[o + 2] - b0) <= 1) { out[k] = own; continue; }
        const e = (x + 1) * 3;
        const r = clip(r0 + now[e]);
        const g = clip(g0 + now[e + 1]);
        const b = clip(b0 + now[e + 2]);
        const hit = r === r0 && g === g0 && b === b0 ? own : solidFrom + nearSolid(r, g, b);
        out[k] = hit;
        const ahead = e + step * 3;
        const behind = e - step * 3;
        for (let z = 0; z < 3; z += 1) {
          const err = ((z === 0 ? r : z === 1 ? g : b) - flat[hit * 3 + z]) * SPREAD;
          now[ahead + z] += err * 0.4375;
          next[behind + z] += err * 0.1875;
          next[e + z] += err * 0.3125;
          next[ahead + z] += err * 0.0625;
        }
      }
      const spare = now;
      now = next;
      next = spare.fill(0);
    }
    return { colors, index: out };
  }

  function tidy(found) {
    const used = new Uint8Array(found.colors.length);
    for (let i = 0; i < found.index.length; i += 1) used[found.index[i]] = 1;
    const order = found.colors.map((c, i) => ({ c, i })).filter((o) => used[o.i])
      .sort((x, y) => (x.c[3] === 255) - (y.c[3] === 255) || (x.c[0] * 3 + x.c[1] * 6 + x.c[2]) - (y.c[0] * 3 + y.c[1] * 6 + y.c[2]));
    const to = new Uint8Array(found.colors.length);
    order.forEach((o, k) => { to[o.i] = k; });
    for (let i = 0; i < found.index.length; i += 1) found.index[i] = to[found.index[i]];
    return { colors: order.map((o) => o.c), index: found.index };
  }

  const CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  function chunk(kind, data) {
    const out = new Uint8Array(data.length + 12);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = kind.charCodeAt(i);
    out.set(data, 8);
    let c = 0xFFFFFFFF;
    for (let i = 4; i < out.length - 4; i += 1) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
    view.setUint32(out.length - 4, (c ^ 0xFFFFFFFF) >>> 0);
    return out;
  }

  async function write(found, width, height) {
    const n = found.colors.length;
    const bits = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8;
    const row = Math.ceil(width * bits / 8);
    const raw = new Uint8Array((row + 1) * height);
    for (let y = 0; y < height; y += 1) {
      const at = y * (row + 1) + 1;
      if (bits === 8) { raw.set(found.index.subarray(y * width, (y + 1) * width), at); continue; }
      for (let x = 0; x < width; x += 1) raw[at + ((x * bits) >> 3)] |= found.index[y * width + x] << (8 - bits - ((x * bits) & 7));
    }
    const head = new Uint8Array(13);
    const view = new DataView(head.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    head[8] = bits;
    head[9] = 3;
    const see = found.colors.filter((c) => c[3] < 255).length;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', new Uint8Array(found.colors.flatMap((c) => c.slice(0, 3))))];
    if (see) parts.push(chunk('tRNS', new Uint8Array(found.colors.slice(0, see).map((c) => c[3]))));
    const packed = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
    parts.push(chunk('IDAT', new Uint8Array(await new Response(packed).arrayBuffer())), chunk('IEND', new Uint8Array(0)));
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    parts.forEach((p) => { out.set(p, at); at += p.length; });
    return out;
  }

  function encode(image, limit) {
    const { data, width, height } = image;
    const found = exact(data, limit) || map(data, width, height, choose(histogram(data), limit));
    return write(tidy(found), width, height);
  }

  function exactOnly(image) {
    const found = exact(image.data, 256);
    return found ? write(tidy(found), image.width, image.height) : Promise.resolve(null);
  }

  const run = (image, limit) => (limit ? encode(image, limit) : exactOnly(image));

  let worker = null;
  let jobs = new Map();
  let seq = 0;
  function crew() {
    if (worker) return worker;
    worker = new Worker('/assets/js/png-shrink.js');
    worker.onmessage = (e) => {
      const job = jobs.get(e.data.id);
      jobs.delete(e.data.id);
      if (job) (e.data.ok ? job.resolve : job.reject)(e.data.bytes);
    };
    worker.onerror = () => {
      const open = jobs;
      jobs = new Map();
      worker = null;
      open.forEach((job) => job.reject(new Error('worker')));
    };
    return worker;
  }

  function shrink(image, quality) {
    const limit = colorsFor(quality);
    return new Promise((resolve, reject) => {
      const id = seq += 1;
      jobs.set(id, { resolve, reject });
      crew().postMessage({ id, limit, data: image.data, width: image.width, height: image.height }, [image.data.buffer]);
    });
  }

  if (typeof WorkerGlobalScope !== 'undefined' && global instanceof WorkerGlobalScope) {
    global.onmessage = async (e) => {
      const { id, limit } = e.data;
      try {
        const bytes = await run(e.data, limit);
        global.postMessage({ id, ok: true, bytes }, bytes ? [bytes.buffer] : []);
      } catch (_) { global.postMessage({ id, ok: false }); }
    };
  }

  const supported = typeof CompressionStream === 'function' && typeof Worker === 'function';
  global.MentriaPng = { colorsFor, encode, shrink, supported };
})(self);
