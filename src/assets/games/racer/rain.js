import * as THREE from 'three';

const DROP_VERT = `
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform vec3 uFall;
uniform vec3 uVel;
uniform float uLen;
varying float vFade;
varying float vAcross;
void main() {
  vec3 p = aSeed.xyz * uBox;
  float speed = 0.85 + aSeed.w * 0.3;
  p += uFall * uTime * speed;
  p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;
  vec3 vel = uFall * speed - uVel * 0.32;
  vec3 dir = normalize(vel);
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side = normalize(cross(dir, toCam));
  float len = uLen * clamp(length(vel) / 24.0, 0.7, 1.5);
  float wid = 0.011 + aSeed.w * 0.006;
  vec3 w = p + side * position.x * wid + dir * position.y * len;
  vAcross = position.x * 2.0;
  float d = length(p - cameraPosition);
  vFade = (1.0 - smoothstep(uBox.x * 0.25, uBox.x * 0.5, d)) * smoothstep(1.5, 5.0, d) * (0.45 + 0.55 * aSeed.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const DROP_FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying float vFade;
varying float vAcross;
void main() {
  float a = (1.0 - abs(vAcross)) * vFade * uAlpha;
  gl_FragColor = vec4(uColor * a, a);
}
`;

const SPLASH_VERT = `
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform float uRadius;
uniform float uGround;
varying vec2 vUv;
varying float vPhase;
varying float vFade;
void main() {
  float rate = 1.6 + aSeed.w * 1.4;
  float t = uTime * rate + aSeed.z * 7.0;
  float cycle = floor(t);
  vPhase = fract(t);
  float h1 = fract(sin(dot(vec2(cycle, aSeed.x * 91.7), vec2(12.9898, 78.233))) * 43758.5453);
  float h2 = fract(sin(dot(vec2(cycle, aSeed.y * 37.3), vec2(39.346, 11.135))) * 43758.5453);
  vec2 off = (vec2(h1, h2) - 0.5) * 2.0 * uRadius;
  vec2 c = uCam.xz + off;
  float size = 0.12 + vPhase * 0.34;
  vUv = position.xy + 0.5;
  vFade = 1.0 - smoothstep(uRadius * 0.55, uRadius, length(off));
  gl_Position = projectionMatrix * viewMatrix * vec4(c.x + position.x * size, uGround + 0.04, c.y + position.y * size, 1.0);
}
`;

const SPLASH_FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
varying float vPhase;
varying float vFade;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float ring = 1.0 - smoothstep(0.0, 0.16, abs(r - 0.78));
  float a = ring * (1.0 - vPhase) * vFade * uAlpha;
  gl_FragColor = vec4(uColor * a, a);
}
`;

function seeded(count, seed) {
  let t = seed >>> 0;
  const rnd = () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const a = new Float32Array(count * 4);
  for (let i = 0; i < a.length; i++) a[i] = rnd();
  return a;
}

function quadGeometry(count, seed) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeded(count, seed), 4));
  geo.instanceCount = count;
  return { geo, base };
}

export function createRain(opts = {}) {
  const drops = Math.max(0, opts.drops ?? 3000);
  const splashes = Math.max(0, opts.splashes ?? 0);
  const group = new THREE.Group();
  group.name = 'nr-rain';
  const box = new THREE.Vector3(opts.box ?? 46, 26, opts.box ?? 46);
  const dropUniforms = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uBox: { value: box },
    uFall: { value: new THREE.Vector3(2.2, -24, 1.1) },
    uVel: { value: new THREE.Vector3() },
    uLen: { value: opts.length ?? 0.55 },
    uColor: { value: new THREE.Color(opts.color ?? 0xb9c6e6) },
    uAlpha: { value: opts.alpha ?? 0.42 },
  };
  const parts = [];
  if (drops) {
    const { geo, base } = quadGeometry(drops, 17);
    const mat = new THREE.ShaderMaterial({
      vertexShader: DROP_VERT,
      fragmentShader: DROP_FRAG,
      uniforms: dropUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    group.add(mesh);
    parts.push({ geo, base, mat });
  }
  const splashUniforms = {
    uTime: dropUniforms.uTime,
    uCam: dropUniforms.uCam,
    uRadius: { value: opts.splashRadius ?? 16 },
    uGround: { value: 0 },
    uColor: { value: new THREE.Color(opts.splashColor ?? 0x9aa6c4) },
    uAlpha: { value: opts.splashAlpha ?? 0.26 },
  };
  if (splashes) {
    const { geo, base } = quadGeometry(splashes, 29);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SPLASH_VERT,
      fragmentShader: SPLASH_FRAG,
      uniforms: splashUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    group.add(mesh);
    parts.push({ geo, base, mat });
  }
  const lastCam = new THREE.Vector3();
  let primed = false;
  let t = 0;
  return {
    group,
    uniforms: dropUniforms,
    update(camera, dt, groundY) {
      t += dt;
      dropUniforms.uTime.value = t;
      const cp = dropUniforms.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      if (primed && dt > 0) dropUniforms.uVel.value.subVectors(cp, lastCam).divideScalar(Math.max(dt, 1 / 240)).clampLength(0, 90);
      lastCam.copy(cp);
      primed = true;
      splashUniforms.uGround.value = groundY;
    },
    setIntensity(k) {
      dropUniforms.uAlpha.value = (opts.alpha ?? 0.42) * k;
      splashUniforms.uAlpha.value = (opts.splashAlpha ?? 0.26) * k;
    },
    dispose() {
      group.removeFromParent();
      for (const p of parts) { p.geo.dispose(); p.base.dispose(); p.mat.dispose(); }
    },
  };
}
