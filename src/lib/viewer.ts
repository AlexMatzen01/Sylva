// Three.js viewport: skinned meshes driven by the exported skeleton, debug views, bone overlay, labels.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { toRGBAFlipped, type BarkTextures, type Image2D, type LeafTextures } from './textures';
import type { TreeModel } from './treeGen';
import { createWindSolver, type WindParams, type WindSolver } from './wind';

export type ViewMode = 'beauty' | 'normals' | 'depth' | 'albedo' | 'levels' | 'wire';

export interface ViewSettings {
  mode: ViewMode;
  showSkeleton: boolean;
  showLabels: boolean;
  labelLevels: number;
  playWind: boolean;
  windSpeed: number;
  shadows: boolean;
  ground: boolean;
  grid: boolean;
  background: string;
  sunAzimuth: number;
  sunElevation: number;
  sunIntensity: number;
  envIntensity: number;
  exposure: number;
  autoRotate: boolean;
  bumpScale: number;
}

export const DEFAULT_VIEW: ViewSettings = {
  mode: 'beauty', showSkeleton: false, showLabels: false, labelLevels: 1, playWind: true, windSpeed: 1, shadows: true,
  ground: true, grid: false, background: 'dusk', sunAzimuth: 40, sunElevation: 48, sunIntensity: 3.2, envIntensity: 0.7,
  exposure: 1, autoRotate: false, bumpScale: 1,
};

export const BACKGROUNDS: Record<string, { label: string; top: string; bottom: string; ground: string }> = {
  dusk: { label: 'Dusk', top: '#1b2a3a', bottom: '#586c6a', ground: '#2c3a2a' },
  day: { label: 'Day', top: '#6fa8dc', bottom: '#d7e8f2', ground: '#5b7a3c' },
  sunset: { label: 'Sunset', top: '#3a2850', bottom: '#f09a5a', ground: '#3d3326' },
  studio: { label: 'Studio', top: '#2a2d33', bottom: '#4a4f58', ground: '#30343b' },
  night: { label: 'Night', top: '#05070d', bottom: '#162033', ground: '#151c17' },
  white: { label: 'White', top: '#f4f4f2', bottom: '#dcdcd8', ground: '#c9c9c4' },
  chroma: { label: 'Chroma', top: '#00b140', bottom: '#00b140', ground: '#00a038' },
};

const LEVEL_GLSL = `
vec3 levelColor(float l) { return 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + l * 0.16 + 0.02)); }
`;

