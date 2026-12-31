// Gemelo 3D: máquina animada por ejes, con husillos y acoples que giran según su paso, cubo de vistas,
// vista ortográfica o en perspectiva, trayectorias por capa, pieza STL y cordón depositado.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const IDX = { x: 0, y: 1, z: 2 }, DEG = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const VIEWS = { frente: [0, 0, 1], atras: [0, 0, -1], derecha: [1, 0, 0], izquierda: [-1, 0, 0], superior: [0, 1, 0], inferior: [0, -1, 0], iso: [1, 1, 1] };
const THEMES = {
  light: { bg: ['#bcd3ea', '#eef4fa'], grid: [0x95acc4, 0xbfd0e0], env: 0x3d78b8, travel: 0x8796a8, bad: 0xd23c3c, start: 0x23935a, stl: 0x4f87c9,
    mono: { base: 0x8e9aa7, gantry: 0x6d8097, beam: 0x9cadbf, carriage: 0x2f6fb0 }, beadCold: 0x5d5a58, beadClean: 0xa3abb3, weldL: 0.42, cube: ['#ffffff', '#3b4b5c', '#9fb3c8'], hemi: 0x8ea3b8 },
  dark: { bg: ['#1e2329', '#121418'], grid: [0x353b43, 0x24282d], env: 0x5b6672, travel: 0x5d636b, bad: 0xff5a5a, start: 0x4cc38a, stl: 0x6f9bd0,
    mono: { base: 0x4a4f56, gantry: 0x858b93, beam: 0xa9afb7, carriage: 0xd3d7dc }, beadCold: 0x6f6a66, beadClean: 0xc0c6cc, weldL: 0.6, cube: ['#2a3038', '#dfe4ea', '#55606c'], hemi: 0x30343a }
};

