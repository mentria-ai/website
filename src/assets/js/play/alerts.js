import { newId, isId } from './hash.js';
import { sealTo, openTo } from './seal.js';

export const ALERTS_ON = false;
export const PUSH = 'https://relay.mentria.ai/push';
const DAY = 86400000;
const LAST = 14 * DAY;
const QUIET = 4000;
const short = (s) => s.slice(0, 12);

export const pushCalls = (base = PUSH, call = (...a) => fetch(...a)) => {
  const post = async (path, body) => {
    try {
      const r = await call(`${base}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await r.json().catch(() => null);
      return { status: r.status, ...(out && typeof out === 'object' ? out : {}) };
    } catch (_) { return { status: 0 }; }
  };
  return {
    permit: (b) => post('play-permit', b),
    ring: (token) => post('play-ring', { token }),
    withdraw: (b) => post('play-withdraw', b),
    time: async () => { const r = await call(`${base}/time`, { cache: 'no-store' }); const b = await r.json(); return Number(b.now); }
  };
};

export class Alerts {
  constructor({ on = ALERTS_ON, calls, env, permission, subscription, knows, homeScreen = () => false, words, store }) {
    Object.assign(this, { on, calls, env, permission, subscription, knows, homeScreen, words, store });
    this.heard = new Map();
    this.rung = new Map();
  }

  tokensFor(table, old) {
    const out = {};
    for (const x of table.core ? table.core.top.seats : []) if (x.s && !table.core.keys.has(x.s)) out[x.s] = (old && old.tokens[x.s]) || newId();
    return out;
  }

  async enable(table) {
    if (!this.on) return 'unsupported';
    if (this.homeScreen()) return 'home-screen';
    if (!(await this.knows())) return 'update';
    const p = await this.permission();
    if (p !== 'granted') return p === 'unsupported' ? 'unsupported' : 'denied';
    return (await this.permit(table)) ? 'on' : 'off';
  }

  async permit(table) {
    const old = table.l.al;
    const tag = (old && old.tag) || newId();
    const tokens = this.tokensFor(table, old);
    const guest = !table.core ? (old && old.guest) || newId() : null;
    const until = this.env.now() + LAST;
    const r = await this.calls.permit({ subscription: await this.subscription(), tag, tokens: Object.values(tokens).map((t) => ({ t })).concat(guest ? [{ t: guest, uses: 3 }] : []), until });
    if (r.status !== 200 || !r.ok) return false;
    table.l = { ...table.l, al: { tag, tokens, until, ...(guest ? { guest } : {}) } };
    table.save();
    await this.store.put(tag, this.words(table));
    this.boxes = null;
    if (table.line) { table.core.changed(); table.core.settleUp(); }
    return true;
  }

  async renew(table) {
    if (!this.on || !table.l.al) return;
    const have = table.l.al;
    const want = this.tokensFor(table, have);
    if (have.until - this.env.now() < 7 * DAY || Object.keys(want).some((s) => !have.tokens[s]) || (have.guest && table.core)) await this.permit(table);
  }

  async disable(table) {
    const al = table.l.al;
    if (!al) return 'off';
    table.l = { ...table.l, al: undefined };
    table.save();
    await this.store.put(al.tag, null);
    await this.calls.withdraw({ tag: al.tag });
    if (table.line) { table.core.changed(); table.core.settleUp(); }
    return 'off';
  }

  guestToken(table) { return this.on && table.l.al && table.l.al.guest ? table.l.al.guest : ''; }

  async extra(table) {
    const al = this.on && table.l.al;
    if (!al) return null;
    const out = {};
    for (const x of table.core.top.seats) if (al.tokens[x.s]) out[short(x.s)] = await sealTo(x.e, `token|${table.id}`, { t: al.tokens[x.s] });
    return Object.keys(out).length ? out : null;
  }

  async take(table, from, x) {
    const me = table.seat.keys;
    const box = x && typeof x === 'object' ? x[short(me.s)] : null;
    if (typeof box !== 'string' || box.length > 2000) return;
    const got = await openTo(me.ek, me.e, `token|${table.id}`, box);
    if (!got || !isId(got.t) || (table.l.to && table.l.to[from] === got.t)) return;
    table.l = { ...table.l, to: { ...(table.l.to || {}), [from]: got.t } };
    table.save();
  }

  hold(table, from, token) {
    if (!isId(token)) return;
    table.l = { ...table.l, to: { ...(table.l.to || {}), [from]: token } };
    table.save();
  }

  got(table, seat, n) { this.heard.set(`${table.id}|${seat}`, Math.max(n, this.heard.get(`${table.id}|${seat}`) || 0)); }

  sent(table, n) {
    if (!this.on || !table.core) return;
    const top = table.core.top;
    const mine = table.core.mine;
    const turn = table.core.turn;
    for (const [seat, x] of top.seats.entries()) {
      if (!x.s || mine.includes(seat) || (turn >= 0 && turn !== seat && top.seats.length > 2)) continue;
      this.env.later(QUIET, () => { this.maybe(table, seat, x.s, n); });
    }
  }

  async maybe(table, seat, s, n) {
    const id = `${table.id}|${seat}`;
    const token = table.l.to && table.l.to[s];
    if (!token || (this.heard.get(id) || 0) >= n || (this.rung.get(id) || 0) >= n || (table.core && table.core.log_.length - 1 > n && !table.core.mine.includes(table.core.tip.by))) return false;
    this.rung.set(id, n);
    const r = await this.calls.ring(token);
    if (r.reason === 'withdrawn') { const to = { ...table.l.to }; delete to[s]; table.l = { ...table.l, to }; table.save(); return false; }
    table.tell('rung', { seat, ok: !!r.ok });
    return !!r.ok;
  }

  async nudge(table) {
    if (!this.on || !table.core) return false;
    let any = false;
    for (const x of table.core.seats) if (x.kind === 'friend' && !x.here && table.l.to && table.l.to[x.key]) any = !!(await this.calls.ring(table.l.to[x.key])).ok || any;
    return any;
  }
}
