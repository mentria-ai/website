import { signBody, verifyBody, validSpub } from '/assets/js/comms/sign.js';

const ROOM = 'mentria-own-v1';
const WAIT_MS = 400;
const NONCE = /^[A-Za-z0-9_-]{22}$/;

const newNonce = () => {
  let s = '';
  for (const b of crypto.getRandomValues(new Uint8Array(16))) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
const samePub = (a, b) => validSpub(a) && validSpub(b) && a.x === b.x && a.y === b.y;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const newPeer = () => ({ mine: newNonce(), theirs: null, greeted: false, out: 0, in: 0, spub: null, got: false });

export class OwnSync {
  constructor({ me, binding, trusted, parting, intro, onIntro, onJoin, read, take } = {}) {
    this._o = { me, binding, trusted, parting, intro, onIntro, onJoin, read, take };
    this._act = null;
    this._room = null;
    this._peers = new Map();
    this._lines = new Map();
    this._timer = 0;
  }

  bind(room) {
    const act = room.makeAction('fcs');
    this._peers.clear();
    this._lines.clear();
    this._room = room;
    this._act = act;
    act.onMessage = (d, ctx) => {
      if (this._act !== act || !isObj(d) || !ctx || !ctx.peerId) return;
      this._queue(ctx.peerId, () => (d.t === 'hi' ? this._greeted(ctx.peerId, d) : d.t === 'm' ? this._heard(ctx.peerId, d.b) : null));
    };
  }

  hello(peerId) {
    return this._queue(peerId, async () => {
      const s = this._peer(peerId);
      if (s.greeted) return;
      s.greeted = true;
      await this._send(peerId, { t: 'hi', n: s.mine });
    });
  }

  left(peerId) {
    this._peers.delete(peerId);
    this._lines.delete(peerId);
  }

  push() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      for (const peerId of this._peers.keys()) this._queue(peerId, () => this._give(peerId));
    }, WAIT_MS);
  }

  tell(spub, data) {
    return Promise.all(Array.from(this._peers.entries()).filter(([, s]) => samePub(s.spub, spub)).map(([peerId]) => this._queue(peerId, () => this._say(peerId, 'data', data))));
  }

  _peer(peerId) {
    if (!this._peers.has(peerId)) this._peers.set(peerId, newPeer());
    return this._peers.get(peerId);
  }

  _queue(peerId, fn) {
    const next = (this._lines.get(peerId) || Promise.resolve()).then(fn).catch(() => {});
    this._lines.set(peerId, next);
    return next;
  }

  _binding(peerId) {
    const b = this._o.binding(this._room, peerId);
    return b && b.local && b.remote ? b : null;
  }

  async _send(peerId, data) {
    if (this._act) await this._act.send(data, { target: peerId });
  }

  async _say(peerId, k, d) {
    const s = this._peers.get(peerId);
    const me = await this._o.me();
    const bind = this._binding(peerId);
    if (!s || !s.theirs || !me || !bind) return;
    s.out += 1;
    const body = { v: 1, k, n: s.theirs, q: s.out, l: bind.local, r: bind.remote, d };
    await this._send(peerId, { t: 'm', b: await signBody(me.signKey, me.spub, ROOM, body.n + '|' + body.q, body) });
  }

  async _give(peerId) {
    const s = this._peers.get(peerId);
    if (!s || !s.spub || !this._o.trusted(s.spub)) return;
    const data = this._o.read();
    if (data) await this._say(peerId, 'data', Object.assign({}, data, s.got ? {} : { want: true }));
  }

  async _greeted(peerId, d) {
    if (!NONCE.test(d.n)) return;
    let s = this._peer(peerId);
    if (d.re !== s.mine) {
      if (s.in > 0) {
        s = newPeer();
        this._peers.set(peerId, s);
      }
      s.greeted = true;
      await this._send(peerId, { t: 'hi', n: s.mine, re: d.n });
    }
    if (s.theirs === d.n) return;
    s.theirs = d.n;
    s.out = 0;
    await this._say(peerId, 'intro', await this._o.intro());
  }

  async _open(peerId, b) {
    const s = this._peers.get(peerId);
    const bind = this._binding(peerId);
    if (!s || !bind || !isObj(b) || b.v !== 1 || b.n !== s.mine || !Number.isInteger(b.q) || b.q <= s.in || !isObj(b.d)) return null;
    if (b.l !== bind.remote || b.r !== bind.local) return null;
    const v = await verifyBody(b, ROOM, b.n + '|' + b.q);
    const me = await this._o.me();
    if (!v.ok || !me || samePub(v.spub, me.spub) || (s.spub && !samePub(s.spub, v.spub)) || this._peers.get(peerId) !== s) return null;
    s.in = b.q;
    s.spub = v.spub;
    return s;
  }

  async _heard(peerId, b) {
    const s = await this._open(peerId, b);
    if (!s) return;
    const trusted = !!this._o.trusted(s.spub);
    if (b.k === 'intro') {
      const bye = !trusted && this._o.parting ? await this._o.parting(s.spub) : null;
      if (bye) { await this._say(peerId, 'data', bye); return; }
      const join = trusted ? null : await this._o.onIntro(s.spub, b.d);
      if (join) await this._say(peerId, 'join', { join });
      await this._give(peerId);
    } else if (b.k === 'join') {
      const e = isObj(b.d.join) ? b.d.join.entry : null;
      if (!trusted && isObj(e) && samePub(e.spub, s.spub)) await this._o.onJoin(s.spub, b.d.join);
    } else if (b.k === 'data') {
      await this._o.take(b.d, { trusted, spub: s.spub });
      s.got = trusted;
      if (trusted && b.d.want === true) await this._give(peerId);
    }
  }
}
