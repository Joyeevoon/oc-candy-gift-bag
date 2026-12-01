// 3D stage: Blender-built candy bag + bow + candies, OC jelly standee, squish physics, glitter, card.
import * as THREE from 'three';
import { loadModels } from './models.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CANDY_BY_ID } from './data.js';
import { sfx } from './sfx.js';

const BAG_H = 2.78;
const NECK_Y = 0.835 * BAG_H * 0.94 + 0.02;
const CHAR_MAX_H = 1.86;
const MAX_ITEMS = 160;
const CANDY_SCALE = 1.5;
const MAX_GLITTER = 9000;

const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
// JS port of the Blender open-bag cross-section (half-widths along x and z)
function bagHalf(y) {
  const t = Math.min(Math.max(y / BAG_H, 0), 1);
  const a = 1.0 + 0.1 * Math.sin(Math.PI * Math.min(t / 0.8, 1)) - 0.1 * smooth01((t - 0.45) / 0.55);
  const b = 0.56 + 0.07 * Math.sin(Math.PI * Math.min(t / 0.8, 1)) - 0.06 * smooth01((t - 0.5) / 0.4);
  const rb = Math.sqrt(smooth01(t / 0.075));
  return [a * (0.8 + 0.2 * rb), b * (0.78 + 0.22 * rb)];
}

/* ------------------------------------------------------------------ shared shader bits */
function patternMaterial(base, kind, c1, c2, c3) {
  const u = { uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) }, uC3: { value: new THREE.Color(c3 || c1) } };
  base.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    const pat = kind === 'lolli'
      ? `vec2 q = vP.xy - vec2(0.0, 0.2); float r = length(q); float a = atan(q.y, q.x);
         float s = fract((a / 6.2831853) * 3.0 + r * 9.0);
         vec3 pc = s < 0.333 ? uC1 : (s < 0.666 ? uC2 : uC3);
         if (r > 0.13) pc = mix(pc, vec3(1.0), 0.15);`
      : `float a = atan(vP.z, vP.x); float s = fract((a / 6.2831853) * 4.0 + vP.y * 3.2);
         vec3 pc = mix(uC1, uC2, smoothstep(0.42, 0.5, s) * (1.0 - smoothstep(0.92, 1.0, s)));`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${pat} diffuseColor.rgb = pc; }`);
  };
  base.customProgramCacheKey = () => 'pat-' + kind;
  return base;
}

// soft inner glow on jelly candy edges (light bleeding through)
function jellyRim(m, amt = 0.35) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float jr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
      outgoingLight += diffuseColor.rgb * jr * ${amt.toFixed(2)};
      #include <opaque_fragment>`);
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => key + '-rim';
  return m;
}

/* ------------------------------------------------------------------ squash matrix */
const _n = new THREE.Vector3();
function setSquashMatrix(out, pos, q, scl, viewDir, s) {
  // M = p·I + (a-p)·n⊗n  (squash along view axis, bulge sideways)
  const a = 1 - 0.5 * s, p = 1 + 0.24 * s;
  _n.copy(viewDir);
  const k = a - p, x = _n.x, y = _n.y, z = _n.z;
  const M = new THREE.Matrix4().set(
    p + k * x * x, k * x * y, k * x * z, 0,
    k * y * x, p + k * y * y, k * y * z, 0,
    k * z * x, k * z * y, p + k * z * z, 0,
    0, 0, 0, 1);
  const R = new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(scl, scl, scl));
  out.copy(M.multiply(R));
  out.setPosition(pos);
}

