(() => {
  'use strict';
  const { SIZE, RULE, RAD, TAU, wrap, clamp, random } = window.RingModel;
  const STEP = 1 / 480;
  const PICK = 1888;
  const LEVELS = [{ rings: [
    { r: [46, 54], turn: 16, hue: 'cyan', map: 'oow.ooo.' },
    { r: [35, 43], turn: -20, hue: 'pink', map: 'oso.ooo.' },
    { r: [23, 32], turn: 12, hue: 'cyan', map: 't.t.t.' }
  ] }];

  function lands(b) {
    const dot = b.x * b.dx + b.y * b.dy;
    if (b.stuck || (dot < 0 && Math.hypot(b.x, b.y) < 60)) return null;
    const r = SIZE.face - SIZE.ball;
    const far = -dot + Math.sqrt(Math.max(0, dot * dot - b.x * b.x - b.y * b.y + r * r));
    return { a: Math.atan2(b.y + b.dy * far, b.x + b.dx * far), far };
  }

  function leanFor(tilt) {
    const want = Math.abs(tilt) / RAD / RULE.aim;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const u = (lo + hi) / 2;
      if (0.62 * u + 0.38 * u * u * u < want) lo = u; else hi = u;
    }
    return Math.sign(tilt) * lo;
  }

  class Pilot {
    constructor(seed = PICK) {
      this.rnd = random(seed);
      this.at = Math.PI / 2;
      this.v = 0;
      this.goal = Math.PI / 2;
      this.plans = new Map();
    }

    aim(world, b, spot) {
      const x = Math.cos(spot.a) * (SIZE.face - SIZE.ball);
      const y = Math.sin(spot.a) * (SIZE.face - SIZE.ball);
      const sp = world.speedOf(b);
      const inward = Math.atan2(-y, -x);
      const list = [];
      for (const ring of world.rings) for (const brick of ring.bricks) {
        if (!brick.hp) continue;
        let when = (spot.far + 45) / sp;
        let tilt = 0;
        let far = 0;
        for (let i = 0; i < 3; i++) {
          const a = ring.a + brick.at + world.turnOf(ring) * when;
          const px = Math.cos(a) * ring.mid - x;
          const py = Math.sin(a) * ring.mid - y;
          far = Math.hypot(px, py);
          tilt = wrap(Math.atan2(py, px) - inward);
          when = (spot.far + far) / sp;
        }
        if (Math.abs(tilt) < 42 * RAD && far < 95) list.push({ tilt, far });
      }
      if (!list.length) return 0.3 * (this.rnd() < 0.5 ? -1 : 1);
      list.sort((p, q) => p.far - q.far);
      return leanFor(-list[Math.floor(this.rnd() * Math.min(4, list.length))].tilt);
    }

    steer(world, h) {
      let next = null;
      for (const b of world.balls) {
        const spot = lands(b);
        if (!spot) { this.plans.delete(b.id); continue; }
        const key = `${b.dx.toFixed(3)}${b.dy.toFixed(3)}`;
        let plan = this.plans.get(b.id);
        if (!plan || plan.key !== key) this.plans.set(b.id, (plan = { key, u: this.aim(world, b, spot) }));
        if (!next || spot.far < next.far) next = { far: spot.far, a: spot.a, u: plan.u };
      }
      if (next) this.goal = next.a - clamp(next.u, -0.86, 0.86) * world.arc.half;
      const token = world.tokens.find((t) => t.r > 66);
      if (token && (!next || next.far > 70)) this.goal = token.a;
      const d = wrap(this.goal - this.at);
      this.v += (d * 125 - this.v * 22) * h;
      this.at = wrap(this.at + this.v * h);
      world.arc.want = this.at;
      if (world.phase === 'serve' && world.t > 0.7) world.launch(18 * RAD);
    }
  }

  window.RingRally = { LEVELS, STEP, PICK, Pilot, TAU };
})();
