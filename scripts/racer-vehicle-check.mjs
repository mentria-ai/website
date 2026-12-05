import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createVehicle, stepVehicle, stepVehicles, vehicleParamsFromStats, placeVehicle, resolveVehicleContacts } from '../src/assets/games/racer/vehicle.js';
import { createTrack } from '../src/assets/games/kit/track.js';
import { TRACKS } from '../src/assets/games/racer/tracks.js';
import { CARS, carDims } from '../src/assets/games/racer/cars.js';
import { createAIDriver } from '../src/assets/games/racer/ai.js';
import { mulberry32, wrapAngle } from '../src/assets/games/kit/math.js';

const DT = 1 / 120;
const GOLDEN = '99ecf30036bc71d7';
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const flat = (width = 20) => ({
  length: 1e6,
  sample(s, o = {}) {
    o.heading = 0; o.grade = 0; o.width = width; o.bank = 0;
    o.rightFlat = { x: 1, z: 0 }; o.x = 0; o.y = 0; o.z = -s;
    return o;
  },
  project(car, s, o) { o.s = -car.z; o.lateral = car.x; return o; },
  surfaceY() { return 0; },
  rampSlope() { return 0; },
  pointAt(s, lat) { return { x: lat || 0, y: 0, z: -s }; },
  wrapS(s) { return s; }
});

const params = () => vehicleParamsFromStats(CARS[0].stats);
const carOn = (track, s = 100, lat = 0) => placeVehicle(createVehicle(params()), track, s, lat, 0);
const pos = (car) => -car.z;

const steady = (label) => (car, ev, y0) => {
  assert.ok(Number.isFinite(car.x) && Number.isFinite(car.z) && Number.isFinite(car.yaw) && Number.isFinite(car.speed), label + ': NaN');
  const d = Math.abs(wrapAngle(car.yaw - y0));
  if (d > 0.3 && !ev.crash) throw new Error(label + ': the car turned ' + d.toFixed(2) + ' rad in one step (speed ' + car.speed.toFixed(2) + ', reverse ' + car.reverse + ')');
};

function drive(car, track, secs, input, onStep) {
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    const y0 = car.yaw;
    const ev = stepVehicle(car, input, DT, track);
    if (onStep) onStep(car, ev, y0);
  }
}

test('reverse: braking to a stop and holding brake backs the car up the track without turning it', () => {
  const track = flat();
  const car = carOn(track);
  const check = steady('brake into reverse');
  drive(car, track, 3, { throttle: 1 }, check);
  let engagedAt = null;
  drive(car, track, 6, { brake: 1 }, (c, ev, y0) => { check(c, ev, y0); if (c.reverse && engagedAt == null) engagedAt = pos(c); });
  assert.ok(car.reverse, 'in reverse');
  assert.ok(engagedAt != null, 'reverse engaged');
  assert.ok(pos(car) < engagedAt - 5, 'moved back: engaged at ' + engagedAt.toFixed(1) + ', now ' + pos(car).toFixed(1));
  assert.ok(Math.abs(wrapAngle(car.yaw)) < 0.05, 'still facing forward: yaw ' + car.yaw.toFixed(2));
});

test('reverse: gas after reversing drives forward without turning', () => {
  const track = flat();
  const car = carOn(track);
  const check = steady('gas after reverse');
  drive(car, track, 2, { brake: 1 }, check);
  assert.ok(car.reverse && car.speed > 1, 'reversing');
  const back = pos(car);
  drive(car, track, 4, { throttle: 1 }, check);
  assert.equal(car.reverse, false);
  assert.ok(pos(car) > back + 5, 'moved forward');
  assert.ok(Math.abs(wrapAngle(car.yaw)) < 0.05, 'still facing forward: yaw ' + car.yaw.toFixed(2));
});

test('reverse: steering while reversing turns the car smoothly both ways', () => {
  const track = flat(60);
  const car = carOn(track);
  const check = steady('steer in reverse');
  drive(car, track, 2, { brake: 1 }, check);
  drive(car, track, 2, { brake: 1, steer: -1 }, check);
  drive(car, track, 2, { brake: 1, steer: 1 }, check);
  assert.ok(car.reverse);
});

test('walls: reversing into a wall at an angle never flips the car', () => {
  const track = flat(10);
  const car = carOn(track);
  const check = steady('reverse into wall');
  let toggles = 0, was = car.reverse;
  const count = (c, ev, y0) => { check(c, ev, y0); if (c.reverse !== was) { toggles++; was = c.reverse; } };
  drive(car, track, 1.5, { brake: 1 }, count);
  drive(car, track, 3, { brake: 1, steer: -1 }, count);
  drive(car, track, 3, { brake: 1, steer: 1 }, count);
  assert.ok(toggles <= 1, 'reverse toggled ' + toggles + ' times');
});