/* ------------------------------------------------------------------ the stage */
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    // drawing-buffer budget (the page lowers it inside the mini-tool; slow frames lower it further, see _loop)
    this.maxDpr = 2; this.maxPx = 4.2e6; this.tier = 0;
    this.watchFps = false;   // the page turns this on once start-up work (model decode, thumbnails) is over
    MeshPhys.lite = !this.r.capabilities.isWebGL2;
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.r.toneMapping = THREE.NeutralToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;

    this.cam = new THREE.PerspectiveCamera(34, 1, 0.05, 50);
    this.cam.position.set(0, 1.95, 7.1);
    this.scene.add(new THREE.HemisphereLight('#fff8ec', '#f3d9b0', 1.1));
    const key = new THREE.DirectionalLight('#fff6e0', 1.6); key.position.set(2.5, 4, 3.5); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#ffe2f0', 0.9); rim.position.set(-3, 2.5, -3); this.scene.add(rim);

    this.pack = new THREE.Group();              // squashable root
    this.pack.matrixAutoUpdate = false;
    this.scene.add(this.pack);
    this.packS = 0; this.packV = 0; this.packTarget = 0;

    this.items = [];
    this.tie = 0; this.tieTarget = 0;
    this.bowPop = 0;
    this.clock = new THREE.Clock();
    this.ray = new THREE.Raycaster();
    this.ptr = new THREE.Vector2();
    this.press = null;
    this.drops = [];
    this.onChange = () => {};
    this.autoSpin = false;

    this._bindPointer();
    this.controls = new OrbitControls(this.cam, canvas);
    this.controls.target.set(0, 1.68, 0);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 12;
    this.controls.minPolarAngle = Math.PI * 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.78;
    this.controls.autoRotateSpeed = 2.2;
    this.controls.update();

    this._resize();
    addEventListener('resize', () => this._resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onLost && this.onLost(); }, false);
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.onRestored && this.onRestored(); }, false);
    this._glitterInit();
  }

  async load(base = 'assets/', onProgress = () => {}) {
    const { bag, candy } = await loadModels(base, onProgress);
    onProgress(1);
    this.lib = {};
    candy.scene.traverse((o) => { if (o.isMesh) this.lib[o.name] = o; });
    let bagMesh, bow, band;
    bag.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'Bag') bagMesh = o; else if (o.name === 'Bow') bow = o; else if (o.name === 'TieBand') band = o;
    });
    this._makeBag(bagMesh);
    this._makeBow(bow, band);
    this.card = null;
    this._loop();
  }

  /* ---------------------------------------------------------------- bag */
  _makeBag(src) {
    const geo = src.geometry;
    geo.computeVertexNormals();
    this.bagU = { uA: { value: new THREE.Color('#FFEFA8') }, uB: { value: new THREE.Color('#FFEFA8') }, uH: { value: BAG_H } };
    const mk = (side) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: '#ffffff', transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0,
        clearcoat: 0.5, clearcoatRoughness: 0.05, side, depthWrite: false, envMapIntensity: 0.7,
        specularIntensity: 0.55, iridescence: 0.2, iridescenceIOR: 1.3,
      });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.bagU);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLY; varying float vLX;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvLY = transformed.y; vLX = transformed.x;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vLY; varying float vLX; uniform vec3 uA; uniform vec3 uB; uniform float uH;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb = mix(uA, uB, smoothstep(0.05, uH * 0.92, vLY));`)
          .replace('#include <opaque_fragment>', `
            float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.6);
            float crinkle = 0.5 + 0.5 * sin(vLX * 23.0 + vLY * 3.0) * sin(vLY * 7.0 + vLX * 5.0);
            // high-clarity film: almost nothing face-on, a thin tinted rim at grazing angles
            diffuseColor.a = clamp(diffuseColor.a + pow(fr, 1.3) * 0.4 + crinkle * 0.012, 0.0, 0.6);
            outgoingLight += fr * 0.12 * vec3(1.0) + diffuseColor.rgb * (0.1 + fr * 0.2);
            #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => 'bag-' + side;
      return m;
    };
    this.bagBack = new THREE.Mesh(geo, mk(THREE.BackSide));
    this.bagFront = new THREE.Mesh(geo, mk(THREE.FrontSide));
    for (const b of [this.bagBack, this.bagFront]) {
      b.morphTargetInfluences = [0];
      b.morphTargetDictionary = src.morphTargetDictionary;
    }
    this.bagBack.renderOrder = 1; this.bagFront.renderOrder = 3;
    this.bagFront.name = 'bag';
    this.pack.add(this.bagBack, this.bagFront);
  }

  setBagColor(a, b = a) {
    this.bagU.uA.value.set(a); this.bagU.uB.value.set(b);
  }

  /* ---------------------------------------------------------------- bow */
  _makeBow(bow, band) {
    this.bowMat = new THREE.MeshPhysicalMaterial({ color: '#F5D77A', roughness: 0.38, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.35, clearcoat: 0.4, side: THREE.DoubleSide });
    this.bow = new THREE.Group();
    const bm = new THREE.Mesh(bow.geometry, this.bowMat);
    const bd = new THREE.Mesh(band.geometry, this.bowMat);
    bm.position.set(0, 0, 0.06);
    this.bow.add(bm, bd);
    this.bow.position.set(0, NECK_Y, 0);
    this.bow.scale.setScalar(0.001);
    this.bow.visible = false;
    this.pack.add(this.bow);
  }
  setBowColor(c) { this.bowMat.color.set(c); }

  seal(on) {
    this.tieTarget = on ? 1 : 0;
    if (on) sfx.seal(); else sfx.unseal();
  }
  get sealed() { return this.tieTarget === 1; }

  /* ---------------------------------------------------------------- OC standee */
  setCharacter(img) {
    if (this.char) { this.pack.remove(this.char); this.char.geometry.dispose(); this.char.material.map?.dispose(); this.char.material.dispose(); }
    const s = Math.min(1.4 / img.width, CHAR_MAX_H / img.height);   // wide hats / wings still clear the bag walls
    const W = img.width * s, H = img.height * s;
    const built = puffy(img, W, H);
    this.charU = { uSq: { value: 0 }, uP: { value: new THREE.Vector2() }, uWob: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector2(0.05, H) } };
    const tex = new THREE.CanvasTexture(this.r.capabilities.isWebGL2 ? img : potCanvas(img)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    const mat = new THREE.MeshPhysicalMaterial({
      // no lighting on the character at all: it shows exactly the art's own colours, front and back alike
      map: tex, color: new THREE.Color(0, 0, 0), alphaTest: 0.45, roughness: 1, metalness: 0, specularIntensity: 0, envMapIntensity: 0,
      emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1, side: THREE.DoubleSide, toneMapped: false,
    });
    const U = this.charU;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        uniform float uSq; uniform vec2 uP; uniform vec3 uWob; uniform vec2 uBox;
        vec3 jelly(vec3 p){
          float t = clamp((p.y - uBox.x) / uBox.y, 0.0, 1.0);
          vec2 d = p.xy - uP; float f = exp(-dot(d,d) / 0.18);
          p.z *= 1.0 - 0.6 * uSq * (0.4 + 0.6 * f);
          p.xy += d * 0.28 * uSq * (0.35 + 0.65 * f);
          p.y = uBox.x + (p.y - uBox.x) * (1.0 - 0.1 * uSq);
          p.x *= 1.0 + 0.08 * uSq;
          p.x += uWob.x * t * t; p.y += uWob.y * t * t; p.z += uWob.z * t * t;
          return p;
        }`)
        .replace('#include <begin_vertex>', 'vec3 transformed = jelly(position);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float jr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
        outgoingLight += diffuseColor.rgb * jr * 0.5;
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'oc-jelly';
    const m = new THREE.Mesh(built.geo, mat);
    m.position.set(0, 0.05 + H / 2, 0);
    m.name = 'oc';
    this.char = m;
    this.charInfo = { W, H, y0: 0.05, mask: built.mask, mw: built.mw, mh: built.mh };
    U.uBox.value.set(-H / 2, H);
    this.pack.add(m);
    this.charSq = 0; this.charSqV = 0; this.charWob = new THREE.Vector3(); this.charWobV = new THREE.Vector3();
    this.items.forEach((it) => (it.sleep = 0));
  }

  _charOcc(x, y) {
    const c = this.charInfo; if (!c) return 0;
    const u = x / c.W + 0.5, v = (y - c.y0) / c.H;
    if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
    const ix = Math.min(c.mw - 1, Math.floor(u * c.mw)), iy = Math.min(c.mh - 1, Math.floor((1 - v) * c.mh));
    return c.mask[iy * c.mw + ix];
  }

  /* ---------------------------------------------------------------- candies */
  _makeItemObject(def) {
    const L = this.lib, g = new THREE.Group();
    const add = (name, mat, offset) => {
      const m = new THREE.Mesh(L[name].geometry, mat);
      if (offset) m.position.copy(offset);
      g.add(m); return m;
    };
    const col = def.color || '#ffffff';
    switch (def.mesh) {
      case 'StrawDark': case 'StrawMatcha': case 'StrawWhite':
        add(def.mesh, jellyRim(new MeshPhys({ vertexColors: true, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.4 }), 0.25));
        break;
      case 'GummyBear':
        add('GummyBear', jellyRim(new MeshPhys({ color: col, roughness: 0.14, transmission: 0.62, thickness: 0.16, ior: 1.38, attenuationColor: new THREE.Color(col), attenuationDistance: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, emissive: col, emissiveIntensity: 0.12 }), 0.5));
        break;
      case 'Wrap':
        add('WrapCore', jellyRim(new MeshPhys({ color: col, roughness: 0.1, transmission: 0.4, thickness: 0.1, clearcoat: 1, emissive: col, emissiveIntensity: 0.1 }), 0.4));
        add('WrapFoil', new MeshPhys({ color: new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.55), transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.15, iridescence: 0.8, side: THREE.DoubleSide, depthWrite: false }));
        break;
      case 'HardDrop':
        add('HardDrop', jellyRim(new MeshPhys({ color: col, roughness: 0.04, transmission: 0.82, thickness: 0.12, ior: 1.5, attenuationColor: new THREE.Color(col), attenuationDistance: 0.12, clearcoat: 1, emissive: col, emissiveIntensity: 0.08 }), 0.6));
        break;
      case 'Boba':
        add('Boba', jellyRim(new MeshPhys({ color: col, roughness: 0.05, transmission: 0.55, thickness: 0.09, ior: 1.33, clearcoat: 1, emissive: col, emissiveIntensity: 0.18 }), 0.6));
        break;
      case 'Marshmallow':
        add('Marshmallow', patternMaterial(new MeshPhys({ roughness: 0.85, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.6 }), 'marsh', def.color, def.color2));
        break;
      case 'Lolli': {
        const off = new THREE.Vector3(0, -0.2, 0);
        add('LolliHead', jellyRim(patternMaterial(new MeshPhys({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }), 'lolli', def.color, def.color2, def.color3), 0.3), off);
        add('LolliStick', new MeshPhys({ color: '#fffdf6', roughness: 0.6 }), off);
        break;
      }
      case 'ChocHeart': case 'ChocBar': case 'ChocTruffle':
        add(def.mesh, jellyRim(new MeshPhys({ color: col, roughness: def.mesh === 'ChocTruffle' ? 0.6 : 0.3, clearcoat: def.mesh === 'ChocTruffle' ? 0.2 : 0.7, sheen: def.mesh === 'ChocTruffle' ? 0 : 0.3 }), 0.15));
        break;
      case 'Star':
        add('Star', jellyRim(new MeshPhys({ color: col, metalness: def.metal, roughness: 0.22, clearcoat: 1, iridescence: def.holo ? 1 : 0.2, iridescenceIOR: 1.6, emissive: col, emissiveIntensity: 0.12 }), 0.3));
        break;
    }
    g.matrixAutoUpdate = false;
    g.traverse((m) => { if (m.isMesh) m.userData.pick = true; });
    return g;
  }

  addCandy(id, saved) {
    const def = CANDY_BY_ID[id]; if (!def || def.glitter) return null;
    if (this.items.length >= MAX_ITEMS) return null;
    const obj = this._makeItemObject(def);
    const front = Math.random() < 0.62;
    const it = {
      id, def, obj, r: def.r * CANDY_SCALE, s: 0, sv: 0, held: false, sleep: 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), av: new THREE.Vector3(),
      scl: def.mesh === 'Lolli' ? 1.15 : CANDY_SCALE,
    };
    if (def.mesh === 'Lolli') it.r = 0.15 * 1.15;
    if (saved) {
      it.pos.set(saved.p[0], saved.p[1], saved.p[2]); it.q.set(saved.q[0], saved.q[1], saved.q[2], saved.q[3]); it.sleep = 999;
    } else {
      const [a, b] = bagHalf(1.8);
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = front ? side * (0.2 + Math.random() * (a - 0.5)) : (Math.random() - 0.5) * (a - 0.3) * 1.6;
      it.pos.set(x, 2.25 + Math.random() * 0.2, (front ? 1 : -1) * (0.22 + Math.random() * (b - 0.34)));
      it.vel.set((Math.random() - 0.5) * 0.4, -0.5, 0);
      if (def.mesh === 'Lolli') {   // lollipops stand stick-down in the pile
        it.q.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.0));
        it.pos.x = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.3);
      } else {
        it.q.setFromEuler(new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
        it.av.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5);
      }
      it.s = -0.5; it.sv = 0;   // spawn as a stretched drop that wobbles in
      sfx.drop();
    }
    obj.traverse((m) => (m.userData.item = it));
    this.pack.add(obj);
    this.items.push(it);
    this.onChange();
    return it;
  }

  removeLast(id) {
    for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i].id === id) { this._kill(this.items[i]); this.onChange(); return true; }
    return false;
  }
  clearCandy() { [...this.items].forEach((it) => this._kill(it)); this.glitter.count = 0; this.glitterKinds = {}; this._glitterFlush(); this.onChange(); }
  _kill(it) {
    this.pack.remove(it.obj);
    it.obj.traverse((m) => { if (m.isMesh) m.material.dispose(); });
    this.items.splice(this.items.indexOf(it), 1);
    for (const o of this.items) o.sleep = 0;
  }
  counts() {
    const c = {};
    for (const it of this.items) c[it.id] = (c[it.id] || 0) + 1;
    for (const k in this.glitterKinds) c[k] = this.glitterKinds[k];
    return c;
  }
  serializeItems() {
    return this.items.map((it) => ({ id: it.id, p: it.pos.toArray().map((v) => +v.toFixed(4)), q: it.q.toArray().map((v) => +v.toFixed(4)) }));
  }

  _physics(dt) {
    const items = this.items, n = items.length;
    const grav = 4.2;
    for (const it of items) {
      if (it.sleep > 60 || it.held) continue;
      it.vel.y -= grav * dt;
      it.vel.multiplyScalar(Math.pow(0.4, dt));
      it.pos.addScaledVector(it.vel, dt);
      // spin
      const w = it.av.length();
      if (w > 1e-3) { const dq = new THREE.Quaternion().setFromAxisAngle(_n.copy(it.av).divideScalar(w), w * dt); it.q.premultiply(dq); }
      it.av.multiplyScalar(Math.pow(0.25, dt));
    }
    // pair collisions
    for (let i = 0; i < n; i++) {
      const A = items[i];
      for (let j = i + 1; j < n; j++) {
        const B = items[j];
        const dx = B.pos.x - A.pos.x, dy = B.pos.y - A.pos.y, dz = B.pos.z - A.pos.z;
        const rr = (A.r + B.r) * 0.92, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), push = (rr - d) / d;
        const aS = A.sleep > 60 || A.held, bS = B.sleep > 60 || B.held;
        if (aS && bS) continue;
        const wa = aS ? 0 : bS ? 1 : 0.5, wb = bS ? 0 : aS ? 1 : 0.5;
        A.pos.x -= dx * push * wa; A.pos.y -= dy * push * wa; A.pos.z -= dz * push * wa;
        B.pos.x += dx * push * wb; B.pos.y += dy * push * wb; B.pos.z += dz * push * wb;
        if (!aS) { A.vel.multiplyScalar(0.9); A.av.multiplyScalar(0.85); }
        if (!bS) { B.vel.multiplyScalar(0.9); B.av.multiplyScalar(0.85); }
      }
    }
    // bag + character + floor
    for (const it of items) {
      if (it.sleep > 60 || it.held) { continue; }
      const r = it.r, p = it.pos;
      if (p.y < r * 0.8 + 0.03) { p.y = r * 0.8 + 0.03; if (it.vel.y < 0) it.vel.y *= -0.15; it.vel.x *= 0.7; it.vel.z *= 0.7; it.av.multiplyScalar(0.6); }
      const yy = Math.min(p.y, 1.9);
      const [ha, hb] = bagHalf(yy);
      const A = Math.max(ha - r - 0.07, 0.05), B = Math.max(hb - r - 0.06, 0.05);
      const e = 2.7;
      const f = Math.pow(Math.abs(p.x) / A, e) + Math.pow(Math.abs(p.z) / B, e);
      if (f > 1) { const k = Math.pow(f, -1 / e); p.x *= k; p.z *= k; it.vel.x *= 0.5; it.vel.z *= 0.5; }
      if (this.cardBox) {
        const c = this.cardBox;
        if (Math.abs(p.x - c.x) < c.hw + r * 0.6 && p.y < c.y + c.hh + r * 0.3) {
          if (c.front && p.z > c.z - 0.035 - r) { p.z = c.z - 0.035 - r; it.vel.z = Math.min(0, it.vel.z); }
          if (!c.front && p.z < c.z + 0.035 + r) { p.z = c.z + 0.035 + r; it.vel.z = Math.max(0, it.vel.z); }
        }
      }
      if (this.charInfo) {
        const zf = 0.15 + r * 0.9, zb = 0.13 + r * 0.9;
        if (p.z < zf && p.z > -zb) {
          const occ = Math.max(this._charOcc(p.x, p.y), this._charOcc(p.x - r * 0.6, p.y), this._charOcc(p.x + r * 0.6, p.y), this._charOcc(p.x, p.y - r * 0.6));
          if (occ) { if (p.z >= -0.01) p.z += Math.min(0.03, zf - p.z); else p.z -= Math.min(0.03, p.z + zb); it.vel.z *= 0.5; }
        }
      }
      if (it.vel.lengthSq() < 0.0016 && p.y < 2.0) it.sleep++; else it.sleep = 0;
    }
  }

  /* ---------------------------------------------------------------- glitter */
  _glitterInit() {
    const g = new THREE.BufferGeometry();
    this.gPos = new Float32Array(MAX_GLITTER * 3);
    this.gCol = new Float32Array(MAX_GLITTER * 3);
    this.gAux = new Float32Array(MAX_GLITTER * 2); // phase, size
    this.gVel = new Float32Array(MAX_GLITTER);
    this.gRest = new Float32Array(MAX_GLITTER);
    g.setAttribute('position', new THREE.BufferAttribute(this.gPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.gCol, 3));
    g.setAttribute('aux', new THREE.BufferAttribute(this.gAux, 2));
    g.setDrawRange(0, 0);
    this.gU = { uTime: { value: 0 }, uPx: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.gU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      vertexShader: `attribute vec2 aux; varying vec3 vC; varying float vT; uniform float uTime; uniform float uPx;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          float tw = 0.5 + 0.5 * sin(uTime * (2.0 + aux.x * 3.0) + aux.x * 40.0); vT = tw;
          gl_PointSize = aux.y * uPx * (0.45 + 0.9 * tw) * (6.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vT;
        void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q);
          float core = smoothstep(0.55, 0.0, r);
          float cross = (smoothstep(0.14, 0.0, abs(q.x)) + smoothstep(0.14, 0.0, abs(q.y))) * smoothstep(1.0, 0.1, r) * vT;
          float a = clamp(core + cross * 0.9, 0.0, 1.0); if (a < 0.02) discard;
          gl_FragColor = vec4(mix(vC, vec3(1.0), core * 0.5) * a * (0.6 + 0.8 * vT), a); }`,
    });
    this.glitter = new THREE.Points(g, m);
    this.glitter.renderOrder = 2;
    this.glitter.frustumCulled = false;
    this.glitter.count = 0;
    this.glitterKinds = {};
    this.pack.add(this.glitter);
  }
  addGlitter(id, settled = false, pinch = 1) {
    const def = CANDY_BY_ID[id]; if (!def) return;
    const cols = def.colors.map((c) => new THREE.Color(c));
    const N = 420 * pinch;
    for (let k = 0; k < N && this.glitter.count < MAX_GLITTER; k++) {
      const i = this.glitter.count++;
      const wall = Math.random() < 0.38;
      const ry = wall ? 0.08 + Math.random() * 1.6 : 0.03 + Math.pow(Math.random(), 1.6) * 0.42;
      const [a, b] = bagHalf(ry);
      const th = Math.random() * Math.PI * 2;
      const rad = wall ? 0.96 : Math.sqrt(Math.random()) * 0.9;
      const x = Math.cos(th) * (a - 0.06) * rad, z = Math.sin(th) * (b - 0.06) * rad;
      this.gPos[i * 3] = x; this.gPos[i * 3 + 2] = z;
      this.gPos[i * 3 + 1] = settled ? ry : 2.3 + Math.random() * 0.5;
      this.gRest[i] = ry; this.gVel[i] = -Math.random() * 0.5;
      const c = cols[(Math.random() * cols.length) | 0];
      this.gCol[i * 3] = c.r; this.gCol[i * 3 + 1] = c.g; this.gCol[i * 3 + 2] = c.b;
      this.gAux[i * 2] = Math.random(); this.gAux[i * 2 + 1] = 4 + Math.random() * 9;
    }
    this.glitterKinds[id] = (this.glitterKinds[id] || 0) + pinch;
    this._glitterFlush();
    if (!settled) sfx.sparkle();
    this.onChange();
  }
  removeGlitter(id) {
    if (!this.glitterKinds[id]) return;
    const kinds = { ...this.glitterKinds }; kinds[id]--; if (!kinds[id]) delete kinds[id];
    this.glitter.count = 0; this.glitterKinds = {};
    for (const k in kinds) this.addGlitter(k, true, kinds[k]);
    this._glitterFlush(); this.onChange();
  }
  _glitterFlush() {
    const g = this.glitter.geometry;
    g.setDrawRange(0, this.glitter.count);
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.aux.needsUpdate = true;
  }
  _glitterStep(dt) {
    let moved = false;
    for (let i = 0; i < this.glitter.count; i++) {
      const y = this.gPos[i * 3 + 1], r = this.gRest[i];
      if (y > r) {
        this.gVel[i] -= 2.2 * dt; this.gVel[i] *= 0.97;
        this.gPos[i * 3 + 1] = Math.max(r, y + this.gVel[i] * dt);
        this.gPos[i * 3] += Math.sin(y * 9 + i) * 0.002;
        moved = true;
      }
    }
    if (moved) this.glitter.geometry.attributes.position.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- card */
  setCard(canvas, side = 'right') {
    if (!canvas) { if (this.card) { this.pack.remove(this.card); this.card = null; this.cardBox = null; } return; }
    if (!this.card) {
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      tex.flipY = false;   // glTF UVs are top-down: keeps the handwriting upright
      const m = new THREE.Mesh(this.lib.Card.geometry, new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.75, sheen: 0.3, clearcoat: 0.15 }));
      m.name = 'card';
      this.card = m; this.pack.add(m);
    } else {
      this.card.material.map.image = canvas; this.card.material.map.needsUpdate = true;
    }
    const S = 1.12, y = 0.31;
    const [, b] = bagHalf(y + 0.1);
    // always stands upright at the front, text facing the viewer
    const sx = side === 'left' ? -1 : 1;
    this.card.position.set(0.4 * sx, y, b - 0.13);
    this.card.rotation.set(-0.08, -0.16 * sx, 0.04 * sx);
    this.card.scale.setScalar(S);
    this.cardBox = { x: this.card.position.x, y: this.card.position.y, z: this.card.position.z, hw: 0.31 * S, hh: 0.22 * S, front: true };
    this.items.forEach((it) => (it.sleep = 0));
  }

  /* ---------------------------------------------------------------- pointer: squish vs orbit */
  _bindPointer() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const hit = this._pick(e);
      if (!hit) return;
      this.controls.enabled = false;
      try { c.setPointerCapture(e.pointerId); } catch {}
      this.press = { ...hit, id: e.pointerId, t: 0 };
      this.autoSpinHold = this.controls.autoRotate; this.controls.autoRotate = false;
      if (hit.kind === 'item') { hit.it.held = false; hit.it.sleep = 0; if (!hit.it.def.pop) sfx.squish(); }
      else if (hit.kind === 'char') { this.charU.uP.value.set(hit.local.x, hit.local.y); sfx.squish(0.7); }
      else sfx.squish(0.55);
      this._nudge(hit.point, 0.35);
    }, { capture: true });
    const up = (e) => {
      if (!this.press || this.press.id !== e.pointerId) return;
      const p = this.press; this.press = null;
      this.controls.enabled = true;
      this.controls.autoRotate = this.autoSpinHold;
      if (p.kind === 'item' && p.it.def.pop && this.items.includes(p.it)) this._pop(p.it);
      else if (p.kind === 'char') { this.charWobV.set((Math.random() - 0.5) * 2.4, 0.6, (Math.random() - 0.5) * 1.5); sfx.boing(); this.onCharTap && this.onCharTap(p.t); }
      else sfx.boing(0.8);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }
  _pick(e) {
    const rc = this.canvas.getBoundingClientRect();
    this.ptr.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.cam);
    const targets = [];
    this.items.forEach((it) => it.obj.traverse((m) => m.isMesh && targets.push(m)));
    if (this.char) targets.push(this.char);
    if (this.card) targets.push(this.card);
    const h = this.ray.intersectObjects(targets, false)[0];
    if (h) {
      if (h.object === this.char) return { kind: 'char', point: h.point, local: this.char.worldToLocal(h.point.clone()) };
      if (h.object === this.card) return { kind: 'pack', point: h.point };
      return { kind: 'item', it: h.object.userData.item, point: h.point };
    }
    const hb = this.ray.intersectObject(this.bagFront, false)[0];
    if (hb) return { kind: 'pack', point: hb.point };
    return null;
  }
  _nudge(p, rad) {
    for (const it of this.items) {
      const d = it.pos.distanceTo(p);
      if (d < rad) { it.sv += (1 - d / rad) * 3; it.sleep = 0; }
    }
  }
  _pop(it) {
    if (this.onBeforePop) this.onBeforePop(it);
    sfx.pop();
    const col = new THREE.Color(it.def.color);
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true });
    for (let k = 0; k < 16; k++) {
      const m = new THREE.Mesh(this._dropGeo ||= new THREE.SphereGeometry(0.014, 8, 6), mat);
      m.position.copy(it.pos);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(0.6 + Math.random() * 0.9);
      this.pack.add(m);
      this.drops.push({ m, v, life: 0.7 + Math.random() * 0.3, t: 0 });
    }
    // a juicy splat ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.01, 0.05, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.copy(it.pos); ring.lookAt(this.cam.position);
    this.pack.add(ring);
    this.drops.push({ m: ring, ring: true, life: 0.45, t: 0 });
    this._kill(it);
    this.onChange();
  }

  /* ---------------------------------------------------------------- loop */
  _resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    let d = Math.min(devicePixelRatio || 1, this.maxDpr);
    while (d > 0.75 && w * h * d * d > this.maxPx) d -= 0.05;
    this.r.setPixelRatio(d);
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.fov = w / h < 0.75 ? 40 : 34;
    this._fit(w, h);
    this.cam.updateProjectionMatrix();
    this.gU && (this.gU.uPx.value = this.r.getPixelRatio() * Math.min(h, 900) / 600);
  }
  // Fit the whole bag (bow included) into the free area of the stage:
  // below the title, above the bottom hint, left of the right-hand rail. Nothing is hidden.
  _fit(w, h, reposition = true) {
    const t = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    const ins = this.insets ? this.insets() : {};
    const x0 = 70, x1 = w - 70;                      // symmetric margins: centred, and clear of the icon rail
    const y0 = ins.top != null ? ins.top : Math.min(170, h * 0.3); // just under the real title
    const y1 = h - 46;                               // just above the hint
    const BW = 2.5, BH = 3.2, CY = 1.6;              // bag footprint in world units (gathered top ≈ 2.95)
    const dist = Math.max(BH * h / (2 * t * (y1 - y0)), BW * h / (2 * t * (x1 - x0)));
    const d = THREE.MathUtils.clamp(dist, 3.2, 12);
    this.controls.target.set(0, CY, 0);
    if (reposition) {
      const dir = this.cam.position.clone().sub(this.controls.target).normalize();
      this.cam.position.copy(this.controls.target).addScaledVector(dir, d);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    // move the bag's centre from the screen centre to the middle of the free area
    this.cam.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    this.controls.update();
  }
  refit() { this._fit(this.canvas.clientWidth, this.canvas.clientHeight, true); }
  // screen position of the character's head (for the speech bubble)
  headScreen() {
    if (!this.char) return null;
    const p = new THREE.Vector3(0, this.charInfo.y0 + this.charInfo.H * 0.86, 0).applyMatrix4(this.pack.matrixWorld).project(this.cam);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h };
  }
  setAutoSpin(on) { this.controls.autoRotate = on; }
  resetView() {
    this.cam.position.set(0, 1.9, 6);
    this._fit(this.canvas.clientWidth, this.canvas.clientHeight, true);
  }

  _loop() {
    let raf = 0, acc = 0, frames = 0, slow = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (this.lost) return;
      const raw = this.clock.getDelta();
      this.update(Math.min(raw, 1 / 30));
      this.controls.update();
      this.r.render(this.scene, this.cam);
      // frames running slow for a few seconds in a row → lower the resolution once (≈ 1 MP at DPR 1)
      if (!this.watchFps) { acc = 0; frames = 0; return; }
      acc += raw; frames++;
      if (acc > 2) {
        const fps = frames / acc; acc = 0; frames = 0;
        slow = fps < 22 ? slow + 1 : 0;
        if (slow >= 3 && this.tier < 2) {
          this.tier++; slow = 0;
          if (this.tier === 1) { this.maxDpr = Math.min(this.maxDpr, 1.5); this.maxPx = Math.min(this.maxPx, 1.5e6); } else { this.maxDpr = 1; this.maxPx = 1e6; }
          this._resize();
        }
      }
    };
    // nothing runs while the page is hidden; the clock restarts cleanly when it comes back
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(raf); raf = 0;
      if (!document.hidden) { this.clock.getDelta(); acc = 0; frames = 0; raf = requestAnimationFrame(tick); }
    });
    tick();
  }
  // advance the simulation without rendering (used to settle restored / test scenes)
  simulate(sec) { for (let k = 0; k < sec * 60; k++) this.update(1 / 60); }

  update(dt) {
    {
      this.simT = (this.simT || 0) + dt;
      const t = this.simT;
      this.gU.uTime.value = t;
      if (this.press) this.press.t += dt;

      // tie / untie
      const tSpeed = 0.9;
      this.tie += Math.sign(this.tieTarget - this.tie) * Math.min(Math.abs(this.tieTarget - this.tie), dt * tSpeed);
      const te = this.tie < 0.5 ? 4 * this.tie ** 3 : 1 - Math.pow(-2 * this.tie + 2, 3) / 2;
      this.bagBack.morphTargetInfluences[0] = this.bagFront.morphTargetInfluences[0] = te;
      const bowTarget = this.tieTarget === 1 && this.tie > 0.96 ? 1 : 0;
      this.bowPopV = (this.bowPopV || 0) + ((bowTarget - this.bowPop) * 260 - (this.bowPopV || 0) * 14) * dt;
      this.bowPop = Math.max(0, this.bowPop + this.bowPopV * dt);
      this.bow.visible = this.bowPop > 0.01;
      this.bow.scale.setScalar(Math.max(0.001, this.bowPop * 1.25));
      this.bow.rotation.z = Math.sin(t * 1.4) * 0.03;

      // physics
      const sub = 2;
      for (let k = 0; k < sub; k++) this._physics(dt / sub);
      this._glitterStep(dt);

      // squash springs (items)
      const view = new THREE.Vector3();
      for (const it of this.items) {
        const target = this.press && this.press.kind === 'item' && this.press.it === it ? Math.min(1, 0.55 + this.press.t * 1.5) : 0;
        it.sv += ((target - it.s) * 220 - it.sv * 9) * dt;
        it.s += it.sv * dt;
        if (it.def.pop && it.s > 0.92 && this.press?.it === it) { this.press = null; this.controls.enabled = true; this._pop(it); continue; }
        view.copy(this.cam.position).sub(it.pos).normalize();
        setSquashMatrix(it.obj.matrix, it.pos, it.q, it.scl, view, THREE.MathUtils.clamp(it.s, -0.7, 1.1));
        it.obj.matrixWorldNeedsUpdate = true;
      }
      // character
      if (this.char) {
        const target = this.press && this.press.kind === 'char' ? Math.min(1, 0.5 + this.press.t * 1.2) : 0;
        this.charSqV += ((target - this.charSq) * 160 - this.charSqV * 8) * dt;
        this.charSq += this.charSqV * dt;
        this.charWobV.addScaledVector(this.charWob, -140 * dt).multiplyScalar(Math.pow(0.02, dt));
        this.charWob.addScaledVector(this.charWobV, dt);
        this.charU.uSq.value = this.charSq;
        this.charU.uWob.value.set(this.charWob.x * 0.08 + Math.sin(t * 1.3) * 0.006, this.charWob.y * 0.04, this.charWob.z * 0.06);
      }
      // whole pack
      const pt = this.press && this.press.kind === 'pack' ? Math.min(0.55, 0.3 + this.press.t) : 0;
      this.packV += ((pt - this.packS) * 120 - this.packV * 7) * dt;
      this.packS += this.packV * dt;
      view.copy(this.cam.position).sub(this.controls.target).normalize();
      const pivot = new THREE.Vector3(0, 0, 0);
      setSquashMatrix(this.pack.matrix, pivot, new THREE.Quaternion(), 1, view, this.packS * 0.35);
      // keep the bottom planted
      this.pack.matrix.elements[13] = 0;
      this.pack.matrixWorldNeedsUpdate = true;

      // juice droplets
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i]; d.t += dt;
        if (d.ring) { d.m.scale.setScalar(1 + d.t * 9); d.m.material.opacity = 0.7 * (1 - d.t / d.life); }
        else { d.v.y -= 3 * dt; d.m.position.addScaledVector(d.v, dt); d.m.scale.setScalar(Math.max(0.01, 1 - d.t / d.life)); }
        if (d.t >= d.life) { this.pack.remove(d.m); if (d.ring) { d.m.geometry.dispose(); d.m.material.dispose(); } this.drops.splice(i, 1); }
      }
    }
  }

  snapshot() {
    this.r.render(this.scene, this.cam);
    return this.r.domElement.toDataURL('image/png');
  }
  // one high-resolution frame for the photo (about 1080 px wide, ≤ maxPx), then back to the live size
  snapshotHD(targetW = 1080, maxPx = 2e6) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, old = this.r.getPixelRatio();
    let d = Math.max(old, targetW / w);
    while (d > old && w * h * d * d > maxPx) d *= 0.96;
    const up = d > old + 0.01;
    const px = this.gU ? this.gU.uPx.value : 0;
    if (up) { this.r.setPixelRatio(d); this.r.setSize(w, h, false); if (this.gU) this.gU.uPx.value = px * d / old; }
    this.r.render(this.scene, this.cam);
    const c = this.r.domElement;
    const out = { url: c.toDataURL('image/png'), width: c.width, height: c.height };
    if (up) { this.r.setPixelRatio(old); this.r.setSize(w, h, false); if (this.gU) this.gU.uPx.value = px; this.r.render(this.scene, this.cam); }
    return out;
  }

  // vertical centre of what you see of the package, as a 0..1 fraction of the canvas height from the top:
  // from the top of the bow (or the open mouth when untied) down to the bottom of the bag.
  // measured from the real mesh vertices, so bounding-box corners near the camera don't skew it
  bagCentreFrac() {
    this.cam.updateMatrixWorld();
    this.scene.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    // NDC: +1 is the top of the screen, -1 the bottom
    const span = (meshes) => {
      let lo = Infinity, hi = -Infinity;
      for (const mesh of meshes) {
        const pos = mesh.geometry.attributes.position, m = mesh.matrixWorld;
        for (let k = 0; k < pos.count; k++) {
          v.fromBufferAttribute(pos, k).applyMatrix4(m).project(this.cam);
          lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
        }
      }
      return [lo, hi];
    };
    const bowTied = this.bow && this.bow.visible && this.bow.scale.x > 0.5;
    const bowMeshes = []; if (bowTied) this.bow.traverse((o) => o.isMesh && bowMeshes.push(o));
    const ndcTop = bowTied ? span(bowMeshes)[1] : span([this.bagFront])[1];
    const ndcBottom = span([this.bagFront])[0];
    return (1 - (ndcTop + ndcBottom) / 2) / 2;
  }
}

// Jelly candy material. Real transmission needs WebGL2; on a WebGL1-only device the same candy is drawn
// as a glossy translucent jelly instead (no refraction pass), so it never fails to compile.
class MeshPhys extends THREE.MeshPhysicalMaterial {
  constructor(p) {
    if (MeshPhys.lite && p && p.transmission) {
      const t = p.transmission;
      p = Object.assign({}, p, { transmission: 0, transparent: true, opacity: 1 - t * 0.42 });
      delete p.thickness; delete p.attenuationColor; delete p.attenuationDistance;
    }
    super(p);
  }
}
MeshPhys.lite = false;

/* ------------------------------------------------------------------ puffy standee geometry */
// WebGL1 shrinks non-power-of-two textures to the smaller power of two; give it the larger one instead (≤ 2048)
function potCanvas(img) {
  const p = (v) => Math.min(2048, Math.pow(2, Math.ceil(Math.log2(v))));
  const w = p(img.width), h = p(img.height);
  if (w === img.width && h === img.height) return img;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c;
}
function puffy(src, W, H) {
  const iw = src.width, ih = src.height;
  const mh = 160, mw = Math.max(8, Math.round(mh * iw / ih));
  const mc = document.createElement('canvas'); mc.width = mw; mc.height = mh;
  const mx = mc.getContext('2d', { willReadFrequently: true });
  mx.drawImage(src, 0, 0, mw, mh);
  const px = mx.getImageData(0, 0, mw, mh).data;
  const mask = new Uint8Array(mw * mh);
  for (let i = 0; i < mw * mh; i++) mask[i] = px[i * 4 + 3] > 100 ? 1 : 0;
  const d = new Float32Array(mw * mh);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 1e6 : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= mw || y >= mh) ? 0 : d[y * mw + x];
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const i = y * mw + x; if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414); }
  for (let y = mh - 1; y >= 0; y--) for (let x = mw - 1; x >= 0; x--) { const i = y * mw + x; if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414); }
  let maxD = 1; for (const v of d) if (v > maxD) maxD = v;
  const Dr = Math.max(maxD * 0.6, 3);
  let hf = new Float32Array(mw * mh);
  for (let i = 0; i < hf.length; i++) { const t = Math.min(d[i] / Dr, 1); hf[i] = mask[i] ? Math.sqrt(1 - (1 - t) * (1 - t)) : 0; }
  for (let pass = 0; pass < 3; pass++) {
    const o = new Float32Array(hf.length);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      let s = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const xx = x + k, yy = y + j; n++; if (xx >= 0 && yy >= 0 && xx < mw && yy < mh) s += hf[yy * mw + xx]; }
      o[y * mw + x] = mask[y * mw + x] ? s / n : 0;
    }
    hf = o;
  }
  const cov = new Uint8Array(mw * mh);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    let c = 0;
    for (let j = -2; j <= 2 && !c; j++) for (let k = -2; k <= 2; k++) { const xx = x + k, yy = y + j; if (xx >= 0 && yy >= 0 && xx < mw && yy < mh && px[(yy * mw + xx) * 4 + 3] > 8) { c = 1; break; } }
    cov[y * mw + x] = c;
  }
  const sample = (arr, u, v) => {
    const fx = u * (mw - 1), fy = (1 - v) * (mh - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, mw - 1), y1 = Math.min(y0 + 1, mh - 1);
    const tx = fx - x0, ty = fy - y0;
    return (arr[y0 * mw + x0] * (1 - tx) + arr[y0 * mw + x1] * tx) * (1 - ty) + (arr[y1 * mw + x0] * (1 - tx) + arr[y1 * mw + x1] * tx) * ty;
  };
  const ny = 120, nx = Math.max(10, Math.round(ny * W / H));
  const pos = [], uv = [], idx = [];
  const vc = (nx + 1) * (ny + 1);
  const front = 0.13, back = 0.1;
  for (let side = 0; side < 2; side++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, h = sample(hf, u, v);
    pos.push((u - 0.5) * W, (v - 0.5) * H, side === 0 ? front * h : -back * h);
    uv.push(u, v);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u0 = i / nx, v0 = j / ny, u1 = (i + 1) / nx, v1 = (j + 1) / ny;
    if (!(sample(cov, u0, v0) || sample(cov, u1, v0) || sample(cov, u0, v1) || sample(cov, u1, v1))) continue;
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, e = a + nx + 1;
    idx.push(a, b, c, a, c, e, vc + a, vc + c, vc + b, vc + a, vc + e, vc + c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, mask, mw, mh };
}

/* ------------------------------------------------------------------ candy thumbnails (rendered from the real models) */
let TH = null;
export function makeThumbs(stage, ids, size = 132) {
  if (!TH) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const r = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.toneMapping = THREE.NeutralToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene();
    sc.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    sc.add(new THREE.HemisphereLight('#fff', '#f2d6b0', 1.2));
    const l = new THREE.DirectionalLight('#fff', 1.6); l.position.set(1, 2, 3); sc.add(l);
    TH = { c, r, sc, cam: new THREE.PerspectiveCamera(30, 1, 0.01, 10) };
  }
  const { c, r, sc, cam } = TH;
  const out = {};
  for (const id of ids) {
    const def = CANDY_BY_ID[id];
    const g = stage._makeItemObject(def);
    g.matrixAutoUpdate = true;
    const tilt = { GummyBear: [0, 0, 0], Wrap: [0.15, -0.3, 0.2], HardDrop: [1.1, 0, 0], Lolli: [0, 0.3, 0.15], ChocBar: [0.1, 0.4, 0], ChocHeart: [0, 0.3, 0], Star: [0, 0.35, 0.1], Marshmallow: [0.35, 0, 0], StrawDark: [Math.PI, 0.3, 0.3], StrawMatcha: [Math.PI, 0.3, 0.3], StrawWhite: [Math.PI, 0.3, 0.3] }[def.mesh] || [0.3, 0.3, 0];
    g.rotation.set(...tilt);
    sc.add(g);
    const box = new THREE.Box3().setFromObject(g);
    const ctr = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
    cam.position.set(ctr.x, ctr.y + sz * 0.12, ctr.z + sz * 1.5);
    cam.lookAt(ctr);
    r.render(sc, cam);
    out[id] = c.toDataURL('image/png');
    sc.remove(g);
    g.traverse((m) => m.isMesh && m.material.dispose());
  }
  return out;
}

export { bagHalf, NECK_Y };
