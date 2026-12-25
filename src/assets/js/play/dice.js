import { sha256, concat, b64u, bytesOf, canonical } from './hash.js';

const next = (v) => sha256(concat('mentria-play-chain-v1|', v));

export const chainOf = (seed, length) => {
  const list = new Array(length + 1);
  list[length] = next(seed);
  for (let i = length; i > 0; i--) list[i - 1] = next(list[i]);
  return { commit: b64u(list[0]), length, value: (roll) => (Number.isInteger(roll) && roll >= 1 && roll <= length ? b64u(list[roll]) : null) };
};

export const chainSlow = async (seed, length, rest = () => new Promise((r) => setTimeout(r)), slice = 512) => {
  const list = new Array(length + 1);
  list[length] = next(seed);
  for (let i = length, n = 0; i > 0; i--) {
    list[i - 1] = next(list[i]);
    if (++n % slice === 0) await rest();
  }
  return { commit: b64u(list[0]), length, value: (roll) => (Number.isInteger(roll) && roll >= 1 && roll <= length ? b64u(list[roll]) : null) };
};

export class Opened {
  constructor(commit, length) {
    this.length = length;
    this.list = [commit];
  }

  get newest() {
    const n = this.list.length - 1;
    return n ? [n, this.list[n]] : null;
  }

  has(roll) {
    return Number.isInteger(roll) && roll > 0 && roll < this.list.length;
  }

  get(roll) {
    return this.has(roll) ? this.list[roll] : null;
  }

  add(roll, value) {
    if (!Number.isInteger(roll) || roll < 1 || roll > this.length) return false;
    if (this.has(roll)) return this.list[roll] === value;
    const bytes = bytesOf(value, 32);
    if (!bytes) return false;
    const found = [value];
    let v = bytes;
    for (let r = roll - 1; r >= this.list.length; r--) {
      v = next(v);
      found.push(b64u(v));
    }
    if (b64u(next(v)) !== this.list[this.list.length - 1]) return false;
    this.list = this.list.concat(found.reverse());
    return true;
  }
}

export const draw = (table, roll, values, sides) => {
  const out = [];
  let block = null;
  let at = 32;
  for (let n = 0; out.length < sides.length;) {
    if (at === 32) {
      block = sha256(`mentria-play-roll-v1|${canonical([table, roll, values, n++])}`);
      at = 0;
    }
    const b = block[at++];
    if (b < 252) out.push(b % sides[out.length]);
  }
  return out;
};

export const throwDice = (table, roll, values, count) => draw(table, roll, values, new Array(count).fill(6)).map((v) => v + 1);

export const throwOpening = (table, roll, values) => {
  for (let n = 0; ; n++) {
    const [a, b] = draw(table, roll, values.concat(String(n)), [6, 6]);
    if (a !== b) return [a + 1, b + 1];
  }
};
