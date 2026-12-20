export async function decodePng16(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error('not a png');
  let off = 8;
  let width = 0, height = 0, depth = 0, color = 0;
  const parts = [];
  while (off < bytes.length) {
    const len = view.getUint32(off);
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    if (type === 'IHDR') {
      width = view.getUint32(off + 8);
      height = view.getUint32(off + 12);
      depth = bytes[off + 16];
      color = bytes[off + 17];
      if (bytes[off + 20] !== 0) throw new Error('interlaced png');
    } else if (type === 'IDAT') {
      parts.push(bytes.subarray(off + 8, off + 8 + len));
    } else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 16 || color !== 0) throw new Error('expected 16-bit grayscale png');
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const stride = width * 2;
  const out = new Uint16Array(width * height);
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    for (let x = 0; x < stride; x++) {
      const a = x >= 2 ? cur[x - 2] : 0;
      const b = prev[x];
      const c = x >= 2 ? prev[x - 2] : 0;
      let v = raw[p++];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
    const row = y * width;
    for (let x = 0; x < width; x++) out[row + x] = (cur[2 * x] << 8) | cur[2 * x + 1];
    const t = prev; prev = cur; cur = t;
  }
  return { width, height, data: out };
}