function dataTexture(img: Image2D, srgb: boolean, repeat: boolean, aniso: number): THREE.DataTexture {
  const t = new THREE.DataTexture(toRGBAFlipped(img), img.width, img.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export class Viewer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
  private controls: OrbitControls;
  private sun = new THREE.DirectionalLight(0xfff1dd, 3);
  private hemi = new THREE.HemisphereLight(0xbfd8ff, 0x3a3326, 0.35);
  private groundMesh: THREE.Mesh;
  private grid: THREE.GridHelper;
  private envTex: THREE.Texture;
  private group = new THREE.Group();
  private bones: THREE.Bone[] = [];
  private skinned: THREE.SkinnedMesh[] = [];
  private model: TreeModel | null = null;
  private solver: WindSolver | null = null;
  private locals = new Float32Array(0);
  private settings: ViewSettings = { ...DEFAULT_VIEW };
  private wind: WindParams | null = null;
  private time = 0;
  private lastT = 0;
  private raf = 0;
  private mats: THREE.MeshStandardMaterial[] = [];
  private modeU = { value: 0 };
  private depthU = { value: new THREE.Vector2(0.1, 100) };
  private bark: THREE.MeshStandardMaterial | null = null;
  private leaf: THREE.MeshStandardMaterial | null = null;
  private lines: THREE.LineSegments | null = null;
  private pts: THREE.Points | null = null;
  private marker: THREE.Mesh;
  private markerLine: THREE.Line;
  private selected: number | null = null;
  private labelEl: HTMLDivElement;
  private labels: { el: HTMLDivElement; bone: number }[] = [];
  private resizeObs: ResizeObserver;
  private down = { x: 0, y: 0 };
  private frames = 0;
  private fpsT = 0;
  onFps?: (fps: number) => void;
  onPick?: (bone: number) => void;
  private radius = 10;
  private center = new THREE.Vector3(0, 5, 0);

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.outline = 'none';
    container.appendChild(this.renderer.domElement);

    this.labelEl = document.createElement('div');
    this.labelEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    container.appendChild(this.labelEl);

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environment = this.envTex;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.group);

    this.groundMesh = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: 0x2c3a2a, roughness: 1, metalness: 0 }));
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);
    this.grid = new THREE.GridHelper(40, 40, 0x7aa987, 0x3d5a47);
    (this.grid.material as THREE.Material).transparent = true;
    (this.grid.material as THREE.Material).opacity = 0.35;
    this.grid.position.y = 0.002;
    this.scene.add(this.grid);

    this.marker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, transparent: true, opacity: 0.95 }));
    this.marker.renderOrder = 20;
    this.marker.visible = false;
    this.markerLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), new THREE.LineBasicMaterial({ color: 0xffd060, depthTest: false }));
    this.markerLine.renderOrder = 21;
    this.markerLine.visible = false;
    this.scene.add(this.marker, this.markerLine);

    this.camera.position.set(12, 8, 14);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.51;
    this.controls.target.copy(this.center);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 4 && e.button === 0) this.pick(e);
    });

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.applySettings();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ───────────── public API ─────────────

  setSettings(s: ViewSettings) {
    this.settings = s;
    this.applySettings();
  }

  setWind(w: WindParams) {
    this.wind = w;
  }

  setModel(model: TreeModel) {
    this.disposeModel();
    this.model = model;
    const bones = model.bones.map((b) => {
      const o = new THREE.Bone();
      o.name = b.name;
      o.position.set(...b.localPos);
      o.quaternion.set(...b.localQuat);
      o.userData = { kind: b.kind, level: b.level, branch: b.branch };
      return o;
    });
    model.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
    this.bones = bones;
    this.group.add(bones[0]);
    this.group.updateMatrixWorld(true);
    const inverses = model.bones.map((b) => new THREE.Matrix4().fromArray(b.inverseBind));
    const skeleton = new THREE.Skeleton(bones, inverses);
    this.skinned = [];
    for (const m of model.meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(m.uvs, 2));
      g.setAttribute('tangent', new THREE.BufferAttribute(m.tangents, 4));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(m.skinIndices, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(m.skinWeights, 4));
      g.setAttribute('aLevel', new THREE.BufferAttribute(m.levels, 1));
      if (m.colors) g.setAttribute('color', new THREE.BufferAttribute(m.colors, 3));
      g.setIndex(new THREE.BufferAttribute(m.indices, 1));
      const mat = this.getMaterial(m.material);
      const sm = new THREE.SkinnedMesh(g, mat);
      sm.name = m.name;
      sm.frustumCulled = false;
      sm.castShadow = true;
      sm.receiveShadow = true;
      this.group.add(sm);
      sm.bind(skeleton, new THREE.Matrix4());
      this.skinned.push(sm);
    }
    this.solver = createWindSolver(model);
    this.locals = new Float32Array(model.bones.length * 4);

    // overlay geometry
    const n = model.bones.length;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    const lc = new Float32Array(n * 6);
    const pc = new Float32Array(n * 3);
    const col = new THREE.Color();
    model.bones.forEach((b, i) => {
      const lv = b.kind === 'leaf' || b.kind === 'leafcluster' ? 6 : Math.max(0, b.level);
      if (b.kind === 'leaf') col.setHSL(0.42, 0.75, 0.52);
      else if (b.kind === 'leafcluster') col.setHSL(0.52, 0.8, 0.58);
      else col.setHSL((0.08 + lv * 0.16) % 1, 0.9, 0.6);
      lc.set([col.r, col.g, col.b, col.r, col.g, col.b], i * 6);
      pc.set([col.r, col.g, col.b], i * 3);
    });
    lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 10;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
    this.pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true }));
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 11;
    this.scene.add(this.lines, this.pts);

    const b = model.bounds;
    const sx = b.max[0] - b.min[0], sy = Math.max(b.max[1], 0.5), sz = b.max[2] - b.min[2];
    this.radius = Math.max(0.6, Math.hypot(sx, sy, sz) * 0.5);
    this.center.set((b.max[0] + b.min[0]) / 2, Math.max(0.2, sy * 0.45), (b.max[2] + b.min[2]) / 2);
    this.fitShadow();
    this.rebuildLabels();
    this.applySettings();
    this.applyWindFrame(true);
    this.setSelected(this.selected !== null && this.selected < n ? this.selected : null);
  }

  /** Framing: call after the first model or when the user asks to re-centre. */
  frame() {
    const d = this.radius / Math.sin((this.camera.fov * Math.PI) / 360) * 0.95;
    const dir = new THREE.Vector3(0.6, 0.28, 0.75).normalize();
    this.camera.position.copy(this.center).addScaledVector(dir, d);
    this.controls.target.copy(this.center);
    this.controls.minDistance = Math.max(0.1, this.radius * 0.05);
    this.controls.maxDistance = this.radius * 8;
    this.camera.near = Math.max(0.02, this.radius * 0.01);
    this.camera.far = this.radius * 30;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setTextures(bark: BarkTextures | null, leaf: LeafTextures | null) {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const dispose = (m: THREE.MeshStandardMaterial | null) => {
      if (!m) return;
      for (const t of [m.map, m.normalMap, m.aoMap, m.roughnessMap]) t?.dispose();
    };
    if (bark) {
      const m = this.getMaterial('bark');
      dispose(m);
      m.map = dataTexture(bark.albedo, true, true, aniso);
      m.normalMap = dataTexture(bark.normal, false, true, aniso);
      const orm = dataTexture(bark.orm, false, true, aniso);
      m.aoMap = orm;
      m.roughnessMap = orm;
      m.color.set(0xffffff);
      m.roughness = 1;
      m.needsUpdate = true;
    }
    if (leaf) {
      const m = this.getMaterial('leaf');
      dispose(m);
      m.map = dataTexture(leaf.albedo, true, false, aniso);
      m.normalMap = dataTexture(leaf.normal, false, false, aniso);
      const orm = dataTexture(leaf.orm, false, false, aniso);
      m.aoMap = orm;
      m.roughnessMap = orm;
      m.color.set(0xffffff);
      m.roughness = 1;
      m.needsUpdate = true;
    }
    this.applySettings();
  }

  setSelected(i: number | null) {
    this.selected = i;
    const ok = i !== null && this.model && i >= 0 && i < this.model.bones.length;
    this.marker.visible = !!ok;
    this.markerLine.visible = !!ok;
    if (ok) this.updateMarker();
  }

  focusBone(i: number) {
    if (!this.model || !this.bones[i]) return;
    const p = new THREE.Vector3().setFromMatrixPosition(this.bones[i].matrixWorld);
    this.controls.target.lerp(p, 1);
    const off = this.camera.position.clone().sub(this.controls.target);
    const want = Math.max(this.radius * 0.35, 1.2);
    off.setLength(Math.min(off.length(), want));
    this.camera.position.copy(this.controls.target).add(off);
    this.controls.update();
  }

  screenshot(): string {
    this.renderOnce();
    return this.renderer.domElement.toDataURL('image/png');
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.disposeModel();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelEl.remove();
  }

  // ───────────── internals ─────────────

  private getMaterial(kind: 'bark' | 'leaf'): THREE.MeshStandardMaterial {
    const existing = kind === 'bark' ? this.bark : this.leaf;
    if (existing) return existing;
    const m = new THREE.MeshStandardMaterial({
      color: kind === 'bark' ? 0x6a5242 : 0x3f7a2a, roughness: 0.9, metalness: 0,
      ...(kind === 'leaf' ? { side: THREE.DoubleSide, alphaTest: 0.5, vertexColors: true, alphaToCoverage: true } : {}),
    });
    m.name = kind === 'bark' ? 'M_Bark' : 'M_Leaf';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uMode = this.modeU;
      shader.uniforms.uDepth = this.depthU;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLevel;\nvarying float vLevel;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLevel = aLevel;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uMode;\nuniform vec2 uDepth;\nvarying float vLevel;\n${LEVEL_GLSL}`)
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          if (uMode > 0.5) {
            vec3 dbg = vec3(0.0);
            if (uMode < 1.5) { dbg = inverseTransformDirection(normal, viewMatrix) * 0.5 + 0.5; }
            else if (uMode < 2.5) { float d = (vViewPosition.z - uDepth.x) / max(uDepth.y - uDepth.x, 0.001); dbg = vec3(clamp(1.0 - d, 0.0, 1.0)); }
            else if (uMode < 3.5) { dbg = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2)); }
            else { dbg = levelColor(vLevel) * (0.55 + 0.45 * clamp(dot(normalize(normal), vec3(0.3, 0.6, 0.7)) * 0.5 + 0.5, 0.0, 1.0)); }
            gl_FragColor = vec4(dbg, gl_FragColor.a);
          }`,
        );
    };
    if (kind === 'bark') this.bark = m;
    else this.leaf = m;
    this.mats.push(m);
    return m;
  }

  private disposeModel() {
    for (const sm of this.skinned) {
      sm.geometry.dispose();
      this.group.remove(sm);
    }
    this.skinned = [];
    if (this.bones[0]) this.group.remove(this.bones[0]);
    this.bones = [];
    if (this.lines) { this.scene.remove(this.lines); this.lines.geometry.dispose(); this.lines = null; }
    if (this.pts) { this.scene.remove(this.pts); this.pts.geometry.dispose(); this.pts = null; }
    this.labels.forEach((l) => l.el.remove());
    this.labels = [];
  }

  private applySettings() {
    const s = this.settings;
    const bg = BACKGROUNDS[s.background] ?? BACKGROUNDS.dusk;
    this.container.style.background = `linear-gradient(180deg, ${bg.top} 0%, ${bg.bottom} 100%)`;
    (this.groundMesh.material as THREE.MeshStandardMaterial).color.set(bg.ground);
    this.scene.fog = new THREE.Fog(new THREE.Color(bg.top).lerp(new THREE.Color(bg.bottom), 0.5), this.radius * 2.2, this.radius * 7 + 25);
    this.groundMesh.visible = s.ground;
    this.grid.visible = s.grid;
    this.renderer.toneMappingExposure = s.exposure;
    this.renderer.shadowMap.enabled = s.shadows;
    this.sun.castShadow = s.shadows;
    this.sun.intensity = s.sunIntensity;
    this.scene.environmentIntensity = s.envIntensity;
    const az = (s.sunAzimuth * Math.PI) / 180, el = (s.sunElevation * Math.PI) / 180;
    const d = Math.max(this.radius * 3, 20);
    this.sun.position.set(Math.cos(el) * Math.cos(az) * d, Math.sin(el) * d, Math.cos(el) * Math.sin(az) * d).add(this.center);
    this.sun.target.position.copy(this.center);
    this.controls.autoRotate = s.autoRotate;
    this.controls.autoRotateSpeed = 1.2;
    const modeIdx = { beauty: 0, wire: 0, normals: 1, depth: 2, albedo: 3, levels: 4 }[s.mode];
    this.modeU.value = modeIdx;
    for (const m of this.mats) {
      m.wireframe = s.mode === 'wire';
      if (m.normalMap) m.normalScale.set(s.bumpScale, s.bumpScale);
      if (s.mode !== 'beauty') m.alphaToCoverage = false;
      else if (m === this.leaf) m.alphaToCoverage = true;
    }
    if (this.lines) this.lines.visible = s.showSkeleton;
    if (this.pts) this.pts.visible = s.showSkeleton;
    this.labelEl.style.display = s.showLabels ? 'block' : 'none';
    if (this.model) this.rebuildLabels();
  }

  private fitShadow() {
    const r = this.radius * 1.15;
    const c = this.sun.shadow.camera;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r;
    c.near = 0.1; c.far = Math.max(this.radius * 6, 60);
    c.updateProjectionMatrix();
  }

  private rebuildLabels() {
    this.labels.forEach((l) => l.el.remove());
    this.labels = [];
    if (!this.model || !this.settings.showLabels) return;
    const max = 90;
    const lv = this.settings.labelLevels;
    this.model.bones.forEach((b, i) => {
      if (this.labels.length >= max) return;
      const isStruct = b.kind === 'root' || b.kind === 'trunk' || b.kind === 'limb' || b.kind === 'frond' || b.kind === 'branch' || b.kind === 'twig' || b.kind === 'sprig' || b.kind === 'rootlet';
      if (!isStruct) return;
      const lvl = b.kind === 'root' ? 0 : b.level;
      if (lvl > lv) return;
      if (b.kind !== 'root' && b.kind !== 'trunk' && !b.name.endsWith('_S00') && lv < 3) return;
      const el = document.createElement('div');
      el.textContent = b.name;
      el.style.cssText = 'position:absolute;left:0;top:0;padding:1px 5px;border-radius:4px;font:500 10px/14px ui-monospace,SFMono-Regular,Menlo,monospace;color:#eafff0;background:rgba(8,16,12,.72);border:1px solid rgba(120,255,170,.35);white-space:nowrap;will-change:transform;backdrop-filter:blur(2px)';
      this.labelEl.appendChild(el);
      this.labels.push({ el, bone: i });
    });
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private applyWindFrame(force = false) {
    if (!this.solver || !this.wind || !this.model) return;
    if (!force && !this.settings.playWind) return;
    this.solver.sample(this.time, this.wind, this.locals);
    const L = this.locals;
    for (let i = 0; i < this.bones.length; i++) this.bones[i].quaternion.set(L[i * 4], L[i * 4 + 1], L[i * 4 + 2], L[i * 4 + 3]);
    this.group.updateMatrixWorld(true);
  }

  private updateOverlay() {
    if (!this.model) return;
    const model = this.model;
    if (this.lines && this.settings.showSkeleton) {
      const pa = (this.lines.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      const pp = (this.pts!.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < this.bones.length; i++) {
        const e = this.bones[i].matrixWorld.elements;
        const len = model.bones[i].length;
        pa[i * 6] = e[12]; pa[i * 6 + 1] = e[13]; pa[i * 6 + 2] = e[14];
        pa[i * 6 + 3] = e[12] + e[4] * len; pa[i * 6 + 4] = e[13] + e[5] * len; pa[i * 6 + 5] = e[14] + e[6] * len;
        pp[i * 3] = e[12]; pp[i * 3 + 1] = e[13]; pp[i * 3 + 2] = e[14];
      }
      this.lines.geometry.attributes.position.needsUpdate = true;
      this.pts!.geometry.attributes.position.needsUpdate = true;
    }
    if (this.marker.visible) this.updateMarker();
    if (this.settings.showLabels && this.labels.length) {
      const w = this.container.clientWidth, h = this.container.clientHeight;
      const v = new THREE.Vector3();
      for (const l of this.labels) {
        v.setFromMatrixPosition(this.bones[l.bone].matrixWorld).project(this.camera);
        const vis = v.z < 1 && v.z > -1;
        l.el.style.display = vis ? 'block' : 'none';
        if (vis) l.el.style.transform = `translate(${((v.x * 0.5 + 0.5) * w + 8).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h - 7).toFixed(1)}px)`;
      }
    }
  }

  private updateMarker() {
    if (this.selected === null || !this.model) return;
    const b = this.bones[this.selected];
    if (!b) return;
    const e = b.matrixWorld.elements;
    const len = this.model.bones[this.selected].length;
    this.marker.position.set(e[12], e[13], e[14]);
    this.marker.scale.setScalar(Math.max(0.025, this.radius * 0.006));
    const pos = (this.markerLine.geometry.attributes.position as THREE.BufferAttribute);
    pos.setXYZ(0, e[12], e[13], e[14]);
    pos.setXYZ(1, e[12] + e[4] * len, e[13] + e[5] * len, e[14] + e[6] * len);
    pos.needsUpdate = true;
  }

  private pick(ev: PointerEvent) {
    if (!this.model || !this.skinned.length) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    const hits = rc.intersectObjects(this.skinned, false);
    const hit = hits.find((h) => h.face);
    if (!hit || !hit.face || !(hit.object as THREE.SkinnedMesh).isSkinnedMesh) return;
    const g = (hit.object as THREE.SkinnedMesh).geometry;
    const si = g.attributes.skinIndex as THREE.BufferAttribute;
    const sw = g.attributes.skinWeight as THREE.BufferAttribute;
    const v = hit.face.a;
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) if (sw.getComponent(v, k) > bw) { bw = sw.getComponent(v, k); best = si.getComponent(v, k); }
    this.onPick?.(best);
  }

  private renderOnce() {
    this.controls.update();
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.depthU.value.set(Math.max(0.05, dist - this.radius * 1.1), dist + this.radius * 1.1);
    this.renderer.render(this.scene, this.camera);
  }

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    if (this.settings.playWind && this.wind) {
      this.time += dt * this.settings.windSpeed;
      this.applyWindFrame();
    }
    this.updateOverlay();
    this.renderOnce();
    this.frames++;
    this.fpsT += dt;
    if (this.fpsT >= 0.5) {
      this.onFps?.(this.frames / this.fpsT);
      this.frames = 0;
      this.fpsT = 0;
    }
  }
}
