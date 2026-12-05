import { frameDistance } from '../project-design-quality.mjs';
import { projectViews } from '../project-design-insights.mjs';
// DrawViewer: the interactive 3D view of a drawing document.
//
//   const viewer = new DrawViewer(container, { THREE, onState });
//   viewer.setDoc(doc);
//   viewer.setMode('orbit' | 'dollhouse' | 'top' | 'walk' | 'section');
//
// Render on demand (no permanent loop): a requestAnimationFrame loop only runs while something moves
// (camera transition, inertia, walking).  Controls are implemented here (no OrbitControls addon).
import { buildBuildingScene, buildSectionCap, stairHeightAt } from './scene3d.mjs';
import { tagAt } from './meshbuilder.mjs';
import { pointInPolygon, bounds as boundsOf } from './geom.mjs';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export const STYLES = Object.freeze({
  day: {
    zenith: '#5d92cf', horizon: '#dfeaf3', ground: '#d8d0bd', sun: '#fff1da', sunIntensity: 3.4, hemiSky: '#cfe2f5', hemiGround: '#b8a888', hemi: .25,
    env: .6, exposure: .95, fog: '#dde7ee', sunAltitude: 52, glassGlow: 0, lamp: 0.25,
    // walking inside: the eye adapts (exposure), sky light through the openings is approximated by a stronger hemisphere,
    // and a warm ceiling-height fill follows the walker (no shadow; stands in for room lighting + bounce)
    walkExposure: .98, walkHemi: 2.0, walkFill: 5, walkCeilGlow: .2, walkSky: '#f5ecda', walkGround: '#c4ad88', walkEnv: 1.15,
  },
  dusk: {
    zenith: '#243257', horizon: '#f2a46b', ground: '#6b5560', sun: '#ff9d5c', sunIntensity: 2.3, hemiSky: '#8d9ad0', hemiGround: '#8a6c62', hemi: .62,
    env: .75, exposure: 1.12, fog: '#d9966b', sunAltitude: 11, glassGlow: .55, lamp: 1.2,
    walkExposure: 1.22, walkHemi: 1.5, walkFill: 9, walkCeilGlow: .3, walkSky: '#d8c2b0', walkGround: '#a08468', walkEnv: 1,
  },
  night: {
    zenith: '#101d32', horizon: '#465469', ground: '#252f35', sun: '#b9d0ec', sunIntensity: 0,
    hemiSky: '#a1b8d5', hemiGround: '#70685e', hemi: .7, env: .55, exposure: 1.1,
    fog: '#263448', sunAltitude: -15, glassGlow: .85, lamp: 1.65,
    walkExposure: 1.2, walkHemi: 1.25, walkFill: 10, walkCeilGlow: .4,
    walkSky: '#e7d7bd', walkGround: '#aa8f71', walkEnv: .8,
  },
});

export class DrawViewer {
  constructor(container, { THREE, onState = null, shadows = true, shadowSize = 2048, antialias = true, preserveDrawingBuffer = false, maxPixelRatio = 2, autoSelect = true, interior = true, interiorTheme = null, interiorPalette = null, richFurniture = null, furnitureStyle = null, interiorStyle = null, interiorTaste = null, detail = 'auto', adaptive = true } = {}) {
    this.THREE = THREE || globalThis.THREE;
    // interior finish system (themes, per-room materials, dressing): on by default in the viewer; small textures on touch / small screens
    this.interior = { on: !!interior, theme: interiorTheme, palette: interiorPalette, rich: richFurniture, furnStyle: furnitureStyle, style: interiorStyle, taste: interiorTaste };
    this.lowPower = !!(globalThis.matchMedia?.('(pointer: coarse)')?.matches) || (globalThis.innerWidth || 1200) < 760;
    if (!this.THREE) throw new Error('THREE is required');
    const T = this.THREE;
    // detail tier: 'lite' on phones / weak devices (simple furniture, 512-or-smaller textures, one-third the triangles, 1.5x pixel ratio, 1024 shadow map), 'full' elsewhere; 'auto' decides from the device,
    // and a measured slow frame rate steps the quality down by itself (adaptive) until the motion is smooth
    this.detailPref = detail === 'lite' || detail === 'full' ? detail : 'auto'; this.adaptive = !!adaptive;
    const lite = this.resolveDetail() === 'lite';
    this.detail = lite ? 'lite' : 'full'; this._baseMaxPR = maxPixelRatio; this._baseShadowSize = shadowSize;
    if (lite) { maxPixelRatio = Math.min(maxPixelRatio, 1.5); shadowSize = Math.min(shadowSize, 1024); }
    this.container = container; this.onState = onState; this.autoSelect = autoSelect; this.maxPixelRatio = maxPixelRatio;
    this.shadowsOn = shadows; this.shadowSize = shadowSize;
    this.renderer = new T.WebGLRenderer({ antialias, preserveDrawingBuffer, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1;
    r.shadowMap.enabled = shadows; r.shadowMap.type = lite ? T.PCFShadowMap : T.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; // the sun and the model are static while the camera moves: redraw the shadow map only when something changes (markShadowDirty)
    r.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, maxPixelRatio));
    this.canvas = r.domElement; this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    this.canvas.tabIndex = 0;
    container.appendChild(this.canvas);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(42, 1, .6, 1200);
    this.scene.add(this.camera);
    this.sun = new T.DirectionalLight('#fff1da', 3.6);
    this.sun.castShadow = shadows; this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .035; this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new T.HemisphereLight('#cfe2f5', '#b8a888', .55); this.scene.add(this.hemi);
    this.lamp = new T.PointLight('#ffe6c2', 0, 14, 1); this.scene.add(this.lamp); // walk-mode ceiling-height fill that follows the walker, off by default
    this.skyUniforms = { top: { value: new T.Color() }, horizon: { value: new T.Color() }, ground: { value: new T.Color() }, sunDir: { value: new T.Vector3(0, 1, 0) }, sunColor: { value: new T.Color() }, glow: { value: 1 }, cloudCol: { value: new T.Color('#ffffff') }, cloudAmt: { value: 1 } };
    this.sky = new T.Mesh(new T.SphereGeometry(1, 32, 16), this.makeSkyMaterial(false));
    this.sky.scale.setScalar(900); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
    this.pmrem = new T.PMREMGenerator(r);
    this.envTarget = null;
    this.style = 'day'; this.sunState = { azimuthDeg: 135, altitudeDeg: STYLES.day.sunAltitude, north: 0 };
    this.mode = 'orbit'; this.built = null; this.doc = null;
    this.orbit = { target: new T.Vector3(), az: 35 * DEG, el: 24 * DEG, dist: 30, vAz: 0, vEl: 0, minDist: 2, maxDist: 400 };
    this.walk = { x: 0, y: 0, yaw: 0, pitch: 0, level: 0, floor: 0, eye: 1.6, speed: 1.9, input: { forward: 0, strafe: 0, turn: 0, run: false }, keys: new Set(), vYaw: 0, vPitch: 0 };
    this.visibleLevels = null; // null = all
    this.sectionHeight = 1.2; this.sectionCap = null; this.sectionPlane = new T.Plane(new T.Vector3(0, -1, 0), 1.2);
    this.selected = null; this.highlight = null;
    this.tween = null; this.rafId = 0; this.needsRender = true; this.lastT = 0; this.frameMs = 0; this.disposed = false; this.lost = false;
    this.pointers = new Map(); this.drag = null;
    this.bind();
    this.resize();
    this.applyStyle();
    this.requestRender();
  }

  resolveDetail() {
    if (this.detailPref !== 'auto') return this.detailPref;
    const mem = globalThis.navigator?.deviceMemory;
    return this.lowPower || (mem && mem <= 2) ? 'lite' : 'full';
  }

  /**
   * Switch the detail tier ('lite' | 'full' | 'auto') and rebuild the building in place (camera, walk position, level visibility and style are kept).
   * 'full' also restores the interactive pixel ratio / shadow map; a still taken with captureHQ is always rendered at its own full settings.
   */
  setDetail(pref) {
    this.detailPref = pref === 'lite' || pref === 'full' ? pref : 'auto';
    const next = this.resolveDetail(), lite = next === 'lite';
    this.detail = next;
    const r = this.renderer, T = this.THREE, base = this._baseMaxPR;
    this.maxPixelRatio = lite ? Math.min(base, 1.5) : base;
    r.shadowMap.type = lite ? T.PCFShadowMap : T.PCFSoftShadowMap;
    const size = lite ? Math.min(this._baseShadowSize, 1024) : this._baseShadowSize;
    this.shadowSize = size; this.sun.shadow.mapSize.set(size, size); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    r.shadowMap.enabled = this.shadowsOn; this.sun.castShadow = this.shadowsOn;
    if (this.doc) { const lv = this.visibleLevels; this.setDoc(this.doc, { keepCamera: true }); if (lv) { this.visibleLevels = lv; this.applyVisibility(); } }
    this.resize(); this.emit('detail'); return this.detail;
  }

