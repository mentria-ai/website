import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SHOP_WORDS = ['NOVA', 'KAZE', 'LUMEN', 'ORBIT', 'MIRA', 'TOKO', 'VEGA', 'ZEN 24', 'RAMEN', 'ARCADE', 'HOTEL', 'NOODLE', 'PHOTO', 'MART', 'CAFE', 'PULSE'];
const BLADE_WORDS = ['KAZE', 'HOTEL', 'BAR', 'NEO', 'AURA', 'KITE', 'LUX', 'RAMEN'];
const NEONS = ['#ff3aa8', '#36e6ff', '#ffb347', '#8a63ff', '#6ef3c5', '#ff5a4a', '#ffe066', '#5ab0ff'];
const INTERIORS = [['#ffcf8a', '#ff9a4a'], ['#cfe6ff', '#7fb4ff'], ['#ffe3b0', '#f2c06a'], ['#b8fff0', '#5fd8c0'], ['#ffd0e8', '#ff7fbf'], ['#f4f4ff', '#c8c8ff']];

function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function glowText(g, text, x, y, size, color, align) {
  g.font = '800 ' + size + 'px system-ui, -apple-system, Segoe UI, sans-serif';
  g.textAlign = align || 'center';
  g.textBaseline = 'middle';
  g.shadowColor = color;
  g.shadowBlur = size * 0.6;
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.shadowBlur = size * 0.2;
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.55;
  g.fillText(text, x, y);
  g.globalAlpha = 1;
  g.shadowBlur = 0;
}

