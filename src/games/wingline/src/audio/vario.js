import { clamp, num } from './core.js';

export const VARIO = Object.freeze({ on: 0.8, off: 0.45, after: 7, tau: 0.45, f0: 640, fPer: 95, fMax: 1250, gain: 0.03, gainPer: 0.004, gainMax: 0.045, period0: 0.55, periodPer: 0.06, periodMin: 0.17, duty: 0.42 });

export function createVario(kit) {
  const ctx = kit.ctx;
  const st = { lift: 0, active: false, next: 0, beeps: 0 };
  function quiet(S) {
    return !S || S.menu || S.paused || S.replay || S.results || !S.free || (S.mode !== 'wingsuit' && S.mode !== 'canopy') || num(S.time, 0) < VARIO.after;
  }
  function update(S, dt, now) {
    if (quiet(S)) { st.active = false; st.lift = 0; return; }
    const raw = num(S.lift, 0);
    st.lift += (raw - st.lift) * (1 - Math.exp(-Math.max(0, dt) / VARIO.tau));
    const L = st.lift;
    if (!st.active && L > VARIO.on) { st.active = true; st.next = now + 0.02; }
    else if (st.active && L < VARIO.off) st.active = false;
    if (!st.active || now < st.next - 0.05) return;
    const t = Math.max(now, st.next);
    const per = clamp(VARIO.period0 - VARIO.periodPer * L, VARIO.periodMin, VARIO.period0);
    const f = Math.min(VARIO.fMax, VARIO.f0 + VARIO.fPer * L);
    const g = Math.min(VARIO.gainMax, VARIO.gain + VARIO.gainPer * L) * (1 - 0.5 * clamp(num(S.slowmo, 0), 0, 1));
    const hold = per * VARIO.duty;
    kit.tone({ t, type: 'sine', f, f2: f * 1.03, glide: hold, attack: 0.008, hold: Math.max(0, hold - 0.03), decay: 0.012, gain: g, bus: 'fx', prio: 1 });
    st.beeps++;
    st.next = t + per;
  }
  return {
    update,
    get state() { return { lift: +st.lift.toFixed(2), active: st.active, beeps: st.beeps }; }
  };
}