test('walls: a slow head-on hit does not flip the car', () => {
  const track = flat(12);
  const car = carOn(track);
  car.yaw = -Math.PI / 2; car.vHeading = -Math.PI / 2;
  drive(car, track, 4, { throttle: 0.35 }, steady('head-on'));
  assert.ok(Math.abs(wrapAngle(car.yaw + Math.PI / 2)) < 0.6, 'still facing the wall: yaw ' + car.yaw.toFixed(2));
});

test('walls: a car sliding or drifting into a wall keeps every corner of its body inside the road edge', () => {
  const width = 14;
  let worst = 0, worstAt = '';
  for (const deg of [4, 12, 22, 35, 55]) {
    for (const dir of [-1, 1]) {
      for (const style of ['grip', 'drift']) {
        const track = flat(width);
        const p = params();
        const car = placeVehicle(createVehicle(p), track, 100, 0, 0);
        const yaw = dir * deg * Math.PI / 180;
        car.yaw = yaw; car.vHeading = yaw; car.speed = 34;
        const input = style === 'drift' ? { throttle: 1, steer: dir, drift: true } : { throttle: 1, steer: dir * 0.6 };
        drive(car, track, 3, input, (c) => {
          const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
          for (const [fx, fz] of [[p.boxHalfWidth, p.boxFront], [-p.boxHalfWidth, p.boxFront], [p.boxHalfWidth, -p.boxRear], [-p.boxHalfWidth, -p.boxRear]]) {
            const lat = c.x + cy * fx - sy * fz;
            const over = Math.abs(lat) - width / 2;
            if (over > worst) { worst = over; worstAt = deg + 'deg ' + (dir < 0 ? 'right' : 'left') + ' ' + style; }
          }
        });
      }
    }
  }
  assert.ok(worst <= 0.05, 'a body corner went ' + worst.toFixed(2) + ' m into the wall (' + worstAt + ')');
});

test('braking hard while steering or drifting keeps the car steady', () => {
  const track = flat(80);
  const car = carOn(track);
  const check = steady('hard braking');
  drive(car, track, 6, { throttle: 1 }, check);
  drive(car, track, 4, { brake: 1, steer: 0.8 }, check);
  const car2 = carOn(track);
  drive(car2, track, 6, { throttle: 1 }, check);
  drive(car2, track, 1.2, { throttle: 1, steer: -1, drift: true }, check);
  drive(car2, track, 4, { brake: 1, steer: -1, drift: true }, check);
});

test('random drives on every track never flip the car or break the numbers', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const rng = mulberry32(seed);
    const def = TRACKS[seed % TRACKS.length];
    const track = createTrack(def);
    const car = carOn(track, rng() * track.length * 0.9, (rng() - 0.5) * 6);
    const check = steady('seed ' + seed + ' on ' + def.id);
    for (let t = 0; t < 15; t += 0.5) {
      const r = rng();
      const input = r < 0.45 ? { throttle: 1, steer: rng() * 2 - 1 } : r < 0.75 ? { brake: rng(), steer: rng() * 2 - 1 } : r < 0.9 ? { throttle: 1, steer: rng() < 0.5 ? -1 : 1, drift: true } : {};
      drive(car, track, 0.5, input, check);
    }
  }
});

test('forward driving is unchanged: an AI lap on each track matches its fingerprint', () => {
  const h = createHash('sha256');
  for (const def of TRACKS) {
    const track = createTrack(def);
    const car = carOn(track, 20, 0);
    const ai = createAIDriver(track, car, { difficulty: 'hard', seed: 7 });
    const ctx = { time: 0, cars: [car] };
    for (let i = 0; i < 40 * 120; i++) {
      ctx.time = 3 + i * DT;
      stepVehicle(car, ai.update(DT, ctx), DT, track);
      if (i % 60 === 0) h.update([car.x, car.z, car.yaw, car.speed].map((v) => v.toFixed(6)).join(',') + ';');
    }
  }
  const got = h.digest('hex').slice(0, 16);
  assert.equal(got, GOLDEN, 'forward handling changed (fingerprint ' + got + ')');
});

test('AI: a rival wedged nose-first against a wall backs out and drives on', () => {
  for (const def of TRACKS) {
    const track = createTrack(def);
    const s0 = track.length * 0.3;
    const sm = track.sample(s0);
    const lat = sm.width / 2 - 1.3;
    const car = carOn(track, s0, lat);
    car.yaw = wrapAngle(sm.heading - Math.PI / 2);
    car.vHeading = car.yaw;
    const ai = createAIDriver(track, car, { difficulty: 'normal', seed: 3 });
    const ctx = { time: 0, cars: [car] };
    const check = steady('wedged rival on ' + def.id);
    const start = car.progress;
    for (let i = 0; i < 14 * 120; i++) {
      ctx.time = 10 + i * DT;
      const y0 = car.yaw;
      const ev = stepVehicle(car, ai.update(DT, ctx), DT, track);
      check(car, ev, y0);
    }
    assert.ok(car.progress > start + 40, def.id + ': moved on ' + (car.progress - start).toFixed(1) + ' m');
    assert.equal(car.reverse, false, def.id + ': driving forward again');
  }
});

