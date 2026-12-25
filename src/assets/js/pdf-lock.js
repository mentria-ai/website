const PAD = new Uint8Array([40, 191, 78, 94, 78, 117, 138, 65, 100, 0, 78, 86, 255, 250, 1, 8, 46, 46, 0, 182, 208, 104, 62, 128, 47, 12, 169, 254, 100, 83, 105, 122]);
const SHIFT = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const SINE = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0);

function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export function md5(bytes) {
  const size = ((bytes.length + 8) >> 6) + 1;
  const words = new Int32Array(size * 16);
  for (let i = 0; i < bytes.length; i++) words[i >> 2] |= bytes[i] << ((i & 3) * 8);
  words[bytes.length >> 2] |= 128 << ((bytes.length & 3) * 8);
  words[size * 16 - 2] = bytes.length * 8;
  const h = new Int32Array([1732584193, -271733879, -1732584194, 271733878]);
  for (let k = 0; k < words.length; k += 16) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = round === 0 ? i : round === 1 ? (5 * i + 1) & 15 : round === 2 ? (3 * i + 5) & 15 : (7 * i) & 15;
      const sum = (a + f + SINE[i] + words[k + g]) | 0;
      const turn = SHIFT[round * 4 + (i & 3)];
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << turn) | (sum >>> (32 - turn)))) | 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
  }
  return new Uint8Array(h.buffer.slice(0));
}

export function rc4(key, data) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  return data.map(((i, j) => (v) => {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    return v ^ s[(s[i] + s[j]) & 255];
  })(0, 0));
}

const sha = async (bits, data) => new Uint8Array(await crypto.subtle.digest('SHA-' + bits, data));
async function cbc(key, iv, data, use) {
  const k = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, [use]);
  return new Uint8Array(await crypto.subtle[use]({ name: 'AES-CBC', iv }, k, data));
}
const cbcPlain = async (key, iv, data) => (await cbc(key, iv, data, 'encrypt')).subarray(0, data.length);
async function cbcOpen(key, iv, data) {
  const last = data.subarray(-16);
  const tail = await cbcPlain(key, new Uint8Array(16), last.map((v) => v ^ 16));
  return cbc(key, iv, join(data, tail), 'decrypt');
}

async function stretch(salt) {
  let k = await sha(256, salt);
  for (let i = 0, end = 0; i < 64 || end > i - 32; i++) {
    const long = join(...Array(64).fill(k));
    const e = await cbcPlain(k.subarray(0, 16), k.subarray(16, 32), long);
    k = await sha([256, 384, 512][e.subarray(0, 16).reduce((n, v) => n + v, 0) % 3], e);
    end = e[e.length - 1];
  }
  return k.subarray(0, 32);
}

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

async function openKey({ R, O, U, UE, P, bits, id, coverMeta }) {
  if (R >= 5) {
    const mix = R === 5 ? (salt) => sha(256, salt) : stretch;
    if (!same(await mix(U.subarray(32, 40)), U.subarray(0, 32))) return null;
    return cbcOpen(await mix(U.subarray(40, 48)), new Uint8Array(16), UE.subarray(0, 32));
  }
  const n = R === 2 ? 5 : bits / 8;
  const flags = new Uint8Array(new Int32Array([P]).buffer);
  let k = md5(join(PAD, O.subarray(0, 32), flags, id, R >= 4 && !coverMeta ? new Uint8Array(4).fill(255) : new Uint8Array(0)));
  if (R > 2) for (let i = 0; i < 50; i++) k = md5(k.subarray(0, n));
  k = k.slice(0, n);
  if (R === 2) return same(rc4(k, PAD), U.subarray(0, 32)) ? k : null;
  let proof = rc4(k, md5(join(PAD, id)));
  for (let i = 1; i < 20; i++) proof = rc4(k.map((v) => v ^ i), proof);
  return same(proof, U.subarray(0, 16)) ? k : null;
}

export async function stringLock(lock) {
  const key = await openKey(lock);
  if (!key) return null;
  return async (text, num) => {
    const wide = /[^\x20-\x7e]/.test(text);
    const plain = wide ? Uint8Array.from([254, 255, ...Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)).flatMap((c) => [c >> 8, c & 255])]) : Uint8Array.from(text, (c) => c.charCodeAt(0));
    let own = key;
    if (lock.method !== 'AESV3') {
      const mark = [num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0, ...(lock.method === 'AESV2' ? [115, 65, 108, 84] : [])];
      own = md5(join(key, Uint8Array.from(mark))).slice(0, Math.min(key.length + 5, 16));
    }
    if (lock.method === 'V2') return rc4(own, plain);
    const iv = crypto.getRandomValues(new Uint8Array(16));
    return join(iv, await cbc(own, iv, plain, 'encrypt'));
  };
}