function shopAtlas() {
  const N = 4, S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N * S;
  const g = c.getContext('2d');
  const r = rng(41);
  for (let i = 0; i < N * N; i++) {
    const x0 = (i % N) * S, y0 = Math.floor(i / N) * S;
    const [a, b] = INTERIORS[i % INTERIORS.length];
    const grd = g.createLinearGradient(0, y0 + 70, 0, y0 + S);
    grd.addColorStop(0, a);
    grd.addColorStop(1, b);
    g.fillStyle = '#0a0b10';
    g.fillRect(x0, y0, S, S);
    g.fillStyle = grd;
    g.fillRect(x0 + 10, y0 + 74, S - 20, S - 84);
    g.fillStyle = 'rgba(20,14,24,0.55)';
    for (let k = 0; k < 5; k++) {
      const h = 18 + r() * 60;
      g.fillRect(x0 + 18 + k * 46 + r() * 8, y0 + S - 10 - h, 22 + r() * 16, h);
    }
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(x0 + 10, y0 + 100 + r() * 30, S - 20, 4);
    g.fillStyle = '#08090c';
    for (let m = 1; m < 4; m++) g.fillRect(x0 + 10 + m * (S - 20) / 4 - 2, y0 + 74, 4, S - 84);
    g.fillRect(x0, y0 + 64, S, 10);
    g.fillStyle = '#0d0e14';
    g.fillRect(x0, y0, S, 64);
    glowText(g, SHOP_WORDS[i % SHOP_WORDS.length], x0 + S / 2, y0 + 33, 34, NEONS[(i * 3) % NEONS.length]);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function bladeAtlas() {
  const N = 8, W = 96, H = 512;
  const c = document.createElement('canvas');
  c.width = N * W;
  c.height = H;
  const g = c.getContext('2d');
  for (let i = 0; i < N; i++) {
    const x0 = i * W;
    const col = NEONS[(i * 5 + 1) % NEONS.length];
    g.fillStyle = '#07080c';
    g.fillRect(x0, 0, W, H);
    g.strokeStyle = col;
    g.lineWidth = 5;
    g.shadowColor = col;
    g.shadowBlur = 14;
    g.strokeRect(x0 + 8, 8, W - 16, H - 16);
    g.shadowBlur = 0;
    const word = BLADE_WORDS[i % BLADE_WORDS.length];
    const step = (H - 60) / Math.max(word.length, 1);
    for (let k = 0; k < word.length; k++) glowText(g, word[k], x0 + W / 2, 34 + step * (k + 0.5), Math.min(58, step * 0.86), col);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const ROOF_WORDS = ['KAZE', 'LUMEN', 'ORBIT', 'NOVA', 'AURA', 'VEGA', 'MIRA', 'PULSE'];

function roofAtlas() {
  const C = 4, Rw = 2, W = 512, H = 160;
  const c = document.createElement('canvas');
  c.width = C * W;
  c.height = Rw * H;
  const g = c.getContext('2d');
  for (let i = 0; i < C * Rw; i++) {
    const x0 = (i % C) * W, y0 = Math.floor(i / C) * H;
    g.clearRect(x0, y0, W, H);
    g.fillStyle = 'rgba(6,6,10,0.9)';
    g.fillRect(x0 + 6, y0 + 14, W - 12, H - 28);
    const col = NEONS[(i * 3 + 1) % NEONS.length];
    glowText(g, ROOF_WORDS[i], x0 + W / 2, y0 + H / 2 + 4, 96, col);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function screenTexture(seed) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  const r = rng(seed);
  const a = NEONS[Math.floor(r() * NEONS.length)];
  const b = NEONS[Math.floor(r() * NEONS.length)];
  const grd = g.createLinearGradient(0, 0, 512, 160);
  grd.addColorStop(0, '#0a0614');
  grd.addColorStop(0.5, '#1a0b2a');
  grd.addColorStop(1, '#06121a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = a;
  g.globalAlpha = 0.35;
  g.beginPath();
  g.arc(420, 80, 90, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  glowText(g, SHOP_WORDS[Math.floor(r() * SHOP_WORDS.length)], 200, 70, 74, b);
  glowText(g, 'OPEN LATE', 200, 128, 24, '#ffffff');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function atlasMaterial(map, cols, rows, gain) {
  const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
  mat.color.setScalar(gain);
  const scale = { value: new THREE.Vector2(1 / cols, 1 / rows) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCellScale = scale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nuniform vec2 uCellScale;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = uv * uCellScale + aCell;\n#endif');
  };
  mat.customProgramCacheKey = () => 'nr-atlas-' + cols + 'x' + rows;
  return mat;
}

const SHOP_VERT_HEAD = `
attribute vec2 aCell;
uniform vec2 uCellScale;
varying vec2 vShopUv;
varying vec3 vShopRay;
varying vec2 vShopSize;
varying float vShopId;
`;

const SHOP_VERT_BODY = `
#ifdef USE_MAP
vMapUv = uv * uCellScale + aCell;
#endif
vShopUv = uv;
mat4 shopM = modelMatrix;
#ifdef USE_INSTANCING
shopM = modelMatrix * instanceMatrix;
float shopIdx = float( gl_InstanceID );
#else
float shopIdx = 0.0;
#endif
vec3 shopX = shopM[ 0 ].xyz;
vec3 shopY = shopM[ 1 ].xyz;
vec3 shopZ = shopM[ 2 ].xyz;
vShopSize = vec2( length( shopX ), length( shopY ) );
vec3 shopV = ( shopM * vec4( position, 1.0 ) ).xyz - cameraPosition;
vShopRay = vec3( dot( shopV, normalize( shopX ) ), dot( shopV, normalize( shopY ) ), dot( shopV, normalize( shopZ ) ) );
vShopId = aCell.x * 4.0 + aCell.y * 16.0 + shopIdx * 0.6180339;
`;

const SHOP_FRAG_HEAD = `
varying vec2 vShopUv;
varying vec3 vShopRay;
varying vec2 vShopSize;
varying float vShopId;
float shopHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
vec3 shopTint( float h ) {
	if ( h < 0.3 ) return vec3( 1.0, 0.78, 0.52 );
	if ( h < 0.55 ) return vec3( 0.88, 0.94, 1.0 );
	if ( h < 0.7 ) return vec3( 1.0, 0.86, 0.66 );
	if ( h < 0.82 ) return vec3( 0.72, 1.0, 0.92 );
	if ( h < 0.92 ) return vec3( 1.0, 0.76, 0.9 );
	return vec3( 0.95, 0.95, 1.0 );
}
vec3 shopInterior( vec2 g, vec3 r, vec2 win, float h ) {
	float depth = 6.5 + 2.0 * shopHash( vec2( h, 3.1 ) );
	vec3 lo = vec3( 0.0, -0.32, -depth );
	vec3 hi = vec3( win.x, win.y + 1.0, 0.0 );
	vec3 o = vec3( g * win, 0.0 );
	r = normalize( r + vec3( 1e-5, 1e-5, 0.0 ) );
	r.z = min( r.z, -0.04 );
	vec3 t0 = ( lo - o ) / r;
	vec3 t1 = ( hi - o ) / r;
	vec3 tf = max( t0, t1 );
	float t = min( min( tf.x, tf.y ), tf.z );
	vec3 tint = shopTint( shopHash( vec2( h, 7.7 ) ) );
	bool closed = shopHash( vec2( h, 11.3 ) ) < 0.22;
	float kind = shopHash( vec2( h, 19.7 ) );
	bool store = kind < 0.45;
	bool eatery = kind >= 0.45 && kind < 0.8;
	float face = t == tf.z ? 0.0 : t == tf.y ? ( r.y > 0.0 ? 1.0 : 2.0 ) : 3.0;
	if ( shopHash( vec2( h, 13.9 ) ) < 0.55 ) {
		float cx0 = win.x * ( 0.12 + 0.3 * shopHash( vec2( h, 17.3 ) ) );
		vec3 clo = vec3( cx0, -0.32, -2.6 );
		vec3 chi = vec3( cx0 + min( 3.2, win.x * 0.35 ), 0.68, -1.7 );
		vec3 c0 = ( clo - o ) / r;
		vec3 c1 = ( chi - o ) / r;
		vec3 cn = min( c0, c1 );
		vec3 cf = max( c0, c1 );
		float tin = max( max( cn.x, cn.y ), cn.z );
		float tout = min( min( cf.x, cf.y ), cf.z );
		if ( tin < tout && tin > 0.0 && tin < t ) {
			t = tin;
			face = 4.0 + ( tin == cn.y ? 1.0 : 0.0 );
		}
	}
	for ( int k = 0; k < 2; k++ ) {
		if ( !store ) break;
		float za = k == 0 ? 2.6 : 4.6;
		if ( za > depth - 1.2 ) break;
		float ta = -za / r.z;
		if ( ta > 0.0 && ta < t ) {
			vec3 pa = o + r * ta;
			float ya = pa.y + 0.32;
			float fx = pa.x / win.x;
			float gapA = 0.46 + 0.08 * shopHash( vec2( h, float( k ) + 31.0 ) );
			if ( ya < 1.55 && fx > 0.07 && fx < 0.93 && abs( fx - gapA ) > 0.07 ) {
				t = ta;
				face = 6.0;
			}
		}
	}
	vec3 p = o + r * t;
	float lx = fract( p.x / 2.4 + 0.25 );
	float lz = fract( -p.z / 2.0 + 0.5 );
	float rowX = exp( -pow( ( lx - 0.5 ) * 6.0, 2.0 ) );
	float rowZ = exp( -pow( ( lz - 0.5 ) * 5.0, 2.0 ) );
	float fall = 1.0 / ( 1.0 + 0.035 * p.z * p.z );
	float yy = p.y + 0.32;
	float glow = 0.55 + 0.45 * smoothstep( 0.0, 3.2, yy );
	vec3 wall = vec3( 0.52, 0.5, 0.47 );
	vec3 col;
	if ( face == 1.0 ) {
		float panel = smoothstep( 0.72, 0.85, rowX * rowZ );
		col = mix( vec3( 0.16 ), vec3( 2.4 ), panel ) * tint;
	} else if ( face == 2.0 ) {
		float sheen = pow( rowX, 3.0 ) * pow( rowZ, 2.0 );
		col = ( vec3( 0.18 ) + vec3( 0.7 ) * sheen ) * tint * fall;
	} else if ( eatery && ( face == 0.0 || face == 3.0 ) ) {
		vec3 wood = vec3( 0.36, 0.22, 0.13 );
		vec3 warm = vec3( 0.62, 0.5, 0.4 );
		col = mix( wood, warm, step( 1.05, yy ) );
		col = mix( col, vec3( 0.2, 0.14, 0.1 ), step( 1.0, yy ) * step( yy, 1.1 ) );
		if ( face == 0.0 ) {
			float menu = step( 2.15, yy ) * step( yy, 2.75 ) * step( 0.18, p.x / win.x ) * step( p.x / win.x, 0.82 );
			float lines = step( 0.5, fract( yy * 9.0 ) ) * step( 0.2, fract( p.x * 1.3 ) );
			col = mix( col, mix( vec3( 0.08 ), vec3( 1.6, 1.45, 1.2 ), lines ), menu );
		}
		col *= tint * glow * fall;
	} else if ( !store && !eatery && ( face == 0.0 || face == 3.0 ) ) {
		col = vec3( 0.72, 0.71, 0.69 ) * tint * glow * fall;
		if ( face == 0.0 ) {
			float fx = fract( p.x / 2.6 );
			float art = step( 0.3, fx ) * step( fx, 0.7 ) * step( 1.2, yy ) * step( yy, 2.2 );
			col = mix( col, vec3( 0.3, 0.32, 0.36 ) * tint * fall, art );
		}
	} else if ( face == 0.0 || face == 3.0 || face == 6.0 ) {
		float along = face == 3.0 ? -p.z : p.x;
		float topShelf = face == 6.0 ? 1.5 : 2.05;
		float inShelf = step( 0.28, yy ) * step( yy, topShelf );
		float band = fract( ( yy - 0.28 ) / 0.42 );
		float board = step( 0.92, band );
		float item = step( 0.12, band ) * step( band, 0.74 );
		float slot = fract( along / 0.16 );
		float gap = step( 0.12, slot ) * step( slot, 0.9 );
		vec2 cellId = floor( vec2( along / 0.16 + face * 17.0, ( yy - 0.28 ) / 0.42 ) );
		vec3 goods = vec3( shopHash( cellId + h ), shopHash( cellId + h + 5.1 ), shopHash( cellId + h + 9.3 ) );
		goods = mix( vec3( 0.55, 0.52, 0.5 ), goods, 0.32 ) * ( 0.75 + 0.35 * shopHash( cellId + h + 2.2 ) );
		vec3 shelfCol = mix( wall * 0.55, goods, item * gap );
		shelfCol = mix( shelfCol, vec3( 0.75 ), board );
		vec3 backing = face == 6.0 ? vec3( 0.3, 0.29, 0.28 ) : wall;
		col = mix( backing, shelfCol, inShelf ) * tint * glow * fall * ( face == 3.0 ? 0.9 : 1.0 );
	} else if ( face == 5.0 ) {
		col = vec3( 0.62, 0.6, 0.56 ) * tint * 0.9;
	} else {
		col = vec3( 0.2, 0.17, 0.15 ) * tint * ( 0.7 + 0.3 * smoothstep( -0.3, 0.6, p.y ) );
	}
	if ( closed ) col = col * 0.03 + vec3( 0.0, 0.014, 0.007 ) * step( 0.985, fract( p.x * 0.31 ) ) * step( 0.6, yy );
	return col;
}
`;

const SHOP_FRAG_BODY = `
#include <map_fragment>
	vec2 shopG = ( vShopUv - vec2( 0.039 ) ) / vec2( 0.922, 0.672 );
	if ( shopG.x > 0.0 && shopG.x < 1.0 && shopG.y > 0.0 && shopG.y < 1.0 ) {
		vec2 shopWin = vec2( vShopSize.x * 0.922, vShopSize.y * 0.672 );
		vec3 shopCol = shopInterior( shopG, vShopRay, shopWin, vShopId );
		float bays = max( 2.0, floor( shopWin.x / 3.2 ) );
		float mx = abs( fract( shopG.x * bays + 0.5 ) - 0.5 ) * shopWin.x / bays;
		float frame = 1.0 - step( 0.05, mx ) * step( 0.05, shopG.y * shopWin.y ) * step( 0.05, ( 1.0 - shopG.y ) * shopWin.y ) * step( 0.06, shopG.x * shopWin.x ) * step( 0.06, ( 1.0 - shopG.x ) * shopWin.x );
		diffuseColor.rgb = mix( shopCol, vec3( 0.025, 0.026, 0.03 ), frame );
		shopGlass = 1.0 - frame;
	}
`;

function shopMaterial(map) {
  const mat = new THREE.MeshBasicMaterial({ map, side: THREE.FrontSide });
  mat.name = 'nr-shopfront';
  mat.combine = THREE.MixOperation;
  mat.reflectivity = 1;
  const scale = { value: new THREE.Vector2(1 / 4, 1 / 4) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCellScale = scale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + SHOP_VERT_HEAD)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n' + SHOP_VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SHOP_FRAG_HEAD)
      .replace('#include <map_fragment>', '\tfloat shopGlass = 0.0;\n' + SHOP_FRAG_BODY)
      .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n\tspecularStrength = shopGlass * ( 0.05 + 0.55 * pow( 1.0 - clamp( -normalize( vShopRay ).z, 0.0, 1.0 ), 4.0 ) );');
  };
  mat.customProgramCacheKey = () => 'nr-shopfront-5';
  return mat;
}

function instancedQuads(count, material, cells) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  return mesh;
}

export function buildStreet(scene, opts) {
  const { track, buildings, groundAt, quality } = opts;
  const lots = buildings || [];
  const R = rng(opts.seed ?? 91);
  const group = new THREE.Group();
  group.name = 'nr-street';
  const disposables = [];
  const lights = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  const fronts = [];
  for (const L of lots) {
    const near = track.nearest(L.x, L.z, 160);
    if (!near) continue;
    const p = track.pointAt(near.s, 0, 0);
    let nx = p.x - L.x, nz = p.z - L.z;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl; nz /= nl;
    const base = L.y != null ? L.y : groundAt(L.x, L.z);
    fronts.push({ L, nx, nz, base, fx: L.x + nx * (L.d / 2 + 0.14), fz: L.z + nz * (L.d / 2 + 0.14) });
  }

  const shopTex = shopAtlas();
  const shopMat = shopMaterial(shopTex);
  disposables.push(shopTex, shopMat);
  const shopCells = new Float32Array(fronts.length * 2);
  fronts.forEach((f, i) => { const k = Math.floor(R() * 16); shopCells[i * 2] = (k % 4) / 4; shopCells[i * 2 + 1] = 0.75 - Math.floor(k / 4) / 4; f.cell = k; });
  const shops = instancedQuads(Math.max(1, fronts.length), shopMat, shopCells);
  const awnGeo = new THREE.BoxGeometry(1, 0.08, 1);
  const awnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.1 });
  const awnings = new THREE.InstancedMesh(awnGeo, awnMat, Math.max(1, fronts.length));
  awnings.frustumCulled = false;
  awnings.castShadow = false;
  disposables.push(awnGeo, awnMat);
  const awnCol = new THREE.Color();
  fronts.forEach((f, i) => {
    const w = Math.min(f.L.w * 0.88, 24);
    const yaw = Math.atan2(f.nx, f.nz);
    q.setFromAxisAngle(up, yaw);
    m4.compose(v.set(f.fx, f.base + 1.75, f.fz), q, sc.set(w, 3.1, 1));
    shops.setMatrixAt(i, m4);
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.32);
    const qa = q.clone().multiply(tilt);
    m4.compose(v.set(f.fx + f.nx * 0.75, f.base + 3.55, f.fz + f.nz * 0.75), qa, sc.set(w * 0.96, 1, 1.6));
    awnings.setMatrixAt(i, m4);
    awnCol.set(NEONS[(f.cell * 3 + 2) % NEONS.length]).multiplyScalar(0.35);
    awnings.setColorAt(i, awnCol);
    lights.push({ x: f.fx + f.nx * 0.6, y: f.base + 1.6, z: f.fz + f.nz * 0.6, color: INTERIORS[f.cell % INTERIORS.length][0], strength: 0.38, len: 0.25, width: Math.min(w * 0.35, 3.2) });
  });
  shops.count = fronts.length;
  awnings.count = fronts.length;
  if (awnings.instanceColor) awnings.instanceColor.needsUpdate = true;
  group.add(shops, awnings);

  const bladeTex = bladeAtlas();
  const bladeMat = atlasMaterial(bladeTex, 8, 1, 2.2);
  disposables.push(bladeTex, bladeMat);
  const blades = [];
  for (const f of fronts) {
    if (R() > 0.55 || f.L.h < 14) continue;
    const tx = -f.nz, tz = f.nx;
    const side = R() < 0.5 ? -1 : 1;
    const along = side * (Math.min(f.L.w, 26) * 0.5 - 0.8);
    const h = 5 + R() * 3;
    const y = f.base + 5.2 + R() * 4 + h / 2;
    blades.push({ x: f.fx + tx * along + f.nx * 0.9, y, z: f.fz + tz * along + f.nz * 0.9, yaw: Math.atan2(tx, tz), h, k: Math.floor(R() * 8) });
  }
  const bladeCells = new Float32Array(Math.max(1, blades.length) * 2);
  blades.forEach((b, i) => { bladeCells[i * 2] = b.k / 8; bladeCells[i * 2 + 1] = 0; });
  const bladeMesh = instancedQuads(Math.max(1, blades.length), bladeMat, bladeCells);
  blades.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
    m4.compose(v.set(b.x, b.y, b.z), q, sc.set(1.15, b.h, 1));
    bladeMesh.setMatrixAt(i, m4);
    lights.push({ x: b.x, y: b.y, z: b.z, color: NEONS[(b.k * 5 + 1) % NEONS.length], strength: 0.55, len: 0.2, width: 1.4 });
  });
  bladeMesh.count = blades.length;
  group.add(bladeMesh);

  const roofTex = roofAtlas();
  const roofMat = atlasMaterial(roofTex, 4, 2, 2.4);
  roofMat.transparent = true;
  roofMat.depthWrite = false;
  disposables.push(roofTex, roofMat);
  const roofs = [];
  for (const f of fronts) {
    if (f.L.h < 38 || R() > 0.34) continue;
    const w = Math.min(f.L.w * 0.82, 24);
    roofs.push({ x: f.fx - f.nx * 0.6, y: f.base + f.L.h + w * 0.16 + 0.8, z: f.fz - f.nz * 0.6, yaw: Math.atan2(f.nx, f.nz), w, k: Math.floor(R() * 8) });
  }
  const roofCells = new Float32Array(Math.max(1, roofs.length) * 2);
  roofs.forEach((r0, i) => { roofCells[i * 2] = (r0.k % 4) / 4; roofCells[i * 2 + 1] = 0.5 - Math.floor(r0.k / 4) / 2; });
  const roofMesh = instancedQuads(Math.max(1, roofs.length), roofMat, roofCells);
  roofs.forEach((r0, i) => {
    q.setFromAxisAngle(up, r0.yaw);
    m4.compose(v.set(r0.x, r0.y, r0.z), q, sc.set(r0.w, r0.w * 0.3125, 1));
    roofMesh.setMatrixAt(i, m4);
  });
  roofMesh.count = roofs.length;
  roofMesh.renderOrder = 2;
  group.add(roofMesh);

  const bridges = [];
  const nB = opts.bridges ?? 3;
  const deckParts = [];
  const lightParts = [];
  const screenMeshes = [];
  for (let b = 0; b < nB; b++) {
    const s = track.wrapS(track.length * (b + 0.5) / nB + 40);
    const smp = track.pointAt(s, 0, 0);
    const half = (track.widthAt ? track.widthAt(s) : 16) / 2 + 8;
    const a = track.pointAt(s, -half, 0);
    const c = track.pointAt(s, half, 0);
    const dx = c.x - a.x, dz = c.z - a.z;
    const span = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const deckY = smp.y + 7.6;
    const deck = new THREE.BoxGeometry(2.6, 0.7, span);
    deck.applyMatrix4(m4.compose(v.set(smp.x, deckY, smp.z), q.setFromAxisAngle(up, yaw), sc.set(1, 1, 1)));
    deckParts.push(deck);
    for (const sgn of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.08, 1.1, span);
      rail.applyMatrix4(m4.compose(v.set(smp.x + Math.cos(yaw) * sgn * 1.25, deckY + 0.9, smp.z - Math.sin(yaw) * sgn * 1.25), q.setFromAxisAngle(up, yaw), sc.set(1, 1, 1)));
      deckParts.push(rail);
      const end = sgn < 0 ? a : c;
      const pillar = new THREE.BoxGeometry(1.2, deckY - end.y, 1.2);
      pillar.translate(0, (deckY - end.y) / 2, 0);
      pillar.applyMatrix4(m4.compose(v.set(end.x, end.y, end.z), q.setFromAxisAngle(up, yaw), sc.set(1, 1, 1)));
      deckParts.push(pillar);
      const strip = new THREE.BoxGeometry(0.12, 0.08, span * 0.96);
      strip.applyMatrix4(m4.compose(v.set(smp.x + Math.cos(yaw) * sgn * 1.2, deckY - 0.39, smp.z - Math.sin(yaw) * sgn * 1.2), q.setFromAxisAngle(up, yaw), sc.set(1, 1, 1)));
      lightParts.push(strip);
    }
    const tex = screenTexture(300 + b * 17);
    const smat = new THREE.MeshBasicMaterial({ map: tex });
    smat.color.setScalar(1.8);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.8), smat);
    const tan = track.pointAt(track.wrapS(s - 3), 0, 0);
    const fyaw = Math.atan2(tan.x - smp.x, tan.z - smp.z);
    screen.position.set(smp.x + Math.sin(fyaw) * 1.4, deckY + 1.9, smp.z + Math.cos(fyaw) * 1.4);
    screen.rotation.y = fyaw;
    group.add(screen);
    screenMeshes.push(screen);
    disposables.push(tex, smat, screen.geometry);
    for (let k = -2; k <= 2; k++) {
      const lp = track.pointAt(s, k * (half / 3), 7.2);
      lights.push({ x: lp.x, y: lp.y, z: lp.z, color: '#9fe8ff', strength: 0.3, len: 0.2, width: 0.6 });
    }
    lights.push({ x: screen.position.x, y: screen.position.y, z: screen.position.z, color: NEONS[b % NEONS.length], strength: 0.6, len: 0.22, width: 4 });
    bridges.push({ s, deckY });
  }
  if (deckParts.length) {
    const deckGeo = mergeGeometries(deckParts);
    deckParts.forEach((g) => g.dispose());
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.7, metalness: 0.35 });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.castShadow = quality !== 'low';
    deckMesh.receiveShadow = true;
    group.add(deckMesh);
    disposables.push(deckGeo, deckMat);
    const lightGeo = mergeGeometries(lightParts);
    lightParts.forEach((g) => g.dispose());
    const lightMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });
    lightMat.color.multiplyScalar(4);
    group.add(new THREE.Mesh(lightGeo, lightMat));
    disposables.push(lightGeo, lightMat);
  }

  scene.add(group);
  return {
    group,
    lights,
    bridges,
    dispose() {
      group.removeFromParent();
      shops.dispose();
      awnings.dispose();
      bladeMesh.dispose();
      roofMesh.dispose();
      shops.geometry.dispose();
      bladeMesh.geometry.dispose();
      roofMesh.geometry.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