const bodyOf = (car, spec) => {
  const d = carDims(spec);
  return { x: car.x, z: car.z, yaw: car.yaw, f: -d.front, r: d.rear, w: d.width / 2 };
};
const cornersOf = (b) => {
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = -fz, rz = fx;
  return [[b.f, b.w], [b.f, -b.w], [-b.r, -b.w], [-b.r, b.w]].map(([a, s]) => [b.x + fx * a + rx * s, b.z + fz * a + rz * s]);
};
const overlap = (A, B) => {
  const ca = cornersOf(A), cb = cornersOf(B);
  let best = Infinity;
  for (const b of [A, B]) {
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    for (const [ax, az] of [[fx, fz], [-fz, fx]]) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of ca) { const d = p[0] * ax + p[1] * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of cb) { const d = p[0] * ax + p[1] * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      best = Math.min(best, o);
    }
  }
  return best;
};
const sized = (spec, track, s, lat) => placeVehicle(createVehicle(vehicleParamsFromStats(spec.stats, carDims(spec))), track, s, lat, 0);

test('crashes: a hard ram from any angle never leaves the two car bodies inside each other', () => {
  const track = flat(400);
  const rng = mulberry32(5);
  let worst = 0, where = '';
  for (let k = 0; k < 300; k++) {
    const sa = CARS[k % CARS.length], sb = CARS[(k * 7 + 3) % CARS.length];
    const a = sized(sa, track, 100, 0), b = sized(sb, track, 100, 0);
    const ang = rng() * Math.PI * 2, dist = 9 + rng() * 4;
    b.x = a.x + Math.sin(ang) * dist; b.z = a.z + Math.cos(ang) * dist;
    b.yaw = Math.atan2(a.x - b.x, a.z - b.z) + Math.PI + (rng() - 0.5) * 1.2; b.vHeading = b.yaw;
    a.yaw = (rng() - 0.5) * 2; a.vHeading = a.yaw;
    const vb = 8 + rng() * 45, va = rng() * 30;
    b.vx = -Math.sin(b.yaw) * vb; b.vz = -Math.cos(b.yaw) * vb; b.speed = vb;
    a.vx = -Math.sin(a.yaw) * va; a.vz = -Math.cos(a.yaw) * va; a.speed = va;
    for (let i = 0; i < 240; i++) {
      stepVehicle(a, { throttle: 1 }, DT, track);
      stepVehicle(b, { throttle: 1, nitro: true }, DT, track);
      resolveVehicleContacts([a, b], DT);
      const o = overlap(bodyOf(a, sa), bodyOf(b, sb));
      if (o > worst) { worst = o; where = 'ram ' + k + ' step ' + i; }
    }
  }
  assert.ok(worst <= 0.03, 'bodies overlapped by ' + worst.toFixed(2) + ' m (' + where + ')');
});

test('crashes: a full pack racing on every track never drives through each other', () => {
  let worst = 0, where = '';
  for (const def of TRACKS) {
    const track = createTrack(def);
    const specs = CARS.slice(0, 6);
    const cars = specs.map((sp, i) => sized(sp, track, 30 + Math.floor(i / 2) * 7, i % 2 ? 2.2 : -2.2));
    const ais = cars.map((c, i) => createAIDriver(track, c, { difficulty: 'hard', seed: 11 + i }));
    const ctx = { time: 0, cars };
    const inputs = [];
    for (let step = 0; step < 50 * 120; step++) {
      ctx.time = 3 + step * DT;
      for (let i = 0; i < cars.length; i++) inputs[i] = ais[i].update(DT, ctx);
      stepVehicles(cars, inputs, DT, track);
      if (step % 4) continue;
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
        if (Math.abs(cars[i].y - cars[j].y) > 1.6) continue;
        const o = overlap(bodyOf(cars[i], specs[i]), bodyOf(cars[j], specs[j]));
        if (o > worst) { worst = o; where = def.id + ' cars ' + i + '/' + j + ' at ' + (step / 120).toFixed(1) + ' s'; }
      }
    }
  }
  assert.ok(worst <= 0.05, 'bodies overlapped by ' + worst.toFixed(2) + ' m (' + where + ')');
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log('ok   ' + name);
  } catch (e) {
    failed++;
    console.log('FAIL ' + name);
    console.log('     ' + (e && e.message ? e.message.split('\n')[0] : e));
  }
}
console.log(tests.length - failed + '/' + tests.length + ' passed');
if (failed) process.exit(1);