export class Viewer {
  constructor(el, cubeEl, cfg, onReady) {
    this.el = el; this.cfg = cfg; this.pose = { x: 0, y: 0, z: 0 }; this.theme = 'light'; this.invertWheel = false;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); el.prepend(r.domElement);
    r.toneMapping = THREE.NeutralToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; pm.dispose();
    this.camP = new THREE.PerspectiveCamera(35, 1, 0.01, 80); this.camO = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 120);
    this.T = V(0.95, -0.35, 0); this.q = new THREE.Quaternion(); this.d = 4; this.ortho = false; this.history = [];
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8ea3b8, 0.5); this.scene.add(this.hemi);
    const d1 = new THREE.DirectionalLight(0xffffff, 1.9); d1.position.set(2.6, 3.4, 2.2); d1.target.position.set(0.95, -0.4, 0); this.scene.add(d1, d1.target);
    d1.castShadow = true; d1.shadow.mapSize.set(2048, 2048); d1.shadow.bias = -0.0004; d1.shadow.normalBias = 0.002; Object.assign(d1.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 1, far: 8 });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.22 })); this.floor.rotation.x = -Math.PI / 2; this.floor.position.set(0.95, -1.179, 0); this.floor.receiveShadow = true; this.scene.add(this.floor);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.5); d2.position.set(-2.5, 1.5, -2); this.scene.add(d2);
    this.grid = new THREE.Group(); this.scene.add(this.grid);
    this.g = { base: new THREE.Group(), gantry: new THREE.Group(), beam: new THREE.Group(), carriage: new THREE.Group(), fijo: new THREE.Group(), muneca: new THREE.Group(), mc: new THREE.Group(), mb: new THREE.Group(), grata: new THREE.Group(), mv: new THREE.Group(), mu: new THREE.Group() }; this.pose = { x: 0, y: 0, z: 0, b: 0, c: 0, ...self.Efector.GUARDADA };
    this.scene.add(this.g.base, this.g.gantry); this.g.gantry.add(this.g.beam); this.g.beam.add(this.g.carriage); this.g.carriage.add(this.g.fijo, this.g.muneca); this.g.muneca.add(this.g.mc); this.g.mc.add(this.g.mb); this.g.carriage.add(this.g.grata); this.g.grata.add(this.g.mv); this.g.mv.add(this.g.mu);
    this.arc = new THREE.Mesh(new THREE.SphereGeometry(0.005, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
    this.arcLight = new THREE.PointLight(0xffb45a, 0, 0.16, 2); this.arcLight.position.y = 0.012; this.arc.add(this.arcLight); this.arc.visible = false; this.scene.add(this.arc);
    // Cordón depositado
    this.N = 80000; this.bead = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.3 }), this.N);
    this.bpos = new Float32Array(this.N * 3); this.limpio = new Uint8Array(this.N); this.brush = [];
    this.placa = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8b8f93, metalness: 0.75, roughness: 0.5 })); this.placa.castShadow = this.placa.receiveShadow = true; this.placa.visible = false; this.solidObj = new THREE.Group(); this.scene.add(this.placa, this.solidObj);
    this.bead.count = 0; this.bead.frustumCulled = false; this.bead.receiveShadow = true; this.scene.add(this.bead); this.heat = []; this.last = null; this.dummy = new THREE.Object3D();
    this.pathObj = new THREE.Group(); this.envObj = new THREE.Group(); this.pieceObj = new THREE.Group(); this.scene.add(this.pathObj, this.envObj, this.pieceObj);
    this.pivotMark = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0x2f6fb0, depthTest: false, transparent: true, opacity: 0.85 }));
    this.pivotMark.visible = false; this.pivotMark.renderOrder = 9; this.scene.add(this.pivotMark);
    this.layerView = { upTo: Infinity, only: false, travel: true }; this.spin = []; this.pilots = {}; this.dirty = true;
    this.setTheme('light');
    new ResizeObserver(() => this.resize()).observe(el); this.resize();
    this.setView('iso', { animate: false });
    this.initInput(); this.initCube(cubeEl);
    new GLTFLoader().load('assets/maquina.glb', gltf => {
      const meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
      for (const m of meshes) {
        let n = m, grp = null; while (n && !grp) { const k = (n.name || '').split('__')[0]; if (this.g[k]) grp = k; n = n.parent; }
        grp = grp || 'base'; const mu = /giro_([bcuv]|grata)_/.exec(m.name); if (mu) grp = mu[1] === 'grata' ? 'mu' : 'm' + mu[1]; m.geometry.applyMatrix4(m.matrixWorld); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.updateMatrix();
        m.geometry.computeVertexNormals(); m.userData.cad = m.material; m.userData.grp = grp; m.castShadow = m.receiveShadow = true;
        const pil = /piloto(verde|amarillo|rojo)/.exec(m.name); if (pil) { this.pilots[pil[1]] = m.material; m.material.emissive.copy(m.material.color); m.material.color.multiplyScalar(0.35); m.material.emissiveIntensity = 0; m.castShadow = false; }
        // Husillos, acoples y ejes de motor: el nombre trae el eje que los mueve y un punto de su línea (décimas de mm)
        const gm = /giro_(b|c|u|v|grata)_(-?\d+)_(-?\d+)_(-?\d+)/.exec(m.name);
        if (gm) { const c = V(+gm[2], +gm[3], +gm[4]).multiplyScalar(1e-4); m.geometry.translate(-c.x, -c.y, -c.z); if (gm[1] === 'grata') this.brush.push(m); if ('bc'.includes(gm[1])) this.pivM = c; else this.pivG = c; }
        const gi = /giro_([xyz])_(-?\d+)_(-?\d+)_(-?\d+)/.exec(m.name);
        if (gi) { const c = V(+gi[2], +gi[3], +gi[4]).multiplyScalar(1e-4); m.geometry.translate(-c.x, -c.y, -c.z); m.position.copy(c); this.spin.push({ m, a: gi[1] }); }
        m.userData.mono = new THREE.MeshStandardMaterial({ color: this.mono(grp), metalness: 0.4, roughness: 0.55 });
        m.material = this.byGroup ? m.userData.mono : m.userData.cad; this.g[grp].add(m);
      }
      this.setXray(this.xray);
      this.setConfig(this.cfg); this.setPose(this.pose);
      this.machineBox = new THREE.Box3().setFromObject(this.g.base).union(new THREE.Box3().setFromObject(this.g.gantry));
      this.fit(false); onReady && onReady();
    }, undefined, e => { console.error(e); onReady && onReady(e); });
    const loop = () => { requestAnimationFrame(loop); this.frame(); }; loop();
  }

  // ---------------- Apariencia ----------------
  setTheme(name) {
    this.dirty = true; this.scene.environmentIntensity = name === 'dark' ? 0.5 : 0.68;
    this.theme = name; const th = THEMES[name];
    const c = document.createElement('canvas'); c.width = 2; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, th.bg[0]); gr.addColorStop(1, th.bg[1]); g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; this.scene.background = tex;
    this.hemi.groundColor.set(th.hemi);
    this.grid.clear(); const gh = new THREE.GridHelper(6, 30, th.grid[0], th.grid[1]); gh.position.set(0.95, -1.178, 0); this.grid.add(gh);
    for (const [k, grp] of Object.entries(this.g)) for (const m of grp.children) if (m.userData.mono) m.userData.mono.color.set(this.mono(k));
    this.bead.material.needsUpdate = true;
    if (this.cube) this.buildCubeFaces();
    if (this.cfg) { this.setConfig(this.cfg); if (this.progData) this.setProgram(this.progData); if (this.pieceData) this.setPiece(this.pieceData); }
  }
  mono(k) { const m = THEMES[this.theme].mono; return m[k] ?? m.carriage; }
  /** Acabado real de cada pieza, o un color por conjunto móvil para explicar el mecanismo. */
  setByGroup(on) { this.byGroup = on; for (const g of Object.values(this.g)) for (const m of g.children) if (m.isMesh) m.material = on ? m.userData.mono : m.userData.cad; this.setXray(this.xray); }
  /** Pilotos del tablero: verde en marcha, amarillo en espera o pausa, rojo en alarma o paro. */
  setStatus(st) {
    if (st === this.status) return; this.status = st; const on = st === 'RUN' || st === 'HOMING' ? 'verde' : st === 'ESTOP' || st === 'ALARM' ? 'rojo' : 'amarillo';
    for (const [k, m] of Object.entries(this.pilots)) m.emissiveIntensity = k === on ? 2.2 : 0; this.dirty = true;
  }
  /** Máquina translúcida para ver la pieza y las trayectorias a través del pórtico. */
  setXray(on) {
    this.xray = !!on; this.renderer.shadowMap.needsUpdate = this.dirty = true; this.floor.visible = !this.xray;
    for (const g of Object.values(this.g)) for (const m of g.children) if (m.isMesh) for (const mat of [m.userData.cad, m.userData.mono]) {
      if (!mat) continue; mat.transparent = this.xray; mat.opacity = this.xray ? 0.14 : 1; mat.depthWrite = !this.xray; mat.needsUpdate = true;
    }
  }

  // ---------------- Cinemática ----------------
  /** Matriz que lleva coordenadas de máquina [mm] al mundo CAD [m]. */
  machineMatrix() {
    const M = this.cfg.machine, e = new Array(16).fill(0), t = [0, 0, 0];
    for (const a of ['x', 'y', 'z']) { const ax = M.axes[a], r = IDX[ax.cadAxis], c = IDX[a]; e[c * 4 + r] = ax.sign / 1000; t[r] += (M.tipCad[r] - ax.cadPose * ax.sign) / 1000; }
    e[12] = t[0]; e[13] = t[1]; e[14] = t[2]; e[15] = 1; return new THREE.Matrix4().fromArray(e);
  }
  m2w(x, y, z) { return V(x, y, z).applyMatrix4(this.mm); }
  setConfig(cfg) {
    this.cfg = cfg; this.mm = this.machineMatrix(); const ax = cfg.machine.axes; this.envObj.clear();
    const box = new THREE.Box3().setFromPoints([this.m2w(ax.x.min, ax.y.min, ax.z.min), this.m2w(ax.x.max, ax.y.max, ax.z.max)]);
    const h = new THREE.Box3Helper(box, THEMES[this.theme].env); h.material.transparent = true; h.material.opacity = 0.7; this.envObj.add(h);
    const s = cfg.sustrato; this.placa.visible = !!(s && s.activo);
    if (this.placa.visible) { const p = this.m2w(s.x, s.y, s.espesor / 2), q = this.m2w(s.x + s.L, s.y + s.W, s.espesor * 1.5); this.placa.position.copy(p); this.placa.scale.set(Math.abs(q.x - p.x), Math.abs(q.y - p.y), Math.abs(q.z - p.z)); }
    const w = cfg.machine.muneca, on = !!(w && w.activa); this.g.fijo.visible = !on; this.g.muneca.visible = on;
    if (on && this.pivM) { this.g.muneca.position.y = ((w.L - w.dz) - 90) / 1000; this.g.mc.position.copy(this.pivM); this.g.mb.scale.y = w.L / 130; }
    if (this.pivG) { const g = cfg.machine.grata; this.g.grata.position.set((g.dy - 207) / 1000, (g.L + g.dz - 90) / 1000, g.dx / 1000); this.g.mv.position.copy(this.pivG); }
    this.envBox = box; this.setPose(this.pose); this.renderer.shadowMap.needsUpdate = this.dirty = true;
  }
  /** Posición recibida (10 Hz). El cuadro la recorre de forma continua para que el movimiento no salte. */
  goTo(p) {
    const now = performance.now(), d = Math.hypot(p.x - this.pose.x, p.y - this.pose.y, p.z - this.pose.z) + Math.abs((p.b || 0) - this.pose.b) + Math.abs((p.c || 0) - this.pose.c) + Math.abs((p.u ?? 90) - this.pose.u) + Math.abs((p.v ?? -90) - this.pose.v); if (d < 1e-4) { this.move = null; return; }
    if (!this.lastGo || now - this.lastGo > 600) this.setPose(p); else this.move = { a: { ...this.pose }, b: { ...p }, t0: now, ms: Math.min(200, now - this.lastGo) * 1.05 }; this.lastGo = now;
  }
  setPose(P) {
    this.dirty = true; this.renderer.shadowMap.needsUpdate = true;
    this.pose = { x: P.x, y: P.y, z: P.z, b: P.b || 0, c: P.c || 0, u: P.u ?? 90, v: P.v ?? -90 }; if (!this.cfg) return; const w = this.cfg.machine.muneca, p = self.Efector.ejes(this.pose, w); const ax = this.cfg.machine.axes, off = a => (p[a] - ax[a].cadPose) * ax[a].sign / 1000;
    const set = (g, a) => { g.position.set(0, 0, 0); g.position.setComponent(IDX[ax[a].cadAxis], off(a)); };
    set(this.g.gantry, 'y'); set(this.g.beam, 'z'); set(this.g.carriage, 'x');
    for (const s of this.spin) s.m.rotation[ax[s.a].cadAxis] = 2 * Math.PI * ax[s.a].sign * ((p[s.a] / (ax[s.a].lead || 5)) % 1);
    this.tip = this.m2w(P.x, P.y, P.z); this.arc.position.copy(this.tip);
    if (w && w.activa) { this.g.mc.rotation.y = this.pose.c * DEG; this.g.mb.rotation.x = this.pose.b * DEG; this.manguera(); }
    this.g.mv.rotation.y = this.pose.v * DEG; this.g.mu.rotation.x = this.pose.u * DEG; this.cableGrata();
  }
  /** Manguera de la pistola de la muñeca: sale por el lado contrario al motor B y pasa por la guía. */
  manguera() {
    const k = this.pose.b + '/' + this.pose.c; if (!this.pivM || k === this.mk) return; this.mk = k; const c = this.pose.c * DEG, b = this.pose.b * DEG, r = V(0, 1, 0), Q = v => v.applyEuler(new THREE.Euler(b, 0, 0)).applyAxisAngle(r, c).add(this.pivM);
    const A = Q(V(-0.03, 0.024, 0)), d = Q(V(-1, 0, 0)).sub(this.pivM), G = V(0.9237, 0.332, 0.098), M = A.clone().addScaledVector(d, 0.075).add(V(0, 0.03, 0)), N = M.clone().lerp(G, 0.35).add(V(-0.012, 0.09, 0));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([A, A.clone().addScaledVector(d, 0.03), M, N, G, G.clone().add(V(0.012, 0.05, 0.02))]), 48, 0.0085, 12);
    if (this.hose) { this.hose.geometry.dispose(); this.hose.geometry = g; }
    else { const m = this.hose = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.75 })); m.castShadow = true; m.userData.cad = m.material; m.userData.mono = new THREE.MeshStandardMaterial({ color: this.mono('muneca'), roughness: 0.55 }); this.g.muneca.add(m); this.setByGroup(!!this.byGroup); }
  }
  /** Cable del motor de la grata, del lado contrario al motor U, hasta la ménsula. */
  cableGrata() {
    const k = this.pose.u + '/' + this.pose.v; if (!this.pivG || k === this.gk) return; this.gk = k; const P = this.pivG, q = (x, y, z) => V(x, y, z).applyEuler(new THREE.Euler(this.pose.u * DEG, 0, 0)).applyAxisAngle(V(0, 1, 0), this.pose.v * DEG);
    const A = q(-0.006, 0.027, 0).add(P), d = q(-1, 0, 0), E = V(P.x - 0.0225, 0.243, P.z + 0.033), M = A.clone().addScaledVector(d, 0.036).add(V(0, 0.006, 0)), N = M.clone().lerp(E, 0.5).addScaledVector(d, 0.018);
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([A, M, N, E]), 32, 0.0028, 8);
    if (this.cable) { this.cable.geometry.dispose(); this.cable.geometry = g; }
    else { const m = this.cable = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.75 })); m.castShadow = true; m.userData.cad = m.material; m.userData.mono = new THREE.MeshStandardMaterial({ color: this.mono('grata'), roughness: 0.55 }); this.g.grata.add(m); this.setByGroup(!!this.byGroup); }
  }
  setGrata(on) { if (!!on !== !!this.grataOn) this.dirty = true; this.grataOn = !!on; }
  /** Los cordones que quedan bajo la grata pierden el óxido. */
  cepillar([x, y, z, b, c0, u, v]) {
    if (!this.bead.count) return; const g = self.Efector.grata({ x, y, z, b, c: c0, u, v }, this.cfg.machine.muneca, this.cfg.machine.grata);
    const o = this.m2w(g.x, g.y, g.z), a = g.a, r2 = ((this.cfg.machine.grata.radio + 3) / 1000) ** 2, B = this.bpos, th = THEMES[this.theme], c = new THREE.Color(th.beadClean); let n = 0;
    for (let i = 0, j = 0; i < this.bead.count; i++, j += 3) if (!this.limpio[i] && Math.abs((B[j + 1] - o.y) * a[2] + (B[j] - o.x) * a[1] + (B[j + 2] - o.z) * a[0]) < 0.008 && (B[j] - o.x) ** 2 + (B[j + 1] - o.y) ** 2 + (B[j + 2] - o.z) ** 2 < r2) { this.limpio[i] = 1; this.bead.setColorAt(i, c); n++; }
    if (n) { this.heat = this.heat.filter(h => !this.limpio[h.i]); this.bead.instanceColor.needsUpdate = this.dirty = true; }
  }
  /** Mientras imprime se ocultan la pieza translúcida y la trayectoria prevista: queda a la vista el cordón depositado. */
  setPrinting(on) { if (!!on === !!this.printing) return; this.printing = !!on; this.pathObj.visible = !on; for (const o of this.pieceObj.children) if (o.isMesh || o.isBox3Helper) o.visible = !on; this.dirty = true; }
  /** Encuadre de la impresión desde el lado de la pistola, donde la viga no tapa la pieza. */
  viewPrint() { const f = this.pieceFit(); if (!f) return; this.focus = 'piece'; this.saveView(); this.animateTo(f.T.clone().add(V(0, 0.03, 0)), this.viewQuat([-1, 0.62, 0.8]), Math.max(0.55, f.d * 1.5), 900); }
  setLite() { this.lite = true; this.renderer.shadowMap.enabled = false; this.renderer.setPixelRatio(1); this.resize(); this.scene.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) m.needsUpdate = true; }); this.dirty = true; }
  setArc(on) { if (on !== this.arc.visible) this.dirty = true; this.arc.visible = on; this.arcLight.intensity = on ? 0.09 : 0; }

  // ---------------- Trayectorias ----------------
  /** path: [x, y, z, arco, línea, capa, rápido] en coordenadas de máquina. */
  setProgram(prog) {
    this.progData = prog; this.pathObj.clear(); this.paths = null;
    this.solidObj.clear(); for (const q of prog && prog.solidos || []) { const a = this.m2w(...q.min), b = this.m2w(...q.max), m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z)), this.placa.material); m.position.copy(a).add(b).multiplyScalar(0.5); m.castShadow = m.receiveShadow = true; this.solidObj.add(m); }
    this.dirty = this.renderer.shadowMap.needsUpdate = true;
    const path = prog && prog.path; if (!path || !path.length) return;
    const th = THEMES[this.theme], cats = { weld: [], travel: [], bad: [], limpieza: [] }, starts = [];
    let g = null, p = null, prevWeld = false, maxL = 1;
    for (const s of path) {
      const q = [s[0] ?? (p && p[0]), s[1] ?? (p && p[1]), s[2] ?? (p && p[2])];
      const weld = s[3] && !s[6], bad = s[3] && s[6], L = s[5] || 0; maxL = Math.max(maxL, L);
      if (s.length > 7) { const h = s.slice(7); if (g && !s[6]) cats.limpieza.push({ a: g, b: h, L }); g = h; prevWeld = false; if (q.every(v => v != null)) p = q; continue; } g = null;
      if (p && q.every(v => v != null) && p.every(v => v != null)) {
        cats[bad ? 'bad' : weld ? 'weld' : 'travel'].push({ a: p, b: q, L });
        if (weld && !prevWeld) starts.push({ a: p, L });
      }
      prevWeld = weld; if (q.every(v => v != null)) p = q;
    }
    this.maxLayer = maxL; this.paths = {};
    const col = new THREE.Color();
    for (const [k, list] of Object.entries(cats)) {
      list.sort((u, v) => u.L - v.L);
      const pos = new Float32Array(list.length * 6), clr = new Float32Array(list.length * 6), first = new Array(maxL + 2).fill(-1);
      list.forEach((s, i) => {
        const a = this.m2w(...s.a), b = this.m2w(...s.b); pos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
        if (k === 'weld') col.setHSL(0.6 - 0.53 * (maxL > 1 ? (s.L - 1) / (maxL - 1) : 0), 0.75, th.weldL); else col.set(k === 'bad' ? th.bad : k === 'limpieza' ? 0x12a594 : th.travel);
        clr.set([col.r, col.g, col.b, col.r, col.g, col.b], i * 6); if (first[s.L] < 0) first[s.L] = i;
      });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(clr, 3));
      const mat = k === 'travel' ? new THREE.LineDashedMaterial({ vertexColors: true, dashSize: 0.004, gapSize: 0.003, transparent: true, opacity: 0.8 }) : new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false });
      const obj = new THREE.LineSegments(geo, mat); if (k === 'travel') obj.computeLineDistances(); obj.renderOrder = 2;
      this.pathObj.add(obj); this.paths[k] = { obj, list, first, per: 2 };
    }
    const sp = new Float32Array(starts.length * 3); starts.sort((u, v) => u.L - v.L).forEach((s, i) => { const a = this.m2w(...s.a); sp.set([a.x, a.y, a.z], i * 3); });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const so = new THREE.Points(sg, new THREE.PointsMaterial({ color: th.start, size: 6, sizeAttenuation: false }));
    const sf = new Array(maxL + 2).fill(-1); starts.forEach((s, i) => { if (sf[s.L] < 0) sf[s.L] = i; });
    this.pathObj.add(so); this.paths.starts = { obj: so, list: starts, first: sf, per: 1 };
    this.setLayerView(this.layerView);
  }
  setLayerView(v) {
    if (v !== this.layerView) this.setPrinting(false);
    this.dirty = true;
    this.layerView = { ...this.layerView, ...v }; if (!this.paths) return; const { upTo, only, travel } = this.layerView;
    const N = Math.min(upTo, this.maxLayer);
    for (const [k, P] of Object.entries(this.paths)) {
      const idx = L => { for (let l = L; l <= this.maxLayer + 1; l++) if (P.first[l] >= 0) return P.first[l]; return P.list.length; };
      const end = idx(N + 1), start = only ? idx(N) : 0;
      P.obj.geometry.setDrawRange(start * P.per, Math.max(0, end - start) * P.per);
      P.obj.visible = k !== 'travel' || travel;
    }
  }
  /** Pieza: origen (triedro), caja envolvente y malla STL opcional (coordenadas de pieza). */
  setPiece(d) {
    this.printing = false; this.pathObj.visible = true;
    this.dirty = true;
    this.pieceData = d; this.pieceObj.clear(); if (!d) return; const th = THEMES[this.theme], o = d.offset;
    const ax = [[30, 0, 0, 0xd04545], [0, 30, 0, 0x2e9b57], [0, 0, 30, 0x2f6fb0]];
    for (const [x, y, z, c] of ax) {
      const g = new THREE.BufferGeometry().setFromPoints([this.m2w(o.x, o.y, o.z), this.m2w(o.x + x, o.y + y, o.z + z)]);
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, depthTest: false })); l.renderOrder = 5; this.pieceObj.add(l);
    }
    if (d.bbox) {
      const b = new THREE.Box3().setFromPoints([this.m2w(d.bbox.min[0] + o.x, d.bbox.min[1] + o.y, o.z), this.m2w(d.bbox.max[0] + o.x, d.bbox.max[1] + o.y, d.bbox.max[2] + o.z)]);
      const h = new THREE.Box3Helper(b, th.start); h.material.transparent = true; h.material.opacity = 0.45; this.pieceObj.add(h); this.pieceBox = b;
    } else this.pieceBox = null;
    if (d.stl && d.showStl !== false) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(d.stl, 3)); geo.computeVertexNormals();
      const M = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).premultiply(this.mm);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: th.stl, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6 }));
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(M); this.pieceObj.add(mesh);
    }
  }

  // ---------------- Cordón ----------------
  beadClear() { this.dirty = true; this.bead.count = 0; this.heat = []; this.limpio.fill(0); this.last = null; this.bead.instanceMatrix.needsUpdate = true; }
  beadStart(p) { this.last = p; }
  beadAdd(p, hot = true) {
    const a = this.last; this.last = p; if (!a || this.bead.count >= this.N) return;
    const pr = this.cfg.process, h = pr.layerH || 2.3, w = 2.6 * h, dz = (pr.standoff ?? h) + h / 2;   // cordón bajo la punta: separación + media capa
    const ab = q => { const u = self.Efector.eje(q[3], q[4]); return this.m2w(q[0] - u[0] * dz, q[1] - u[1] * dz, q[2] - u[2] * dz); }, A = ab(a), B = ab(p), len = A.distanceTo(B); if (len < 1e-6) return;
    this.dirty = true; const d = this.dummy, i = this.bead.count++;
    d.position.copy(A).add(B).multiplyScalar(0.5); d.lookAt(B); const inc = Math.abs(p[3] || 0) > 20 ? (w + 1.3 * h) / 2 : 0; this.bpos.set([d.position.x, d.position.y, d.position.z], i * 3); d.scale.set((inc || w) / 1000, (inc || 1.3 * h) / 1000, len * 1.03); d.updateMatrix();
    this.bead.setMatrixAt(i, d.matrix); this.bead.setColorAt(i, new THREE.Color(hot ? 0xffa24a : THEMES[this.theme].beadCold)); if (hot) this.heat.push({ i, t: performance.now() });
    this.bead.instanceMatrix.needsUpdate = true; this.bead.instanceColor.needsUpdate = true;
  }
  setBeads(list) { this.beadClear(); for (const b of list) { this.beadStart(b[0]); for (let i = 1; i < b.length; i++) this.beadAdd(b[i], false); } }

  // ---------------- Cámara ----------------
  basis() { return { right: V(1, 0, 0).applyQuaternion(this.q), up: V(0, 1, 0).applyQuaternion(this.q), back: V(0, 0, 1).applyQuaternion(this.q) }; }
  resize() { const w = this.el.clientWidth, h = this.el.clientHeight; if (w && h) this.renderer.setSize(w, h, false); }
  updateCam() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1, asp = w / h, { back } = this.basis();
    if (!this.ortho) { const c = this.camP; c.position.copy(this.T).addScaledVector(back, this.d); c.quaternion.copy(this.q); c.aspect = asp; c.near = this.d / 200; c.far = this.d * 30 + 10; c.updateProjectionMatrix(); this.cam = c; }
    else {
      const c = this.camO, hh = this.d * Math.tan(this.camP.fov / 2 * DEG);
      c.left = -hh * asp; c.right = hh * asp; c.top = hh; c.bottom = -hh; c.position.copy(this.T).addScaledVector(back, 40); c.quaternion.copy(this.q); c.near = 0.01; c.far = 90; c.updateProjectionMatrix(); this.cam = c;
    }
  }
  saveView() { this.history.push({ T: this.T.clone(), q: this.q.clone(), d: this.d }); if (this.history.length > 30) this.history.shift(); }
  animateTo(T, q, d, ms = 450) { this.follow = false; this.anim = { T0: this.T.clone(), q0: this.q.clone(), d0: this.d, T1: T, q1: q, d1: d, t0: performance.now(), ms }; this.onViewChange && this.onViewChange(); }
  viewQuat(dir) {
    const v = V(...dir).normalize(), up = Math.abs(v.x) < 1e-6 && Math.abs(v.z) < 1e-6 ? V(0, 0, v.y > 0 ? -1 : 1) : V(0, 1, 0);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(v, V(0, 0, 0), up));
  }
  /** Vista estándar o dirección [x, y, z] (lado desde el que se mira). */
  setView(name, { animate = true, fit = true } = {}) {
    const dir = Array.isArray(name) ? name : VIEWS[name]; if (!dir) return;
    const q = this.viewQuat(dir); this.saveView();
    const f = fit ? (this.focus === 'piece' && this.pieceFit() ? this.pieceFit() : this.fitParams()) : { T: this.T.clone(), d: this.d };
    if (animate) this.animateTo(f.T, q, f.d); else { this.q.copy(q); this.T.copy(f.T); this.d = f.d; }
  }
  fitParams() {
    const box = new THREE.Box3(); if (this.machineBox) box.union(this.machineBox); else box.setFromCenterAndSize(V(0.95, -0.35, 0), V(1.4, 1.6, 1.2));
    const s = box.getBoundingSphere(new THREE.Sphere()), asp = (this.el.clientWidth || 1) / (this.el.clientHeight || 1);
    const half = Math.min(this.camP.fov / 2 * DEG, Math.atan(Math.tan(this.camP.fov / 2 * DEG) * asp));
    return { T: s.center.clone(), d: s.radius / Math.sin(half) * 0.92 };
  }
  fit(animate = true) { this.focus = 'machine'; const f = this.fitParams(); this.saveView(); if (animate) this.animateTo(f.T, this.q.clone(), f.d); else { this.T.copy(f.T); this.d = f.d; } }
  pieceFit() {
    const b = this.pieceBox || (this.paths ? new THREE.Box3().setFromObject(this.pathObj) : null); if (!b || b.isEmpty()) return null;
    const s = b.getBoundingSphere(new THREE.Sphere()); return { T: s.center.clone(), d: Math.max(0.15, s.radius / Math.sin(this.camP.fov / 2 * DEG) * 1.45) };
  }
  fitPiece() { const f = this.pieceFit(); if (!f) return this.fit(); this.focus = 'piece'; this.saveView(); this.animateTo(f.T, this.q.clone(), f.d); }
  previous() { const h = this.history.pop(); if (h) this.animateTo(h.T, h.q, h.d); }
  setOrtho(on) { this.ortho = on; this.onViewChange && this.onViewChange(); }
  setFollow(on) { this.follow = on; if (on) { this.saveView(); this.d = Math.min(this.d, 0.7); } }
  orbitBy(ax, ay, pivot = this.T) {
    const r = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -ax).multiply(new THREE.Quaternion().setFromAxisAngle(this.basis().right, -ay));
    this.q.premultiply(r).normalize(); this.T.sub(pivot).applyQuaternion(r).add(pivot); this.anim = null;
  }
  panBy(dx, dy) { const { right, up } = this.basis(), k = 2 * this.d * Math.tan(this.camP.fov / 2 * DEG) / (this.el.clientHeight || 1); this.T.addScaledVector(right, -dx * k).addScaledVector(up, dy * k); this.anim = null; }
  zoomAt(s, nx = 0, ny = 0) {
    const { right, up } = this.basis(), hh = this.d * Math.tan(this.camP.fov / 2 * DEG), hw = hh * (this.el.clientWidth || 1) / (this.el.clientHeight || 1);
    const ns = Math.min(30, Math.max(0.03, this.d * s)) / this.d, Q = this.T.clone().addScaledVector(right, nx * hw).addScaledVector(up, ny * hh);
    this.d *= ns; this.T.sub(Q).multiplyScalar(ns).add(Q); this.anim = null;
  }
  pick(nx, ny) {
    this.updateCam(); const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), this.cam);
    const hit = rc.intersectObjects([this.g.base, this.g.gantry, this.pieceObj], true).find(h => h.object.isMesh);
    return hit ? hit.point : null;
  }

  // ---------------- Ratón y teclado ----------------
  initInput() {
    const c = this.renderer.domElement, ndc = e => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
    let drag = null, lastMid = 0;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      if (e.button === 1) { e.preventDefault(); const t = performance.now(); if (t - lastMid < 320) { this.fit(); lastMid = 0; return; } lastMid = t; }
      const mode = this.modeFor(e); if (!mode) return;
      c.setPointerCapture(e.pointerId);
      let pivot = null;
      if (mode === 'orbit') { const [nx, ny] = ndc(e); pivot = this.pick(nx, ny) || this.T.clone(); this.pivotMark.position.copy(pivot); this.pivotMark.scale.setScalar(this.d * 0.006); this.pivotMark.visible = true; }
      this.follow = false; drag = { mode, x: e.clientX, y: e.clientY, pivot }; this.saveView();
    });
    c.addEventListener('pointermove', e => {
      if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.mode === 'orbit') this.orbitBy(dx * 0.006, dy * 0.006, drag.pivot);
      else if (drag.mode === 'pan') this.panBy(dx, dy);
      else if (drag.mode === 'zoom') this.zoomAt(Math.exp(dy * 0.006));
    });
    const end = () => { drag = null; this.pivotMark.visible = false; };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', e => { e.preventDefault(); const [nx, ny] = ndc(e); let k = Math.exp(Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100) * 0.16); if (this.invertWheel) k = 1 / k; this.follow = false; this.zoomAt(k, nx, ny); }, { passive: false });
    window.addEventListener('keydown', e => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName)) return;
      const K = e.key, ctl = e.ctrlKey || e.metaKey;
      if (ctl && /^[1-7]$/.test(K)) { e.preventDefault(); this.setView(['frente', 'atras', 'izquierda', 'derecha', 'superior', 'inferior', 'iso'][+K - 1]); }
      else if (K === 'F2' || K === 'F3' || K === 'F4') { e.preventDefault(); this.keyMode = { F2: 'pan', F3: 'zoom', F4: 'orbit' }[K]; }
      else if (K === 'F5') { e.preventDefault(); this.previous(); }
      else if (K === 'F6') { e.preventDefault(); this.focus = 'machine'; this.setView('iso'); }
      else if ((K === 'f' || K === 'F') && !ctl) this.fit();
      else if (K.startsWith('Arrow')) { e.preventDefault(); const a = (e.shiftKey ? 90 : 15) * DEG; this.saveView(); this.orbitBy({ ArrowLeft: -a, ArrowRight: a }[K] || 0, { ArrowUp: -a, ArrowDown: a }[K] || 0); }
    });
    window.addEventListener('keyup', e => { if (['F2', 'F3', 'F4'].includes(e.key)) this.keyMode = null; });
  }
  /** Izquierdo o central: rotar. Derecho o Ctrl: desplazar. Mayús + central: zoom. F2/F3/F4 + izquierdo: desplazar, zoom o rotar. */
  modeFor(e) {
    const b = e.button, c = e.ctrlKey || e.metaKey, s = e.shiftKey;
    if (this.keyMode && b === 0) return this.keyMode;
    if (b === 2) return 'pan';
    if (b === 1) return c ? 'pan' : s ? 'zoom' : 'orbit';
    return b === 0 ? (c ? 'pan' : 'orbit') : null;
  }

  // ---------------- Cubo de vistas ----------------
  initCube(el) {
    const S = 128, r = this.cubeR = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.setSize(S, S); el.append(r.domElement);
    this.cubeScene = new THREE.Scene(); this.cubeCam = new THREE.OrthographicCamera(-2.2, 2.2, 2.2, -2.2, 0.1, 20);
    this.cubeScene.add(new THREE.AmbientLight(0xffffff, 1));
    this.cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), []); this.cubeScene.add(this.cube);
    this.cubeEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 2, 2)), new THREE.LineBasicMaterial({ color: 0x7f93a8 })); this.cubeScene.add(this.cubeEdges);
    this.cubeHl = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x2f6fb0, transparent: true, opacity: 0.45, depthTest: false })); this.cubeHl.visible = false; this.cubeHl.renderOrder = 3; this.cubeScene.add(this.cubeHl);
    // Ejes de máquina junto al cubo (X en CAD z, Y en CAD x, Z en CAD y)
    const ax = this.cfg.machine.axes, o = V(-1.3, -1.3, 1.3);
    for (const [a, col] of [['x', 0xd04545], ['y', 0x2e9b57], ['z', 0x2f6fb0]]) {
      const d = V(0, 0, 0); d.setComponent(IDX[ax[a].cadAxis], 0.85 * ax[a].sign);
      this.cubeScene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([o, o.clone().add(d)]), new THREE.LineBasicMaterial({ color: col })));
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.label(a.toUpperCase(), '#' + col.toString(16).padStart(6, '0'), null, 64), depthTest: false })); sp.position.copy(o.clone().add(d.multiplyScalar(1.25))); sp.scale.setScalar(0.38); this.cubeScene.add(sp);
    }
    this.buildCubeFaces();
    const rc = new THREE.Raycaster(), snap = e => {
      const b = r.domElement.getBoundingClientRect(); rc.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.cubeCam);
      const h = rc.intersectObject(this.cube)[0]; if (!h) return null; return [h.point.x, h.point.y, h.point.z].map(v => (v > 0.55 ? 1 : v < -0.55 ? -1 : 0));
    };
    let down = null;
    r.domElement.addEventListener('pointermove', e => {
      if (down && (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 3)) { this.orbitBy((e.clientX - down.lx) * 0.01, (e.clientY - down.ly) * 0.01); down.drag = true; down.lx = e.clientX; down.ly = e.clientY; return; }
      const s = snap(e); this.cubeHl.visible = !!s; this.dirty = true;
      if (s) { this.cubeHl.position.set(...s.map(v => v * 0.8)); this.cubeHl.scale.set(...s.map(v => (v ? 0.42 : 1.2))); }
    });
    r.domElement.addEventListener('pointerleave', () => { this.cubeHl.visible = false; this.dirty = true; });
    r.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY }; r.domElement.setPointerCapture(e.pointerId); });
    r.domElement.addEventListener('pointerup', e => { const was = down; down = null; if (was && !was.drag) { const s = snap(e); if (s) this.setView(s, { fit: false }); } });
  }
  label(text, fg, bg, size = 256, border) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
    if (border) { g.strokeStyle = border; g.lineWidth = size * 0.03; g.strokeRect(size * 0.02, size * 0.02, size * 0.96, size * 0.96); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = size * 0.2; g.font = `600 ${fs}px Segoe UI, system-ui, sans-serif`; while (g.measureText(text).width > size * 0.88) { fs *= 0.92; g.font = `600 ${fs}px Segoe UI, system-ui, sans-serif`; }
    g.fillText(text, size / 2, size / 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  buildCubeFaces() {
    const [bg, fg, br] = THEMES[this.theme].cube;
    this.cube.material = ['DERECHA', 'IZQUIERDA', 'SUPERIOR', 'INFERIOR', 'FRENTE', 'ATRÁS'].map(t => new THREE.MeshBasicMaterial({ map: this.label(t, fg, bg, 256, br) }));
    this.cubeEdges.material.color.set(br);
  }

  // ---------------- Cuadro ----------------
  frame() {
    const now = performance.now();
    if (this.move) { const m = this.move, k = Math.min(1, (now - m.t0) / m.ms), i = a => m.a[a] + (m.b[a] - m.a[a]) * k; this.setPose({ x: i('x'), y: i('y'), z: i('z'), b: i('b'), c: i('c'), u: i('u'), v: i('v') }); if (k >= 1) this.move = null; }
    if (this.anim) {
      const a = this.anim, u = Math.min(1, (now - a.t0) / a.ms), k = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      this.T.lerpVectors(a.T0, a.T1, k); this.q.slerpQuaternions(a.q0, a.q1, k); this.d = a.d0 + (a.d1 - a.d0) * k; if (u >= 1) this.anim = null;
    }
    if (this.follow && this.tip) this.T.lerp(this.tip, 0.15);
    if (this.heat.length) {
      const cHot = new THREE.Color(0xffa24a), cCold = new THREE.Color(THEMES[this.theme].beadCold), c = new THREE.Color();
      while (this.heat.length && now - this.heat[0].t > 9000) { this.bead.setColorAt(this.heat[0].i, cCold); this.heat.shift(); }
      for (const h of this.heat) this.bead.setColorAt(h.i, c.copy(cHot).lerp(cCold, Math.min(1, (now - h.t) / 9000)));
      this.bead.instanceColor.needsUpdate = true;
    }
    if (this.grataOn) { for (const m of this.brush) m.rotation.y = (m.rotation.y + 0.83) % (2 * Math.PI); this.dirty = true; }
    if (this.arc.visible) this.arcLight.intensity = 0.07 + Math.random() * 0.05;
    // Solo se dibuja cuando algo cambió: en reposo la aplicación no ocupa la tarjeta gráfica.
    const v = [...this.T.toArray(), ...this.q.toArray(), this.d, this.ortho, this.el.clientWidth, this.el.clientHeight, this.pivotMark.visible].join(), quieto = v === this.lastView && !this.dirty && !this.heat.length && !this.arc.visible && now - (this.lastDraw || 0) < 500;
    if (quieto) return; this.lastView = v; this.dirty = false; this.lastDraw = now;
    // Equipos sin aceleración gráfica: si los cuadros tardan demasiado se quitan las sombras y se baja la resolución.
    if (!this.lite && this.machineBox) { const dt = now - (this.prevFrame || now); if (dt > 0 && dt < 2000) this.slow = (this.slow || 0) * 0.9 + (dt > 90 ? 0.1 : 0); if (this.slow > 0.6) this.setLite(); }
    this.prevFrame = now; this.updateCam(); this.renderer.render(this.scene, this.cam);
    if (this.cubeR) { this.cubeCam.position.copy(this.basis().back.multiplyScalar(6)); this.cubeCam.quaternion.copy(this.q); this.cubeR.render(this.cubeScene, this.cubeCam); }
  }
}