  /** Quality the viewer has fallen back to after slow frames (null = never). Steps in order: pixel ratio 1.25, lite scene, pixel ratio 1, shadows off. */
  degrade() {
    const r = this.renderer, step = (this._perfStep = (this._perfStep || 0) + 1);
    if (this.maxPixelRatio > 1.25) this.maxPixelRatio = 1.25;
    else if (this.detail === 'full' && this.detailPref !== 'full') { this.setDetail('lite'); this.maxPixelRatio = Math.min(this.maxPixelRatio, 1.25); }
    else if (this.maxPixelRatio > 1) this.maxPixelRatio = 1;
    else if (this.shadowsOn && r.shadowMap.enabled) { r.shadowMap.enabled = false; this.sun.castShadow = false; this.shadowsOn = false; this.built?.group.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
    else { this._perfStep = step - 1; return null; }
    this.resize(); this.emit('perf', { step, detail: this.detail, pixelRatio: Math.min(globalThis.devicePixelRatio || 1, this.maxPixelRatio), shadows: this.shadowsOn }); return step;
  }

  /** Frame-rate watchdog: called from tick() on frames of continuous motion; a smoothed frame time above ~55 ms for 20 frames triggers one degrade step. */
  perfWatch(now, moving) {
    if (!this.adaptive || this.fixedSize || this._hqFrustum) { this._pw = null; return; }
    if (!moving) { this._pw = null; return; }
    const pw = this._pw;
    if (!pw) { this._pw = { t: now, ema: 0, n: 0 }; return; }
    const dt = now - pw.t; pw.t = now; if (dt > 500) { this._pw = null; return; } // a pause, not a slow frame
    pw.ema = pw.n ? pw.ema * .85 + dt * .15 : dt; pw.n++;
    if (pw.n >= 20 && pw.ema > 55) { this._pw = null; this.degrade(); }
  }

  // ---------------------------------------------------------------------------------------------------------- sky / environment
  makeSkyMaterial() {
    const T = this.THREE;
    return new T.ShaderMaterial({
      uniforms: this.skyUniforms, side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunColor; uniform float glow; uniform vec3 cloudCol; uniform float cloudAmt; varying vec3 vDir;
        float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, ground, clamp(-h * 3.0, 0.0, 1.0));
          if (h > 0.0 && cloudAmt > 0.0) { vec2 uv = vDir.xz / (h * 0.9 + 0.14) * 0.85 + vec2(3.7, 1.3); float n = vn(uv) * 0.55 + vn(uv * 2.1) * 0.3 + vn(uv * 4.3) * 0.15; float cv = smoothstep(0.44, 0.72, n) * smoothstep(0.03, 0.28, h) * 0.92 * cloudAmt; c = mix(c, mix(cloudCol, horizon, 0.18), cv); }
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0); c += sunColor * (pow(s, 600.0) * 3.0 + pow(s, 14.0) * 0.18) * glow; gl_FragColor = vec4(c, 1.0); }`,
    });
  }

  rebuildEnvironment() {
    const T = this.THREE, S = STYLES[this.style];
    const envScene = new T.Scene();
    const mat = new T.ShaderMaterial({
      uniforms: { top: { value: new T.Color(S.zenith) }, horizon: { value: new T.Color(S.horizon) }, ground: { value: new T.Color(S.ground).multiplyScalar(.7) }, sunDir: this.skyUniforms.sunDir, sunColor: { value: new T.Color(S.sun).multiplyScalar(6) } },
      side: T.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunColor; varying vec3 vDir;
        void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.5)) * 1.15 : mix(horizon * 0.7, ground, clamp(-h * 2.5, 0.0, 1.0));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0); c += sunColor * (pow(s, 90.0) * 1.2 + pow(s, 12.0) * 0.12); gl_FragColor = vec4(c, 1.0); }`,
    });
    envScene.add(new T.Mesh(new T.SphereGeometry(50, 24, 12), mat));
    if (this.envTarget) this.envTarget.dispose();
    this.envTarget = this.pmrem.fromScene(envScene, .02);
    this.scene.environment = this.envTarget.texture;
    mat.dispose(); envScene.children[0].geometry.dispose();
  }

  /**
   * Indoors the sky must not tint the room: reflections and ambient fill come from a warm "room" environment (white-warm ceiling, beige walls, darker floor)
   * instead of the blue sky probe. Built once per colour set and swapped in by applyWalkLighting.
   */
  roomEnvironment(S) {
    const T = this.THREE, key = (S.walkSky || '') + (S.walkGround || '');
    if (this._roomEnv?.key === key) return this._roomEnv.target.texture;
    const sc = new T.Scene(), sky = new T.Color(S.walkSky || '#f5ecda'), gnd = new T.Color(S.walkGround || '#c4ad88');
    const mat = new T.ShaderMaterial({
      uniforms: { top: { value: sky.clone().multiplyScalar(1.3) }, mid: { value: sky.clone().multiplyScalar(.62).lerp(gnd, .35) }, low: { value: gnd.clone().multiplyScalar(.28) } }, side: T.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vDir;
        void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.8, h)) : mix(mid, low, smoothstep(0.0, 0.7, -h));
          float win = smoothstep(0.55, 0.7, abs(vDir.x)) * smoothstep(0.1, 0.3, vDir.y) * smoothstep(0.6, 0.3, vDir.y); c += vec3(1.0, 0.96, 0.88) * win * 0.9; gl_FragColor = vec4(c, 1.0); }`,
    });
    sc.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), mat));
    const target = this.pmrem.fromScene(sc, .03); mat.dispose(); sc.children[0].geometry.dispose();
    if (this._roomEnv) this._roomEnv.target.dispose(); this._roomEnv = { key, target };
    return target.texture;
  }

  applyStyle() {
    const T = this.THREE, S = STYLES[this.style];
    this.skyUniforms.top.value.set(S.zenith); this.skyUniforms.horizon.value.set(S.horizon); this.skyUniforms.ground.value.set(S.ground); this.skyUniforms.sunColor.value.set(S.sun);
    // The visible sky dome writes raw colours to the canvas (no tone mapping), so it needs the sRGB numbers, not linear ones.
    this.skyUniforms.cloudCol.value.set(this.style === 'dusk' ? '#ffcfae' : '#ffffff'); this.skyUniforms.cloudAmt.value = this.style === 'dusk' ? .7 : 1;
    for (const k of ['top', 'horizon', 'ground', 'sunColor', 'cloudCol']) this.skyUniforms[k].value.convertLinearToSRGB();
    this.scene.fog = new T.Fog(new T.Color(S.fog), 90, 420);
    this.sun.color.set(S.sun); this.sun.intensity = S.sunIntensity * this.sunFade(); this.hemi.color.set(S.hemiSky); this.hemi.groundColor.set(S.hemiGround); this.hemi.intensity = S.hemi;
    this.renderer.toneMappingExposure = S.exposure;
    this.updateSunVector();
    this.rebuildEnvironment();
    this.applyWalkLighting();
    if (this.built) {
      const m = this.built.lib.m;
      for (const mat of (this.built.lib.allMaterials?.() || Object.values({ ...m, ...this.built.lib.fixtures }))) if (mat.isMeshStandardMaterial) { mat.envMapIntensity = (mat.userData.baseEnv ??= mat.envMapIntensity) * S.env; }
      m.glass.emissive.set(S.glassGlow ? '#ffd08a' : '#000000'); m.glass.emissiveIntensity = S.glassGlow;
      if (m.asphalt?.emissive) m.asphalt.emissive.set(S.glassGlow ? '#3b3034' : '#000000'); // the street would otherwise sink to pure black in the evening light
      const ls = this.built.lib.fixtures.lampShade; if (ls) ls.emissiveIntensity = S.lamp;
    }
  }

  setStyle(name) {
    if (!STYLES[name]) return;
    this.style = name;
    if (name === 'night') this.sunState = { ...this.sunState, altitudeDeg: STYLES.night.sunAltitude };
    if (name === 'dusk' && this.sunState.altitudeDeg > 20) this.sunState = { ...this.sunState, altitudeDeg: STYLES.dusk.sunAltitude };
    if (name === 'day' && this.sunState.altitudeDeg < 20) this.sunState = { ...this.sunState, altitudeDeg: STYLES.day.sunAltitude };
    this.applyStyle(); this.fitShadow(); this.emit('style'); this.requestRender();
  }

  /** Sun in compass terms: azimuth clockwise from north, altitude above the horizon; `north` = plan rotation of north (degrees, clockwise from plan-up). */
  setSun({ azimuthDeg = this.sunState.azimuthDeg, altitudeDeg = this.sunState.altitudeDeg, north = this.sunState.north } = {}) {
    // below the horizon: no direct sun and no shadow (sky light only); the direction is kept just above the horizon for the sky glow
    this.belowHorizon = altitudeDeg <= 0;
    this.sunState = { azimuthDeg, altitudeDeg: clamp(altitudeDeg, 1, 89), north };
    this.sun.intensity = (STYLES[this.style] || STYLES.day).sunIntensity * this.sunFade();
    this.sun.castShadow = this.shadowsOn && !this.belowHorizon;
    this.updateSunVector(); this.fitShadow(); this.emit('sun'); this.requestRender();
  }

  /** Direct sunlight fades near the horizon (longer path through the atmosphere) and is off below it. */
  sunFade() { if (this.belowHorizon) return 0; const a = this.sunState?.altitudeDeg ?? 45; return a >= 12 ? 1 : .35 + .65 * a / 12; }
  /** Unit vector from the ground towards the sun, in three.js coordinates. */
  sunDirection() {
    const { azimuthDeg, altitudeDeg, north } = this.sunState, az = azimuthDeg * DEG, al = altitudeDeg * DEG, n = north * DEG;
    const east = Math.sin(az) * Math.cos(al), nor = Math.cos(az) * Math.cos(al);
    // plan basis: true north is (sin n, cos n) in plan, true east is (cos n, -sin n)
    const px = east * Math.cos(n) + nor * Math.sin(n), py = -east * Math.sin(n) + nor * Math.cos(n);
    return new this.THREE.Vector3(px, Math.sin(al), -py).normalize();
  }
  updateSunVector() { this.skyUniforms.sunDir.value.copy(this.sunDirection()); }

  fitShadow() {
    const b = this.built?.bounds; if (!b) return;
    const T = this.THREE, c = new T.Vector3((b.x0 + b.x1) / 2, (b.minY + b.maxY) / 2, -(b.y0 + b.y1) / 2);
    const plot = this.built.plotBounds, ex = plot ? Math.max(plot.w, plot.h) * .5 : 0;
    // A low sun throws shadows several times the building's height; a frustum that stops short cuts them off with a hard straight edge.
    const alt = Math.max(this.sunState.altitudeDeg, 5) * Math.PI / 180, reach = Math.min((b.maxY - b.minY + 1) / Math.tan(alt), 40);
    const R = Math.min(Math.max(Math.hypot(b.w, b.h) / 2 + 3, Math.min(ex * .8 + 2, 26), 8) + reach * .7, 52);
    const dir = this.sunDirection();
    this.sun.position.copy(c).addScaledVector(dir, R * 3); this.sun.target.position.copy(c); this.sun.target.updateMatrixWorld();
    const cam = this.sun.shadow.camera; cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = R * 1.2; cam.far = R * 5.4; cam.updateProjectionMatrix();
    this.markShadowDirty();
  }

  // ---------------------------------------------------------------------------------------------------------- document
  setDoc(doc, options = {}) {
    this.clearInspectionMaterials();
    if (this.built) { this.scene.remove(this.built.group); this.built.dispose(); this.built = null; }
    this.clearHighlight(); this.clearSection();
    this.doc = doc;
    const iv = this.interior;
    this.built = buildBuildingScene(doc, this.THREE, { maxAnisotropy: Math.min(this.lowPower ? 4 : 8, this.renderer.capabilities.getMaxAnisotropy()), quality: this.detail === 'lite' ? .5 : (this.detailPref === 'full' ? 1 : this.lowPower ? .6 : 1), detail: this.detail, interior: iv.on, interiorTheme: iv.theme, interiorPalette: iv.palette, richFurniture: iv.rich, furnitureStyle: iv.furnStyle, interiorStyle: iv.style, interiorTaste: iv.taste, ...options });
    this.scene.add(this.built.group);
    this.pickables = [];
    this.built.group.traverse(o => { if (o.isMesh) { const p = o.parent?.name; if (['walls', 'floors', 'fixtures', 'openings', 'stairs'].includes(p)) this.pickables.push(o); } });
    this.visibleLevels = null;
    if (doc.north !== undefined) this.sunState = { ...this.sunState, north: doc.north || 0 };
    this.applyStyle();
    this.fitShadow();
    if (options.keepCamera && this.built.bounds) { if (this.mode !== 'walk') this.applyOrbitCamera(); } else this.frameBuilding();
    this.refreshInspectionMaterials();
    this.applyVisibility();
    this.emit('doc');
    this.requestRender();
    return this.built;
  }

  getBuilt() { return this.built; }
  /** The interior theme of the current building ({ theme, source, reason }) or null when the finish system is off. */
  interiorInfo() { const i = this.built?.interior; return i ? { theme: i.theme, source: i.source, reason: i.reason, palette: i.palette } : null; }
  /** Switch the interior theme (id from interior-themes, or null = let the design choose) and rebuild in place; keeps camera, walk position and style. */
  setInteriorTheme(id, { style, taste, palette } = {}) {
    Object.assign(this.interior, { on: true, theme: id || null, palette: palette ?? null }); if (style !== undefined) this.interior.style = style; if (taste !== undefined) this.interior.taste = taste;
    if (!this.doc) return null;
    const lv = this.visibleLevels; this.setDoc(this.doc, { keepCamera: true }); if (lv) { this.visibleLevels = lv; this.applyVisibility(); }
    this.emit('interior'); return this.interiorInfo();
  }
  center() { const b = this.built.bounds; return new this.THREE.Vector3((b.x0 + b.x1) / 2, (b.minY + b.maxY) / 2 + 1, -(b.y0 + b.y1) / 2); }
  radius() { const b = this.built.bounds, p = this.built.plotBounds; return Math.max(Math.hypot(b.w, b.h) / 2, p ? Math.max(p.w, p.h) * .38 : 0, 5); }

  frameBuilding() {
    this.stopEasing?.();
    if (!this.built) return;
    const target = this.center();
    const bounds = this.built.bounds;
    target.y = Math.max(1.5, bounds.maxY * .42);
    const verticalReach = Math.max(Math.abs(bounds.maxY - target.y), Math.abs(bounds.minY - target.y));
    const radius = Math.hypot(this.radius(), verticalReach);
    const dist = Math.max(6, frameDistance(radius, this.camera.fov, this.camera.aspect));
    Object.assign(this.orbit, { target, dist, minDist: 2, maxDist: Math.max(dist, radius * 14) });
    if (this.mode !== 'walk') this.applyOrbitCamera();
  }

  // ---------------------------------------------------------------------------------------------------------- visibility
  levelIndex(ref) { if (typeof ref === 'number') return ref; return this.built?.levels.findIndex(l => l.id === ref) ?? -1; }
  showLevel(ref) {
    if (!this.built) return;
    if (ref === 'all' || ref == null) this.visibleLevels = null; else { const i = this.levelIndex(ref); this.visibleLevels = new Set(this.built.levels.filter(l => l.index <= i).map(l => l.id)); }
    this.applyVisibility(); this.emit('level'); this.requestRender();
  }
  isolateLevel(ref) {
    if (!this.built) return;
    const i = this.levelIndex(ref); if (i < 0) return;
    this.visibleLevels = new Set([this.built.levels[i].id]);
    this.applyVisibility(); this.emit('level'); this.requestRender();
  }
  // three.js r160: with shadowMap.autoUpdate=false the renderer-level flag gates every light; the light flag alone never redraws the map
  markShadowDirty() { this.renderer.shadowMap.needsUpdate = true; this.sun.shadow.needsUpdate = true; }
  setLayer(name,visible) {
    if(!['walls','roof','fixtures'].includes(name)) return;
    this.layers ??= {};
    this.layers[name]=!!visible;
    this.applyVisibility(); this.requestRender();
  }
  projectionCamera() {
    if(this.mode!=='isometric') return this.camera;
    const c=this.orthoCamera ??= new this.THREE.OrthographicCamera();
    const half=this.orbit.dist*Math.tan(this.camera.fov*DEG/2);
    c.left=-half*this.camera.aspect; c.right=-c.left; c.top=half; c.bottom=-half;
    c.near=this.camera.near; c.far=this.camera.far;
    c.position.copy(this.camera.position); c.quaternion.copy(this.camera.quaternion);
    c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
  }
  clearInspectionMaterials(){
    if(!this.inspectionMeshes) return;
    for(const [mesh,material] of this.inspectionMeshes) mesh.material=material;
    this.inspectionMeshes=null;
    this.inspectionMaterial?.dispose();this.inspectionMaterial=null;
  }
  setRepresentation(kind){
    if(!['finished','transparent','massing'].includes(kind)) return;
    this.representation=kind;
    this.refreshInspectionMaterials();this.applyVisibility();this.requestRender();
  }
  refreshInspectionMaterials(){
    this.clearInspectionMaterials();
    if(!this.built || !this.representation || this.representation==='finished') return;
    const transparent=this.representation==='transparent';
    const material=new this.THREE.MeshStandardMaterial({color:transparent?0xb3c7c4:0xe6e0d3,
      roughness:.9,transparent,opacity:transparent?.23:1,depthWrite:!transparent});
    this.inspectionMaterial=material;this.inspectionMeshes=new Map();
    const parts=transparent?['walls','parapet']:['walls','ceilings','roof','floors','parapet','stairs','openings'];
    for(const level of this.built.levels) for(const part of parts) level.parts[part].traverse(o=>{
      if(o.isMesh){this.inspectionMeshes.set(o,o.material);o.material=material;}
    });
  }
  applyVisibility() {
    if (!this.built) return;
    this.markShadowDirty();
    const cut = this.mode === 'dollhouse' || this.mode === 'top';
    const topShown = Math.max(...this.built.levels.filter(l => !this.visibleLevels || this.visibleLevels.has(l.id)).map(l => l.index), 0);
    for (const lv of this.built.levels) {
      const on = !this.visibleLevels || this.visibleLevels.has(lv.id);
      lv.group.visible = on;
      lv.group.position.y=this.mode==='exploded'?lv.index*3:0;
      lv.parts.walls.visible=this.layers?.walls!==false;
      lv.parts.fixtures.visible=this.layers?.fixtures!==false && this.representation!=='massing';
      lv.parts.decals.visible=this.representation!=='massing';
      const open = cut && lv.index === topShown;
      lv.parts.ceilings.visible = !open && this.layers?.roof!==false;
      lv.parts.roof.visible = !open && this.layers?.roof!==false;
      // when only lower levels are shown, the topmost shown level is open from above
      if (!cut && this.visibleLevels && lv.index === topShown && lv.index < this.built.levels.length - 1) { lv.parts.ceilings.visible = false; }
    }
    if (this.built.site) this.built.site.group.visible = true;
  }

  // ---------------------------------------------------------------------------------------------------------- modes & camera
  setMode(mode, { animate = true, duration = 700 } = {}) {
    this.stopEasing?.();
    if (!this.built || !['orbit', 'dollhouse', 'top', 'walk', 'section','exploded','isometric'].includes(mode)) { this.mode = mode; return; }
    const prev = this.mode, from = this.currentPose();
    if (prev === 'walk') this.leaveWalk();
    this.mode = mode;
    this.clearSection();
    const R = this.radius(), fov = this.camera.fov * DEG, base = clamp(R / Math.sin(fov / 2) * 1.15, 6, 300);
    if (mode === 'orbit') Object.assign(this.orbit, { az: this.orbit.az, el: clamp(this.orbit.el, 8 * DEG, 40 * DEG), dist: Math.max(this.orbit.dist, base * .6) });
    if (mode === 'dollhouse') { this.fixOrbitForBuilding(); Object.assign(this.orbit, { el: 52 * DEG, dist: clamp(R * 2.15 / Math.sin(fov / 2) * .68, 7, 120) }); this.orbit.target.copy(this.center()); this.orbit.target.y = this.built.levels[0].elevation + 1.2; }
    if (mode === 'top') { this.fixOrbitForBuilding(); Object.assign(this.orbit, { az: 0, el: 89.8 * DEG, dist: clamp(R * 1.5 / Math.sin(fov / 2) * .9, 7, 150) }); this.orbit.target.copy(this.center()); this.orbit.target.y = 0; }
    if(mode==='isometric' || mode==='exploded'){
      this.orbit.target.copy(this.center());
      const lift=mode==='exploded'?3*(this.built.levels.length-1):0;
      this.orbit.target.y+=lift/2;
      Object.assign(this.orbit,{az:45*DEG,el:Math.atan(1/Math.sqrt(2)),dist:base+lift});
    }
    if (mode === 'section') { this.fixOrbitForBuilding(); Object.assign(this.orbit, { el: 50 * DEG, dist: clamp(R * 1.5 / Math.sin(fov / 2) * .8, 7, 120) }); this.orbit.target.copy(this.center()); this.orbit.target.y = 1.0; this.enableSection(this.sectionHeight); }
    this.applyVisibility();
    if(this.selected) this.highlightRoom(this.selected);
    // a tight near plane is only needed indoors; outdoors a far one keeps the depth buffer precise (no z-fighting on the paving)
    if (mode === 'walk') { this.camera.fov = 72; this.camera.near = .06; this.camera.updateProjectionMatrix(); this.enterWalk(); } else { this.camera.fov = 42; this.camera.near = .6; this.camera.updateProjectionMatrix(); }
    const to = mode === 'walk' ? this.walkPose() : this.orbitPose();
    if (animate && prev !== mode && from) this.startTween(from, to, duration, () => { if (mode !== 'walk') this.applyOrbitCamera(); }); else { this.applyPose(to); }
    this.emit('mode'); this.requestRender();
  }
  fixOrbitForBuilding() { if (this.orbit.target.lengthSq() === 0) this.orbit.target.copy(this.center()); }

  currentPose() { return { pos: this.camera.position.clone(), quat: this.camera.quaternion.clone(), fov: this.camera.fov }; }
  orbitPose() {
    const o = this.orbit, T = this.THREE, ce = Math.cos(o.el);
    const pos = new T.Vector3(o.target.x + o.dist * ce * Math.sin(o.az), o.target.y + o.dist * Math.sin(o.el), o.target.z + o.dist * ce * Math.cos(o.az));
    const m = new T.Matrix4().lookAt(pos, o.target, new T.Vector3(0, 1, 0));
    return { pos, quat: new T.Quaternion().setFromRotationMatrix(m), fov: 42 };
  }
  walkPose() {
    const w = this.walk, T = this.THREE, pos = new T.Vector3(w.x, w.floor + w.eye, -w.y);
    const q = new T.Quaternion().setFromEuler(new T.Euler(w.pitch, -w.yaw, 0, 'YXZ'));
    return { pos, quat: q, fov: 72 };
  }
  applyPose(p) { this.camera.position.copy(p.pos); this.camera.quaternion.copy(p.quat); if (p.fov && Math.abs(this.camera.fov - p.fov) > 1e-3) { this.camera.fov = p.fov; this.camera.updateProjectionMatrix(); } this.camera.updateMatrixWorld(); }
  applyOrbitCamera() { this.applyPose(this.orbitPose()); }
  startTween(from, to, duration, done) {
    this.stopEasing?.();
    this.tween = { from, to, t0: performance.now(), duration, done };
    this.kick();
  }

  /** Move the orbit camera: { azimuthDeg, elevationDeg, distance, target:{x,y,z}|[x,y,z] , animate } */
  orbitTo({ azimuthDeg, elevationDeg, distance, target, animate = false, duration = 600 } = {}) {
    this.stopEasing?.();
    const from = this.currentPose(), o = this.orbit;
    if (azimuthDeg !== undefined) o.az = azimuthDeg * DEG;
    if (elevationDeg !== undefined) o.el = clamp(elevationDeg * DEG, 2 * DEG, 89.9 * DEG);
    if (distance !== undefined) o.dist = clamp(distance, o.minDist, o.maxDist);
    if (target) o.target.set(...(Array.isArray(target) ? target : [target.x, target.y, target.z]));
    if (this.mode === 'walk') return;
    if (animate) this.startTween(from, this.orbitPose(), duration, () => this.applyOrbitCamera()); else this.applyOrbitCamera();
    this.requestRender();
  }
  /** Fly the orbit camera to look at a room. */
  focusRoom(key, { animate = true } = {}) {
    this.stopEasing?.();
    const r = this.built?.rooms.get(key) || [...(this.built?.rooms.values() || [])].find(x => x.spaceId === key); if (!r) return;
    const size = Math.max(r.bounds.w ?? (r.bounds.x1 - r.bounds.x0), r.bounds.h ?? (r.bounds.y1 - r.bounds.y0));
    this.orbitTo({ target: [r.centroid.x, r.elevation + 1, -r.centroid.y], distance: clamp(size * 1.8 + 3, 4, 40), elevationDeg: 48, animate });
  }

  // ---------------------------------------------------------------------------------------------------------- section
  enableSection(h) {
    const T = this.THREE;
    this.sectionHeight = h; this.sectionPlane.constant = h;
    this.renderer.clippingPlanes = [this.sectionPlane];
    const touch = m => { if (!m.clipShadows) { m.clipShadows = true; m.needsUpdate = true; } };
    this.built.group.traverse(o => { if (o.isMesh) touch(o.material); });
    this.rebuildSectionCap();
    void T;
  }
  rebuildSectionCap() {
    this.markShadowDirty();
    if (this.sectionCap) { this.scene.remove(this.sectionCap); this.sectionCap.traverse(o => o.geometry?.dispose()); this.sectionCap = null; }
    if (!this.built) return;
    const mat = this.built.lib.m.section;
    this.sectionCap = buildSectionCap(this.THREE, this.built, this.sectionHeight, mat); this.scene.add(this.sectionCap);
  }
  clearSection() {
    this.markShadowDirty();
    this.renderer.clippingPlanes = [];
    if (this.sectionCap) { this.scene.remove(this.sectionCap); this.sectionCap.traverse(o => o.geometry?.dispose()); this.sectionCap = null; }
  }
  setSectionHeight(h) {
    this.sectionHeight = clamp(h, .1, (this.built?.bounds.maxY || 4) + 1);
    if (this.mode !== 'section') { this.setMode('section'); return; }
    this.sectionPlane.constant = this.sectionHeight; this.rebuildSectionCap(); this.emit('section'); this.requestRender();
  }

  // ---------------------------------------------------------------------------------------------------------- selection
  clearHighlight() { if (this.highlight) { this.scene.remove(this.highlight); this.highlight.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.highlight = null; } this.selected = null; }
  highlightRoom(key) {
    this.clearHighlight();
    if (!key || !this.built) { this.emit('select'); this.requestRender(); return null; }
    const room = this.built.rooms.get(key) || [...this.built.rooms.values()].find(r => r.spaceId === key);
    if (!room) return null;
    const T = this.THREE, shape = new T.Shape(room.polygon.map(p => new T.Vector2(p.x, p.y)));
    for (const h of room.holes) shape.holes.push(new T.Path(h.map(p => new T.Vector2(p.x, p.y))));
    const geo = new T.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2); // plan (x, y) -> (x, 0, -y)
    const fill = new T.Mesh(geo, new T.MeshBasicMaterial({ color: '#ffb23e', transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: T.DoubleSide }));
    fill.position.y = room.elevation + .012; fill.renderOrder = 4;
    const pts = room.polygon.map(p => new T.Vector3(p.x, room.elevation + .02, -p.y)); pts.push(pts[0].clone());
    const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: '#ff9a00' })); line.renderOrder = 5;
    const g = new T.Group(); g.add(fill, line); g.position.y=this.built.levels[room.levelIndex].group.position.y; this.highlight = g; this.scene.add(g);
    this.selected = room.key; this.emit('select'); this.requestRender();
    return room;
  }

  /** Ray pick at client coordinates. Returns {kind:'room'|'wall'|'fixture'|'opening'|'stairs'|'ground', point, room?, wallId?, levelId?, distance} or null. */
  pick(clientX, clientY) {
    if (!this.built) return null;
    const T = this.THREE, rect = this.canvas.getBoundingClientRect();
    const ndc = new T.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new T.Raycaster(); ray.setFromCamera(ndc, this.projectionCamera());
    const cands = this.pickables.filter(o => { let p = o; while (p) { if (p.visible === false) return false; p = p.parent; } return true; });
    const hits = ray.intersectObjects(cands, false);
    const clip = this.renderer.clippingPlanes?.[0];
    for (const h of hits) {
      if (clip && clip.distanceToPoint(h.point) < 0) continue;
      const o = h.object, parentName = o.parent?.name, point = { x: h.point.x, y: -h.point.z, z: h.point.y };
      if(this.mode==='exploded'){
        let group=o;
        while(group && group.userData?.index===undefined) group=group.parent;
        if(group?.name?.startsWith('level:')) point.z-=group.position.y;
      }
      if (o.userData.kind === 'room') { const room = this.built.rooms.get(o.userData.room); return { kind: 'room', room, key: room.key, spaceId: room.spaceId, levelId: room.levelId, point, distance: h.distance }; }
      if (parentName === 'walls') {
        const tag = tagAt(o.userData.tags, h.faceIndex);
        const lvl = this.built.levels.find(l => l.id === (tag?.level || o.userData.levelId));
        const room = lvl?.locate({ x: point.x, y: point.y }) ? this.built.rooms.get(lvl.locate({ x: point.x, y: point.y }).key) : null;
        return { kind: 'wall', wallId: tag?.wallId || null, segId: tag?.segId || null, levelId: lvl?.id || null, room, point, distance: h.distance };
      }
      return { kind: parentName === 'openings' ? 'opening' : parentName === 'stairs' ? 'stairs' : 'fixture', point, distance: h.distance, levelId: o.parent?.parent?.userData?.levelId || null };
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------------------- walking
  /** Start position: the centre of the room `roomKey`, or of the entry hall / first room. */
  enterWalk(roomKey = null) {
    const b = this.built; if (!b) return;
    const w = this.walk;
    let room = roomKey ? (b.rooms.get(roomKey) || [...b.rooms.values()].find(r => r.spaceId === roomKey)) : null;
    if (!room && !(w.x || w.y)) room = [...b.rooms.values()].find(r => r.type === 'entrance') || [...b.rooms.values()][0];
    if (room) { w.x = room.inside.x; w.y = room.inside.y; w.level = room.levelIndex; w.floor = room.elevation; w.yaw = Math.atan2(room.centroid.x - w.x + .001, room.centroid.y - w.y + 1); w.pitch = 0; }
    this.installKeys();
    this.walkLit = true; this.applyWalkLighting();
  }
  leaveWalk() { this.removeKeys(); this.walkLit = false; this.applyWalkLighting(); }
  /** Interior light while walking (see STYLES.walk*); restores the exterior values otherwise. */
  applyWalkLighting() {
    const S = STYLES[this.style] || STYLES.day, on = !!this.walkLit;
    this.lamp.intensity = on ? S.walkFill : 0;
    this.hemi.intensity = S.hemi * (on ? S.walkHemi : 1);
    const warm = on && (this.interior?.on || this.interior?.rich) && S.walkSky; // furnished rooms (finish system or the photo path's rich furniture) get the warm room environment, not the blue sky probe
    if (warm) { this.hemi.color.set(S.walkSky); this.hemi.groundColor.set(S.walkGround); } else { this.hemi.color.set(S.hemiSky); this.hemi.groundColor.set(S.hemiGround); }
    if (this.envTarget) this.scene.environment = warm ? this.roomEnvironment(S) : this.envTarget.texture;
    this.renderer.toneMappingExposure = on ? S.walkExposure : S.exposure;
    const ceil = this.built?.lib?.m?.ceiling;
    if (ceil) { ceil.emissive.set(on ? '#fff6e8' : '#000000'); ceil.emissiveIntensity = on ? S.walkCeilGlow : 0; }
    this.built?.lib?.setCeilingGlow?.(on, S.walkCeilGlow);
    this.requestRender?.();
  }

  /** Teleport the walker: walkTo(x, y, { level, headingDeg, pitchDeg }) in plan metres; heading 0 looks along plan +y (north), clockwise positive. */
  walkTo(x, y, { level = null, headingDeg = null, pitchDeg = 0 } = {}) {
    const w = this.walk, b = this.built; if (!b) return;
    if (level !== null) w.level = this.levelIndex(level);
    else { const hit = b.levels.findIndex(l => l.locate({ x, y })); if (hit >= 0) w.level = hit; }
    w.x = x; w.y = y; w.floor = b.levels[w.level]?.elevation ?? 0;
    if (headingDeg !== null) w.yaw = headingDeg * DEG;
    w.pitch = clamp(pitchDeg * DEG, -1.2, 1.2);
    if (this.mode !== 'walk') this.setMode('walk', { animate: false }); else { this.applyPose(this.walkPose()); this.requestRender(); }
    this.emit('walk');
  }
  /** Walk into a room. Without a heading the walker stands at the room's best viewpoint (see roomView) and looks across it. */
  walkToRoom(key, headingDeg = null, { composed = headingDeg === null } = {}) {
    const r = this.built?.rooms.get(key) || [...(this.built?.rooms.values() || [])].find(x => x.spaceId === key); if (!r) return;
    const v = composed ? this.roomView(r.key) : null;
    const at = v || { x: r.inside.x, y: r.inside.y };
    this.walk.x = at.x; this.walk.y = at.y;
    this.walkTo(at.x, at.y, { level: r.levelIndex, headingDeg: headingDeg ?? v?.headingDeg ?? null, pitchDeg: v ? -4 : 0 });
  }
  /**
   * Composed interior viewpoint for a room: from the room centre (or its inside point) find the heading with the longest
   * clear view, then back up against the opposite wall (keeping 0.55 m clearance and avoiding furniture), the way a
   * photographer stands in a doorway corner. Returns { x, y, headingDeg, depth } in plan metres, or null.
   */
  roomView(key) {
    const r = this.built?.rooms.get(key) || [...(this.built?.rooms.values() || [])].find(x => x.spaceId === key); if (!r?.polygon?.length) return null;
    const rings = [r.polygon, ...(r.holes || [])];
    const ray = (p, a) => { // distance from p along heading a (0 = +y, clockwise) to the first room edge
      const dx = Math.sin(a), dy = Math.cos(a); let best = Infinity;
      for (const ring of rings) for (let i = 0; i < ring.length; i++) {
        const A = ring[i], B = ring[(i + 1) % ring.length], ex = B.x - A.x, ey = B.y - A.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((A.x - p.x) * ey - (A.y - p.y) * ex) / den, u = ((A.x - p.x) * dy - (A.y - p.y) * dx) / den;
        if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
      }
      return best;
    };
    const lvIndex = r.levelIndex ?? 0, prevLevel = this.walk.level; this.walk.level = lvIndex;
    const free = (x, y) => pointInPolygon({ x, y }, r.polygon, 0) && !(r.holes || []).some(h => pointInPolygon({ x, y }, h, 0)) && !this.blocked(x, y);
    // start points: centroid and inside point when free, else the free grid points (0.5 m) nearest to the centroid (beds, tables and rugs often sit on the centroid)
    let starts = [r.centroid, r.inside].filter(p => p && free(p.x, p.y));
    if (!starts.length) {
      const b = r.bounds, grid = [];
      for (let x = b.x0 + .3; x < b.x1 - .2; x += .5) for (let y = b.y0 + .3; y < b.y1 - .2; y += .5) if (free(x, y)) grid.push({ x, y });
      starts = grid.sort((a, c) => Math.hypot(a.x - r.centroid.x, a.y - r.centroid.y) - Math.hypot(c.x - r.centroid.x, c.y - r.centroid.y)).slice(0, 6);
    }
    { // more candidate start points over the whole room (a bed or table on the centroid otherwise leaves only starts beside it, and a bed can then only be seen from behind)
      const b = r.bounds, extra = [];
      for (let x = b.x0 + .5; x < b.x1 - .4; x += .9) for (let y = b.y0 + .5; y < b.y1 - .4; y += .9) if (free(x, y)) extra.push({ x, y });
      starts = [...starts, ...extra.sort((a, c) => Math.hypot(a.x - r.centroid.x, a.y - r.centroid.y) - Math.hypot(c.x - r.centroid.x, c.y - r.centroid.y)).slice(0, 18)];
    }
    const lvId = this.built.levels[lvIndex]?.id, furniture = (this.built.fixtureBoxes || []).filter(f => f.level === lvId && pointInPolygon({ x: f.x, y: f.y }, r.polygon, 0)).map(f => ({ x: f.x, y: f.y, w: f.kind === 'rug' ? .3 : f.kind.startsWith('bed') ? 1.6 : f.kind === 'majlis-sofa' || f.kind.startsWith('sofa') ? 1.3 : 1, bed: f.kind.startsWith('bed'), rot: f.rot || 0 }));
    // stair bodies in this room: a view that ends on a staircase (or backs into one) reads as standing against a wall
    const stairPts = (this.built.levels[lvIndex]?.stairs || []).map(st => st.layout?.hole).filter(h => h?.length && h.every(p => pointInPolygon(p, r.polygon, 1e-6) || true)).map(h => ({ x: h.reduce((a, p) => a + p.x, 0) / h.length, y: h.reduce((a, p) => a + p.y, 0) / h.length })).filter(c => pointInPolygon(c, r.polygon, 0));
    let best = null;
    if (!starts.length) { this.walk.level = prevLevel; return null; }
    for (const p of starts) for (let k = 0; k < 36; k++) {
      const a = k * 10 * DEG, front = ray(p, a); if (!Number.isFinite(front)) continue;
      // back up opposite to the view direction
      const back = ray(p, a + Math.PI); let s = 0;
      for (let d = .1; d <= Math.max(0, back - .55); d += .1) { const x = p.x - Math.sin(a) * d, y = p.y - Math.cos(a) * d; if (!free(x, y)) break; s = d; }
      const x = p.x - Math.sin(a) * s, y = p.y - Math.cos(a) * s, depth = front + s;
      // prefer long views that keep the room centre and its furniture in frame, and views square to the walls
      const toC = Math.atan2(r.centroid.x - x, r.centroid.y - y), off = Math.abs(Math.atan2(Math.sin(toC - a), Math.cos(toC - a)));
      let seen = 0, bedFace = 0; for (const f of furniture) { const fa = Math.atan2(f.x - x, f.y - y), d = Math.abs(Math.atan2(Math.sin(fa - a), Math.cos(fa - a))); if (d < 32 * DEG && Math.hypot(f.x - x, f.y - y) > .9) { const dd = Math.hypot(f.x - x, f.y - y), prox = dd < 1.3 ? .35 : dd < 5.2 ? 1 : 5.2 / dd; seen += f.w * prox; if (f.bed) bedFace += Math.cos(a - f.rot) * prox; } } // a bed is photographed from its foot: look along the head direction (plan heading = document rotation)
      const square = rings[0].some((A, i) => { const B = rings[0][(i + 1) % rings[0].length], e = Math.atan2(B.x - A.x, B.y - A.y); return Math.abs(Math.sin(e - a)) < .05 || Math.abs(Math.cos(e - a)) < .05; });
      const score = Math.min(depth, 6.5) * .5 - off * .6 + Math.min(seen, 5) * 1.1 + (square ? .5 : 0) + bedFace * 3.4 - (front < 2.6 ? (2.6 - front) * 1.4 : 0); // a view that ends in a wall a metre ahead is not a composition
      let stairPen = 0; for (const c of stairPts) { const dd = Math.hypot(c.x - x, c.y - y), sa = Math.atan2(c.x - x, c.y - y), d = Math.abs(Math.atan2(Math.sin(sa - a), Math.cos(sa - a))); if (dd < 3.4 && d < 40 * DEG) stairPen += 1.2 + (3.4 - dd) * 1.1; }
      if (!best || score - stairPen > best.score) best = { x, y, headingDeg: a / DEG, depth, score: score - stairPen };
    }
    this.walk.level = prevLevel;
    return best ? { x: best.x, y: best.y, headingDeg: best.headingDeg, depth: best.depth } : null;
  }
  /** On-screen friendly movement: move('forward'|'back'|'left'|'right'|'turnLeft'|'turnRight', metres or degrees). */
  move(dir, amount = .6) {
    const w = this.walk;
    if (dir === 'turnLeft' || dir === 'turnRight') { w.yaw += (dir === 'turnRight' ? 1 : -1) * (amount > 3 ? amount : 15) * DEG; this.afterWalk(); return; }
    const f = { forward: [1, 0], back: [-1, 0], left: [0, -1], right: [0, 1] }[dir]; if (!f) return;
    this.walkStep(f[0] * amount, f[1] * amount);
    this.afterWalk();
  }
  setWalkInput(input) { Object.assign(this.walk.input, input); this.kick(); }
  walkStep(fwd, side) {
    const w = this.walk, sy = Math.sin(w.yaw), cy = Math.cos(w.yaw);
    const dx = sy * fwd + cy * side, dy = cy * fwd - sy * side;
    const tryMove = (mx, my) => { if (!this.blocked(w.x + mx, w.y + my)) { w.x += mx; w.y += my; return true; } return false; };
    if (!tryMove(dx, dy)) { if (!tryMove(dx, 0)) tryMove(0, dy); }
    this.updateFloor();
  }
  blocked(x, y) {
    const lv = this.built.levels[this.walk.level], r = .24;
    const pts = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * .7, r * .7], [-r * .7, r * .7], [r * .7, -r * .7], [-r * .7, -r * .7]];
    for (const poly of lv.colliders) {
      if (!poly.bb) poly.bb = boundsOf(poly);
      if (x + r < poly.bb.x0 || x - r > poly.bb.x1 || y + r < poly.bb.y0 || y - r > poly.bb.y1) continue;
      for (const [ox, oy] of pts) if (pointInPolygon({ x: x + ox, y: y + oy }, poly, 0)) return true;
    }
    for (const f of this.built.fixtureBoxes || []) {
      if (f.level !== lv.id || f.kind === 'rug' || f.kind === 'plant') continue;
      if (x + r < f.x - 3 || x - r > f.x + 3 || y + r < f.y - 3 || y - r > f.y + 3) continue;
      for (const [ox, oy] of pts) if (pointInPolygon({ x: x + ox, y: y + oy }, f.poly, 0)) return true;
    }
    const pb = this.built.plotBounds; if (pb && (x < pb.x0 - 12 || x > pb.x1 + 12 || y < pb.y0 - 12 || y > pb.y1 + 12)) return true;
    return false;
  }
  updateFloor() {
    const w = this.walk, b = this.built, p = { x: w.x, y: w.y };
    let target = b.levels[w.level].elevation;
    const own = b.levels[w.level], below = b.levels[w.level - 1];
    for (const st of own.stairs) { const h = stairHeightAt(st.layout, p); if (h.inside) { target = own.elevation + h.h; if (h.t > .96 && !st.toRoof) { w.level++; target = b.levels[w.level].elevation; } break; } }
    if (below) for (const st of below.stairs) { const h = stairHeightAt(st.layout, p); if (h.inside) { target = below.elevation + h.h; if (h.t < .04) { w.level--; } break; } }
    w.targetFloor = target;
  }
  afterWalk() { this.updateFloor(); this.walk.floor = this.walk.targetFloor ?? this.walk.floor; this.applyPose(this.walkPose()); this.emit('walk'); this.requestRender(); }

  installKeys() {
    if (this._keys) return;
    const map = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'tl', KeyE: 'tr' };
    const set = (e, down) => {
      if (this.mode !== 'walk') return;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { this.walk.input.run = down; this.kick(); return; }
      const k = map[e.code]; if (!k) return;
      e.preventDefault(); down ? this.walk.keys.add(k) : this.walk.keys.delete(k); this.kick();
    };
    this._keys = { down: e => set(e, true), up: e => set(e, false), blur: () => { this.walk.keys.clear(); } };
    globalThis.addEventListener('keydown', this._keys.down); globalThis.addEventListener('keyup', this._keys.up); globalThis.addEventListener('blur', this._keys.blur);
  }
  removeKeys() {
    if (!this._keys) return;
    globalThis.removeEventListener('keydown', this._keys.down); globalThis.removeEventListener('keyup', this._keys.up); globalThis.removeEventListener('blur', this._keys.blur);
    this._keys = null; this.walk.keys.clear();
  }
  walkActive() { const w = this.walk, i = w.input; return this.mode === 'walk' && (w.keys.size > 0 || i.forward || i.strafe || i.turn || Math.abs(w.vYaw) > 1e-3 || Math.abs(w.vPitch) > 1e-3 || (w.targetFloor !== undefined && Math.abs(w.targetFloor - w.floor) > 1e-3)); }

  // ---------------------------------------------------------------------------------------------------------- events
  bind() {
    const c = this.canvas;
    this._on = (t, fn, opts) => { c.addEventListener(t, fn, opts); (this._unbind ||= []).push(() => c.removeEventListener(t, fn, opts)); };
    this._on('contextmenu', e => e.preventDefault());
    this._on('pointerdown', e => this.onDown(e));
    this._on('pointermove', e => this.onMove(e));
    this._on('pointerup', e => this.onUp(e));
    this._on('pointercancel', e => this.onUp(e));
    this._on('wheel', e => this.onWheel(e), { passive: false });
    this._on('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.emit('contextlost'); });
    this._on('webglcontextrestored', () => { this.lost = false; this.applyStyle(); this.fitShadow(); this.emit('contextrestored'); this.requestRender(); });
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.container); }
    else { this._rs = () => this.resize(); globalThis.addEventListener('resize', this._rs); }
  }

  /** هدف الكاميرا أثناء التفاعل: الإدخال يغيّر الهدف، والحلقة تقرّب الكاميرا منه بنعومة (اعتمادًا على الزمن لا عدد الإطارات). */
  goalOrbit() {
    if (!this.goal) { const o = this.orbit; this.goal = { az: o.az, el: o.el, dist: o.dist, target: o.target.clone() }; }
    return this.goal;
  }
  stopEasing() { this.goal = null; this.inertia = null; this.orbit.vAz = this.orbit.vEl = 0; }
  onDown(e) {
    this.canvas.focus({ preventScroll: true });
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, shift: e.shiftKey, t: performance.now(), type: e.pointerType });
    this.tween = null; this.inertia = null; this.samples = [];
    if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; }
    this.orbit.vAz = this.orbit.vEl = 0;
  }
  /** حساسية الدوران بالنسبة لحجم اللوحة: سحب عرض الشاشة كله ≈ 250°، وارتفاعها ≈ 120°؛ اللمس أهدأ قليلًا من الفأرة. */
  rotRates(type) { const w = Math.max(600, this.canvas.clientWidth || 800), h = Math.max(400, this.canvas.clientHeight || 600), k = type === 'touch' ? .85 : 1; return { az: 4.36 / w * k, el: 2.1 / h * k }; }
  onMove(e) {
    const p = this.pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (this.mode === 'walk') {
      if (this.pointers.size === 1) { const w = this.walk; w.yaw += dx * .0042; w.pitch = clamp(w.pitch - dy * .0035, -1.2, 1.2); w.vYaw = 0; this.applyPose(this.walkPose()); this.requestRender(); }
      return;
    }
    if (this.pointers.size === 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      this.dolly(this.pinch.d / Math.max(d, 1)); this.pan(mx - this.pinch.mx, my - this.pinch.my); this.pinch = { d, mx, my }; return;
    }
    if (this.pointers.size > 2) return;
    const panning = p.button === 2 || p.button === 1 || p.shift;
    if (panning) this.pan(dx, dy);
    else if (this.mode !== 'top' && this.mode !== 'isometric') {
      const g = this.goalOrbit(), r = this.rotRates(p.type), dAz = -dx * r.az, dEl = dy * r.el;
      g.az += dAz; g.el = clamp(g.el + dEl, 2 * DEG, 89.5 * DEG);
      const t = performance.now(); (this.samples ||= []).push({ t, dAz, dEl }); while (this.samples.length && t - this.samples[0].t > 90) this.samples.shift();
      this.kick();
    }
    else this.pan(dx, dy);
  }
  onUp(e) {
    const p = this.pointers.get(e.pointerId); this.pointers.delete(e.pointerId);
    this.canvas.releasePointerCapture?.(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (!p) return;
    const moved = Math.hypot(e.clientX - p.sx, e.clientY - p.sy);
    if (moved < 5 && performance.now() - p.t < 600 && p.button === 0) {
      const hit = this.pick(e.clientX, e.clientY);
      if (this.autoSelect) { if (hit?.room) this.highlightRoom(hit.room.key); else if (!hit) this.highlightRoom(null); }
      this.emit('pick', hit);
    } else if (this.mode !== 'walk' && this.mode !== 'top' && this.mode !== 'isometric' && this.pointers.size === 0) {
      // استمرار الدوران بعد رفع الإصبع: من متوسط السرعة في آخر 90 مللي ثانية (لا من آخر حركة وحدها)
      const t = performance.now(), rec = (this.samples || []).filter(s => t - s.t < 90);
      if (rec.length > 1) {
        const span = Math.max(16, t - rec[0].t) / 1000, vAz = rec.reduce((a, s) => a + s.dAz, 0) / span, vEl = rec.reduce((a, s) => a + s.dEl, 0) / span;
        if (Math.hypot(vAz, vEl) > .25) { this.inertia = { vAz: clamp(vAz, -6, 6), vEl: clamp(vEl, -3, 3) }; this.kick(); }
      }
    }
    this.samples = [];
  }
  onWheel(e) {
    e.preventDefault(); if (this.mode === 'walk') { this.walkStep(-e.deltaY * .004, 0); this.afterWalk(); return; }
    // قرص لوحة اللمس (ctrlKey) قيم صغيرة متتالية؛ عجلة الفأرة قيم كبيرة: حدّ لكل حدث يمنع القفزات
    this.inertia = null; this.dolly(clamp(Math.exp(e.deltaY * (e.ctrlKey ? .011 : .0011)), .82, 1.22));
  }
  dolly(f) { const o = this.orbit, g = this.goalOrbit(); g.dist = clamp(g.dist * f, o.minDist, o.maxDist); this.kick(); }
  pan(dx, dy) {
    const T = this.THREE, o = this.orbit, g = this.goalOrbit(), h = this.canvas.clientHeight || 1, k = 2 * g.dist * Math.tan(this.camera.fov * DEG / 2) / h;
    const right = new T.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    if (this.mode === 'top') up.set(0, 0, -1).applyAxisAngle(new T.Vector3(0, 1, 0), 0);
    g.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
    const b = this.built?.bounds; if (b) { g.target.x = clamp(g.target.x, b.x0 - 40, b.x1 + 40); g.target.z = clamp(g.target.z, -b.y1 - 40, -b.y0 + 40); g.target.y = clamp(g.target.y, -1, 20); }
    void o; this.kick();
  }

  // ---------------------------------------------------------------------------------------------------------- loop / render
  resize() {
    if (this.fixedSize) { this.requestRender(); return; } // a recording owns the drawing buffer size
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.requestRender();
  }
  requestRender() { this.needsRender = true; this.kick(); }
  kick() { if (!this.rafId && !this.disposed) this.rafId = requestAnimationFrame(t => this.tick(t)); }

  tick(now) {
    this.rafId = 0; if (this.disposed) return;
    const dt = this.lastT ? clamp((now - this.lastT) / 1000, 0, .08) : .016; this.lastT = now;
    let active = false;
    // transition
    if (this.tween) {
      const tw = this.tween, k = clamp((performance.now() - tw.t0) / tw.duration, 0, 1), e = ease(k), T = this.THREE;
      this.camera.position.lerpVectors(tw.from.pos, tw.to.pos, e);
      this.camera.quaternion.slerpQuaternions(tw.from.quat, tw.to.quat, e);
      const fov = tw.from.fov + (tw.to.fov - tw.from.fov) * e; if (Math.abs(fov - this.camera.fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
      this.camera.updateMatrixWorld(); void T;
      if (k >= 1) { const d = tw.done; this.tween = null; d?.(); } else active = true;
      this.needsRender = true;
    }
    // الاستمرار بعد رفع الإصبع (يتباطأ أسيًّا) ثم تقريب الكاميرا من الهدف بنعومة
    if (this.mode !== 'walk' && !this.tween) {
      if (this.inertia && this.pointers.size === 0) {
        const g = this.goalOrbit(), iv = this.inertia;
        g.az += iv.vAz * dt; g.el = clamp(g.el + iv.vEl * dt, 2 * DEG, 89.5 * DEG);
        const k = Math.exp(-dt * 4.2); iv.vAz *= k; iv.vEl *= k;
        if (Math.hypot(iv.vAz, iv.vEl) < .02) this.inertia = null;
        active = true;
      }
      if (this.goal) {
        const o = this.orbit, g = this.goal, a = 1 - Math.exp(-dt * 18);
        o.az += (g.az - o.az) * a; o.el += (g.el - o.el) * a; o.dist += (g.dist - o.dist) * a; o.target.lerp(g.target, a);
        this.applyOrbitCamera(); this.needsRender = true;
        const done = Math.abs(g.az - o.az) < 1e-4 && Math.abs(g.el - o.el) < 1e-4 && Math.abs(g.dist - o.dist) / g.dist < 1e-4 && o.target.distanceTo(g.target) < 1e-4;
        if (done && !this.inertia && this.pointers.size === 0) { o.az = g.az; o.el = g.el; o.dist = g.dist; o.target.copy(g.target); this.applyOrbitCamera(); this.goal = null; } else active = true;
      }
    }
    // walking
    if (this.mode === 'walk' && !this.tween) {
      const w = this.walk, i = w.input, ks = w.keys;
      const fwd = (ks.has('f') ? 1 : 0) - (ks.has('b') ? 1 : 0) + i.forward, side = (ks.has('r') ? 1 : 0) - (ks.has('l') ? 1 : 0) + i.strafe, turn = (ks.has('tr') ? 1 : 0) - (ks.has('tl') ? 1 : 0) + i.turn;
      const sp = w.speed * (i.run ? 1.8 : 1);
      if (turn) { w.yaw += turn * 1.7 * dt; this.needsRender = true; }
      if (fwd || side) { const len = Math.hypot(fwd, side) || 1; this.walkStep(fwd / len * sp * dt, side / len * sp * dt); this.needsRender = true; }
      if (w.targetFloor !== undefined && Math.abs(w.targetFloor - w.floor) > 1e-3) { w.floor += (w.targetFloor - w.floor) * Math.min(1, dt * 12); this.needsRender = true; }
      if (this.needsRender) this.applyPose(this.walkPose());
      active = active || !!(fwd || side || turn) || Math.abs((w.targetFloor ?? w.floor) - w.floor) > 1e-3;
      if (fwd || side || turn) this.emit('walk');
    }
    this.perfWatch(now, active || !!this.tween);
    if (this.needsRender) { this.needsRender = false; this.renderNow(); }
    if (active) this.kick();
  }

  renderNow() {
    if (this.lost || !this.renderer) return;
    this.sky.position.copy(this.camera.position);
    if (this.mode === 'walk') { const lv = this.built?.levels[this.walk.level]; this.lamp.position.set(this.camera.position.x, (lv ? lv.elevation + lv.height - .55 : this.camera.position.y + 1), this.camera.position.z); }
    const t0 = performance.now();
    this.renderer.render(this.scene, this.projectionCamera());
    this.frameMs = performance.now() - t0;
  }

  /**
   * لقطات العرض الثلاث (واجهة الشارع، منظور الركن، منظور علوي مائل) بكاميرا مستقلة على نفس المشهد ونفس إصدار المستند:
   * جولة العميل وكاميرته لا تتحركان. front: جهة الشارع الرئيسية (n/s/e/w). يعيد [{ id, label, dataUrl, position, target }].
   */
  captureProjectViews(front, { type = 'image/png' } = {}) {
    if (this.lost || !this.renderer || !this.built?.bounds) throw Error('المشهد غير جاهز للتصوير');
    const el = this.renderer.domElement, aspect = el.width / el.height, cam = this.camera.clone();
    const LABEL = { street: 'واجهة الشارع', corner: 'منظور الركن', overview: 'منظور علوي مائل' }, out = [];
    for (const shot of projectViews(this.built.bounds, front, aspect, this.camera.fov)) {
      cam.position.set(shot.position.x, shot.position.y, shot.position.z); cam.lookAt(shot.target.x, shot.target.y, shot.target.z);
      Object.assign(cam, { aspect, fov: shot.fov, near: shot.near, far: Math.max(shot.far, this.camera.far) }); // السماء خارج كرة المبنى: لا تُقص cam.updateProjectionMatrix();
      this.sky.position.copy(cam.position); this.renderer.render(this.scene, cam);
      out.push({ id: shot.id, label: LABEL[shot.id], dataUrl: el.toDataURL(type), position: shot.position, target: shot.target });
    }
    this.renderNow(); // يعود المشهد إلى كاميرا الجولة
    return out;
  }

  /** لقطة المدخل: أمام باب المدخل الرئيسي على مستوى النظر (1.6 م) على بعد 3.2 م نحو الشارع، بكاميرا مستقلة كذلك. */
  captureEntryView(doc, front, { type = 'image/png', distance = 3.2 } = {}) { // داخل الفناء الأمامي: السور على 4 م يحجب ما وراءه
    if (this.lost || !this.renderer || !this.built?.bounds) throw Error('المشهد غير جاهز للتصوير');
    const o = (doc.openings || []).find(x => x.entry) || null, w = o && doc.walls.find(x => x.id === o.wall);
    if (!w) throw Error('لا باب مدخل في المستند');
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, p = { x: w.a.x + (w.b.x - w.a.x) * o.at / L, y: w.a.y + (w.b.y - w.a.y) * o.at / L };
    const out = { s: [0, -1], n: [0, 1], e: [1, 0], w: [-1, 0] }[front]; if (!out) throw Error('جهة الواجهة غير معروفة');
    const el = this.renderer.domElement, aspect = el.width / el.height, cam = this.camera.clone(), ground = this.built.levels?.[0]?.elevation ?? 0;
    // إحداثيات المشهد: +X شرق، +Y أعلى، -Z شمال (y المستند ↔ -z)
    cam.position.set(p.x + out[0] * distance, ground + 1.6, -(p.y + out[1] * distance)); cam.lookAt(p.x, ground + 1.5, -p.y);
    Object.assign(cam, { aspect, fov: 72, near: .1, far: Math.max(400, this.camera.far) }); cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position); this.renderer.render(this.scene, cam);
    const shot = { id: 'entry', label: 'لقطة المدخل', dataUrl: el.toDataURL(type) };
    this.renderNow();
    return shot;
  }

  stats() {
    const i = this.renderer.info;
    return { drawCalls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, frameMs: this.frameMs, meshes: this.built?.stats.meshes, sceneTriangles: this.built?.stats.triangles };
  }

  getState() {
    return { mode: this.mode, style: this.style, sun: { ...this.sunState }, selected: this.selected, section: this.sectionHeight, levels: this.built?.levels.map(l => ({ id: l.id, name: l.name, visible: l.group.visible })) || [], walk: this.mode === 'walk' ? { x: this.walk.x, y: this.walk.y, level: this.built?.levels[this.walk.level]?.id, room: this.built?.roomAt(this.walk.x, this.walk.y, this.walk.level)?.key || null } : null, contextLost: this.lost };
  }
  emit(type, detail) { try { this.onState?.({ type, detail, state: this.getState() }); } catch { /* UI errors must not break rendering */ } }

  /** High resolution still. Resolves a PNG Blob. */
  capturePNG(scale = 2) {
    return new Promise((resolve, reject) => {
      const r = this.renderer, c = this.canvas, w = this.container.clientWidth, h = this.container.clientHeight, pr = r.getPixelRatio();
      try {
        const max = r.capabilities.maxTextureSize || 4096, s = Math.min(scale, max / Math.max(w, h));
        r.setPixelRatio(s); r.setSize(w, h, false);
        this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
        r.render(this.scene, this.projectionCamera());
        c.toBlob(blob => { r.setPixelRatio(pr); r.setSize(w, h, false); this.requestRender(); blob ? resolve(blob) : reject(new Error('capture failed')); }, 'image/png');
      } catch (err) { r.setPixelRatio(pr); r.setSize(w, h, false); reject(err); }
    });
  }

  /**
   * Supersampled still («لقطة عالية الجودة»): renders at `scale × ss` the pane size with a 4096 shadow map (twice the
   * interactive resolution over the same frustum), then box-filters down to `scale ×` (so edges, thin frames and texture detail are anti-aliased beyond MSAA).
   * Resolves { blob, width, height, renderMs }. The interactive settings are restored afterwards.
   */
  async captureHQ({ scale = 2, ss = 2, shadowSize = 4096, maxSide = 6144 } = {}) {
    const r = this.renderer, T = this.THREE, gl = r.getContext(), w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    const pr = r.getPixelRatio(), sh = this.sun.shadow, oldSize = sh.mapSize.x, oldRadius = sh.radius;
    const limit = Math.min(maxSide, r.capabilities.maxTextureSize || 4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096, ...(gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096]));
    const k = Math.max(1, Math.min(scale * ss, limit / Math.max(w, h))), outK = Math.min(scale, k);
    const t0 = performance.now();
    try {
      if (this.shadowsOn && this.sun.castShadow) {
        sh.mapSize.set(shadowSize, shadowSize); sh.radius = 4; if (sh.map) { sh.map.dispose(); sh.map = null; }
        this._hqFrustum = true;
      }
      this.markShadowDirty();
      r.setPixelRatio(k); r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      this.sky.position.copy(this.camera.position);
      r.render(this.scene, this.projectionCamera());
      const out = document.createElement('canvas'); out.width = Math.round(w * outK); out.height = Math.round(h * outK);
      const ctx = out.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      // halve in steps (each step a 2×2 box filter) so the downsample really averages every rendered pixel
      let src = this.canvas, sw = src.width, shh = src.height;
      while (sw / 2 >= out.width * 1.01) { const c = document.createElement('canvas'); c.width = Math.round(sw / 2); c.height = Math.round(shh / 2); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, sw, shh, 0, 0, c.width, c.height); src = c; sw = c.width; shh = c.height; }
      ctx.drawImage(src, 0, 0, sw, shh, 0, 0, out.width, out.height);
      const renderMs = performance.now() - t0;
      const blob = await new Promise(res => out.toBlob(res, 'image/png'));
      if (!blob) throw new Error('capture failed');
      return { blob, width: out.width, height: out.height, renderMs };
    } finally {
      if (this._hqFrustum !== undefined) { sh.mapSize.set(oldSize, oldSize); sh.radius = oldRadius; if (sh.map) { sh.map.dispose(); sh.map = null; } this._hqFrustum = undefined; this.fitShadow(); }
      r.setPixelRatio(pr); r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.markShadowDirty(); this.requestRender();
      void T;
    }
  }

  /** Fix the drawing buffer (e.g. 1920×1080 for a recorded tour); the canvas keeps its on-screen box (object-fit: contain). null restores. */
  setFixedSize(size) {
    const r = this.renderer;
    if (size) {
      this.fixedSize = { w: size.w, h: size.h, pr: r.getPixelRatio() };
      r.setPixelRatio(1); r.setSize(size.w, size.h, false); this.canvas.style.objectFit = 'contain'; this.canvas.style.background = '#000';
      this.camera.aspect = size.w / size.h; this.camera.updateProjectionMatrix();
    } else if (this.fixedSize) {
      this.fixedSize = null; this.canvas.style.objectFit = ''; this.canvas.style.background = ''; this.resize();
    }
    this.requestRender();
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.rafId);
    this.removeKeys(); (this._unbind || []).forEach(f => f()); this.ro?.disconnect(); if (this._rs) globalThis.removeEventListener('resize', this._rs);
    this.clearHighlight(); this.clearSection();
    this.clearInspectionMaterials();
    if (this.built) { this.scene.remove(this.built.group); this.built.dispose(); this.built = null; }
    this.envTarget?.dispose(); this.pmrem.dispose(); this.sky.geometry.dispose(); this.sky.material.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss?.(); this.canvas.remove();
  }
}

export default DrawViewer;
