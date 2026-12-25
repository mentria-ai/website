const STEEL = [0.1, 0.108, 0.105];

export const LOOKS = {
  c01: {
    sky: 'yard', wet: 0,
    exposure: 1.5, saturation: 1.12, contrast: 1.2, toe: 0.004, shadowTint: [1.03, 1.0, 0.95], highTint: [1.0, 1.0, 0.985],
    fog: [0.0011, 0.035, 0, 0.9], ambient: 0.5, led: 3.4, sign: 2, lamp: 1,
    floor: { main: 'asphalt_04', texA: [1 / 3.2, 1.08, 0, 0], texB: [1 / 3, 0.94, 0.54, 0.85], mat: [4, 0.545, 0, 0], bump: 1.1, albedo: [0.24, 0.225, 0.21] },
    wall: { tintA: [0.97, 0.99, 1.06], tintB: [0.9, 0.98, 1.3], lift: 0, albedo: [0.27, 0.255, 0.23] },
    block: { tintA: [0.9, 0.98, 1.3], tintB: [0.97, 0.99, 1.06], albedo: [0.26, 0.24, 0.2] },
    boxes: [[0.115, 0.12, 0.07], [0.25, 0.2, 0.125], [0.09, 0.1, 0.105]], steel: STEEL, sheet: [0.2, 0.21, 0.2],
    paint: [0.55, 0.8, 0.34], ys: [0.7, 1.7, 3.1, 4.6], over: 'truss', trim: 'pipes', marks: 'lanes', around: 'depot',
    hills: { amp: 1, step: 0, a: [0.045, 0.062, 0.03], b: [0.17, 0.15, 0.1], haze: 0 }
  },
  c02: {
    sky: 'bluff', wet: 0,
    exposure: 1.62, saturation: 1.14, contrast: 1.2, toe: 0.004, shadowTint: [1.02, 0.99, 0.99], highTint: [1.02, 1.0, 0.96],
    fog: [0.0019, 0.03, 0, 0.9], ambient: 0.6, led: 3.6, sign: 2.2, lamp: 1,
    floor: { main: 'dirty_concrete', second: 'asphalt_04', texA: [1 / 3.4, 1.05, 0, 0], texB: [1 / 3, 1.0, 0.6, 0.7], mat: [5, 0.545, 0, 0.85], bump: 1, albedo: [0.27, 0.23, 0.18] },
    wall: { tintA: [1.12, 1.0, 0.88], tintB: [1.05, 0.98, 1.02], lift: 2.5, albedo: [0.31, 0.26, 0.2] },
    block: { tintA: [1.02, 0.98, 1.1], tintB: [1.08, 1.0, 0.92], albedo: [0.28, 0.24, 0.19] },
    boxes: [[0.055, 0.115, 0.095], [0.27, 0.27, 0.25], [0.24, 0.07, 0.04]], steel: [0.21, 0.215, 0.205], rail: [0.52, 0.3, 0.025], sheet: [0.24, 0.2, 0.15],
    cabinets: true, paint: [0.5, 0.8, 0.16], ys: [1.6, 4.0, 6.4, 8.8], over: 'cable', trim: 'ladders', marks: 'tower', around: 'plant',
    hills: { amp: 0.8, step: 1, a: [0.2, 0.11, 0.06], b: [0.3, 0.2, 0.12], haze: 0.04 }
  },
  c03: {
    sky: 'cold', wet: 0.8,
    exposure: 1.45, saturation: 1.06, contrast: 1.2, toe: 0.004, shadowTint: [0.96, 0.995, 1.04], highTint: [0.99, 1.0, 1.02],
    fog: [0.0021, 0.03, 0, 0.92], ambient: 0.75, led: 3.2, sign: 2.4, lamp: 1.1,
    floor: { main: 'asphalt_02', texA: [1 / 3, 1.5, 0, 0], texB: [1 / 3.2, 0.85, 0.46, 0.75], mat: [6, 0.585, 0, 0], bump: 0.9, albedo: [0.17, 0.17, 0.168] },
    wall: { tintA: [0.95, 1.0, 1.08], tintB: [0.9, 1.0, 1.36], lift: 3, albedo: [0.28, 0.285, 0.28] },
    block: { tintA: [0.92, 1.0, 1.34], tintB: [0.96, 1.0, 1.08], albedo: [0.27, 0.27, 0.25] },
    boxes: [[0.05, 0.13, 0.22], [0.27, 0.3, 0.315], [0.045, 0.16, 0.17]], steel: [0.2, 0.215, 0.225], sheet: [0.25, 0.28, 0.3],
    cabinets: true, paint: [0.5, 0.45, 0.14], ys: [0.7, 1.7, 3.1, 4.6], over: 'bridge', trim: 'pipes', marks: 'gates', around: 'cold',
    hills: { amp: 0.75, step: 0, a: [0.018, 0.03, 0.02], b: [0.06, 0.07, 0.06], haze: 0.03 }
  },
  c04: {
    sky: 'stacks', wet: 1,
    exposure: 1.7, saturation: 1.12, contrast: 1.18, toe: 0.004, shadowTint: [0.95, 0.99, 1.06], highTint: [1.05, 1.0, 0.93],
    fog: [0.0019, 0.04, 0, 0.9], ambient: 0.8, led: 3, sign: 2.6, lamp: 1,
    floor: { main: 'asphalt_02', texA: [1 / 3, 1.15, 0, 0], texB: [1 / 3, 0.62, 0.54, 0.55], mat: [6, 0.545, 0, 0], bump: 0.9, albedo: [0.11, 0.108, 0.1] },
    wall: { tintA: [0.97, 0.99, 1.06], tintB: [0.9, 0.98, 1.3], lift: 0, albedo: [0.27, 0.255, 0.23] },
    block: { tintA: [0.9, 0.98, 1.3], tintB: [0.97, 0.99, 1.06], albedo: [0.26, 0.24, 0.2] },
    boxes: [[0.33, 0.066, 0.036], [0.028, 0.085, 0.19], [0.045, 0.115, 0.07], [0.33, 0.33, 0.31], [0.42, 0.24, 0.055], [0.07, 0.085, 0.1], [0.2, 0.05, 0.035], [0.05, 0.13, 0.22]],
    steel: STEEL, sheet: [0.2, 0.21, 0.2],
    paint: [0.9, 0.5, 0.34], ys: [0.7, 1.7, 3.1, 4.6], over: 'truss', trim: '', marks: 'bays', around: 'port',
    hills: { amp: 0.42, step: 0, a: [0.045, 0.062, 0.03], b: [0.17, 0.15, 0.1], haze: 0 }
  },
  c05: {
    sky: 'dusk', wet: 1,
    exposure: 1.62, saturation: 1.14, contrast: 1.2, toe: 0.004, shadowTint: [0.97, 0.97, 1.06], highTint: [1.05, 0.99, 0.95],
    fog: [0.0011, 0.02, 0, 0.9], ambient: 0.85, led: 2.6, sign: 2.6, lamp: 4,
    floor: { main: 'asphalt_02', texA: [1 / 3, 1.05, 0, 0], texB: [1 / 3, 0.6, 0.56, 0.5], mat: [6, 0.53, 0, 0], bump: 0.9, albedo: [0.105, 0.102, 0.1] },
    wall: { tintA: [0.8, 0.82, 0.9], tintB: [0.74, 0.8, 1.08], lift: 3.25, albedo: [0.22, 0.21, 0.2] },
    block: { tintA: [0.84, 0.92, 1.24], tintB: [0.9, 0.93, 1.0], albedo: [0.24, 0.225, 0.2] },
    boxes: [[0.16, 0.045, 0.035], [0.06, 0.075, 0.1], [0.24, 0.24, 0.23]], steel: [0.1, 0.11, 0.125], rail: [0.42, 0.2, 0.02], sheet: [0.13, 0.14, 0.155],
    cabinets: true, paint: [0.7, 0.6, 0.2], ys: [1.6, 5.2, 8.2, 11.2], over: 'cable', trim: 'ribs', marks: 'pads', around: 'city',
    lights: [-84, -68, -52, -36, -20, -4].flatMap((z) => [{ pos: [-29.55, 4.1, z], color: [1, 0.6, 0.27], power: 30 }, { pos: [29.55, 4.1, z], color: [1, 0.6, 0.27], power: 30 }]),
    hills: { amp: 0.3, step: 0, a: [0.03, 0.035, 0.04], b: [0.07, 0.065, 0.07], haze: 0.05 }
  }
};
