// הר המסע — נלקח מ-Calisthenics Path והותאם לתאוריה (התחנות מגיעות מבחוץ, ובמקום מטפס יש מכונית)
import * as THREE from 'three';
let STATIONS = [], ZONES = [];

// ───────── גובה הקרקע ─────────
const PEAK = 44;
function heightAt(x, z) {
  const r = Math.hypot(x, z);
  const ang = Math.atan2(z, x);
  let h = PEAK * Math.exp(-(r * r) / (2 * 27 * 27));
  // רכסים ושקעים עדינים
  h += 1.6 * Math.sin(ang * 5 + r * 0.15) * Math.min(1, r / 18) * Math.exp(-r / 70);
  h += 0.9 * Math.sin(x * 0.21) * Math.cos(z * 0.17);
  h += 0.5 * Math.sin(x * 0.5 + z * 0.4);
  return Math.max(h, 0);
}

// ───────── השביל: ספירלה שעולה לפסגה ─────────
const TURNS = 2.75;
function rawPath(s) {
  const r = 66 * Math.pow(1 - s, 0.92) + 0.0001;
  const th = -Math.PI * 0.35 + s * TURNS * Math.PI * 2;
  const x = r * Math.cos(th), z = r * Math.sin(th);
  return new THREE.Vector3(x, heightAt(x, z) + 0.12, z);
}

function buildPath() {
  const N = 1400;
  const pts = [];
  for (let i = 0; i <= N; i++) pts.push(rawPath(i / N));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = cum[cum.length - 1];
  // פונקציה: שבר אורך (0..1) → נקודה
  const at = (u) => {
    const target = Math.min(Math.max(u, 0), 1) * total;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] < target) lo = mid; else hi = mid; }
    const k = (target - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    return pts[lo].clone().lerp(pts[hi], k);
  };
  return { pts, cum, total, at };
}

const STATION_U = (i) => 0.02 + (i - 1) / (STATIONS.length - 1) * 0.96; // i: 1..N (הפסגה עצמה נשארת לשלט הרישיון)

function textSprite(text, { size = 64, color = '#fff', bg = 'rgba(0,0,0,0)', bold = true, pad = 14, scale = 1 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `${bold ? 700 : 500} ${size}px Rubik, Arial, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = size + pad * 2;
  c.width = w; c.height = h;
  ctx.font = `${bold ? 700 : 500} ${size}px Rubik, Arial, sans-serif`;
  ctx.direction = 'rtl';
  if (bg !== 'rgba(0,0,0,0)') {
    ctx.fillStyle = bg;
    const r = h / 2;
    ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(w - r, 0); ctx.arc(w - r, r, r, -Math.PI / 2, Math.PI / 2); ctx.lineTo(r, h); ctx.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); ctx.fill();
  }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  const k = 0.012 * scale;
  sp.scale.set(w * k, h * k, 1);
  return sp;
}

export class Mountain {
  constructor(container, { stations, zones, onSelect, onFocus }) {
    STATIONS = stations; ZONES = zones;
    this.container = container;
    this.onSelect = onSelect;
    this.onFocus = onFocus;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9fc3ea');
    this.scene.fog = new THREE.Fog('#b9d3ee', 70, 190);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 700);
    this.path = buildPath();
    this.status = {};
    this.u = 0; this.uTarget = 0; this.vel = 0;
    this.anim = null;
    this.focusedId = null;
    this.clock = new THREE.Clock();
    this._build();
    this._input();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.running = true;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _build() {
    const sc = this.scene;
    sc.add(new THREE.HemisphereLight('#eaf4ff', '#4b5d3a', 1.05));
    const sun = new THREE.DirectionalLight('#fff2dc', 1.6);
    sun.position.set(-60, 90, 40);
    sc.add(sun);

    // שמיים – כיפה עם מעבר צבע
    const skyGeo = new THREE.SphereGeometry(400, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#3f7fc9') }, bottom: { value: new THREE.Color('#d8e8f7') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.0);}',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*1.6+0.15,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0);}',
    });
    sc.add(new THREE.Mesh(skyGeo, skyMat));

    // גובהי התחנות → גבולות אזורים לצביעת הקרקע
    this.stationPos = STATIONS.map((s) => this.path.at(STATION_U(s.id)));
    const zoneTop = ZONES.map((z) => this.stationPos[z.to - 1].y);
    const zoneCols = [
      new THREE.Color('#5fae5c'), new THREE.Color('#93a845'), new THREE.Color('#2f6f3f'),
      new THREE.Color('#8b6f55'), new THREE.Color('#8f99a8'), new THREE.Color('#f4f8ff'),
    ];
    const colorForH = (h, x, z) => {
      let i = 0;
      while (i < zoneTop.length - 1 && h > zoneTop[i] + 0.8) i++;
      const lo = i === 0 ? 0 : zoneTop[i - 1];
      const hi = zoneTop[i];
      const k = THREE.MathUtils.smoothstep(h, lo + (hi - lo) * 0.75, hi + 1.5);
      const c = zoneCols[i].clone();
      if (i < zoneCols.length - 1) c.lerp(zoneCols[i + 1], k * 0.6);
      const n = 0.06 * Math.sin(x * 1.3) * Math.cos(z * 1.1);
      c.offsetHSL(0, 0, n);
      return c;
    };

    // קרקע
    const SIZE = 260, SEG = 170;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const c = colorForH(h, x, z);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    sc.add(ground);

    // השביל – סרט שמונח על הקרקע
    const P = this.path.pts;
    const W = 0.95;
    const vtx = [], idx = [], pathCols = [], uvs = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const tng = b.clone().sub(a).normalize();
      const side = new THREE.Vector3().crossVectors(tng, up).normalize();
      for (const sgn of [-1, 1]) {
        const p = P[i].clone().addScaledVector(side, sgn * W);
        p.y = heightAt(p.x, p.z) + 0.14;
        vtx.push(p.x, p.y, p.z);
        pathCols.push(0.93, 0.86, 0.7);
      }
      uvs.push(this.path.cum[i] / this.path.total);
      if (i < P.length - 1) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(vtx, 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(pathCols, 3));
    pg.setIndex(idx);
    pg.computeVertexNormals();
    this.pathU = uvs;
    this.pathMesh = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    sc.add(this.pathMesh);

    // עצים (אזורים 1-3) וסלעים (אזור 4-5)
    const rnd = mulberry(7);
    const treeGeo = new THREE.ConeGeometry(0.9, 2.6, 6);
    treeGeo.translate(0, 1.3, 0);
    const trunkCols = [];
    const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), 900);
    const m4 = new THREE.Matrix4();
    let nT = 0;
    const tmpC = new THREE.Color();
    const forestLo = this.stationPos[9].y, forestHi = this.stationPos[15].y;
    for (let tries = 0; tries < 9000 && nT < 900; tries++) {
      const x = (rnd() - 0.5) * 200, z = (rnd() - 0.5) * 200;
      const h = heightAt(x, z);
      const nearPath = this._distToPath(x, z) < 2.4;
      if (nearPath || h > forestHi + 2) continue;
      const inForest = h > forestLo - 1;
      if (!inForest && rnd() > 0.16) continue;
      const s = 0.7 + rnd() * 0.8;
      m4.compose(new THREE.Vector3(x, h - 0.1, z), new THREE.Quaternion(), new THREE.Vector3(s, s * (0.9 + rnd() * 0.5), s));
      trees.setMatrixAt(nT, m4);
      tmpC.set(inForest ? '#1f5a34' : '#3d8a45').offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
      trees.setColorAt(nT, tmpC);
      nT++;
    }
    trees.count = nT;
    sc.add(trees);

    const rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: '#7b6f66' }), 260);
    let nR = 0;
    const rockLo = this.stationPos[15].y, rockHi = this.stationPos[24].y;
    for (let tries = 0; tries < 6000 && nR < 260; tries++) {
      const x = (rnd() - 0.5) * 110, z = (rnd() - 0.5) * 110;
      const h = heightAt(x, z);
      if (h < rockLo - 1 || h > rockHi + 2 || this._distToPath(x, z) < 2.2) continue;
      const s = 0.5 + rnd() * 1.3;
      m4.compose(new THREE.Vector3(x, h, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)), new THREE.Vector3(s, s * 0.7, s));
      rocks.setMatrixAt(nR++, m4);
    }
    rocks.count = nR;
    sc.add(rocks);

    // עננים
    this.clouds = [];
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(3 + rnd() * 2.5, 10, 8), cloudMat);
        b.position.set(j * 3.4, rnd() * 1.2, rnd() * 2);
        b.scale.y = 0.55;
        g.add(b);
      }
      const ang = rnd() * Math.PI * 2, r = 45 + rnd() * 60;
      g.position.set(Math.cos(ang) * r, 34 + rnd() * 22, Math.sin(ang) * r);
      g.userData.speed = 0.4 + rnd() * 0.6;
      sc.add(g);
      this.clouds.push(g);
    }

    // שלטי אזורים
    for (const z of ZONES) {
      const p = this.stationPos[z.from - 1];
      const sp = textSprite(z.he, { size: 44, color: '#ffffff', bg: 'rgba(15,25,45,0.72)', scale: 1.1 });
      sp.position.copy(p).add(new THREE.Vector3(0, 7.2, 0));
      sc.add(sp);
    }

    // תחנות
    this.markers = [];
    this.hitMeshes = [];
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.09, 3.2, 8);
    poleGeo.translate(0, 1.6, 0);
    const baseGeo = new THREE.CylinderGeometry(1.35, 1.5, 0.35, 24);
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0); flagShape.lineTo(-1.7, -0.55); flagShape.lineTo(0, -1.1); flagShape.closePath();
    const flagGeo = new THREE.ShapeGeometry(flagShape);
    flagGeo.translate(0, 3.15, 0);
    const ringGeo = new THREE.RingGeometry(1.6, 2.05, 40);
    ringGeo.rotateX(-Math.PI / 2);
    for (const st of STATIONS) {
      const p = this.stationPos[st.id - 1];
      const g = new THREE.Group();
      g.position.copy(p);
      const base = new THREE.Mesh(baseGeo, new THREE.MeshLambertMaterial({ color: '#8f9bb0' }));
      base.position.y = 0.18;
      const pole = new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ color: '#e9edf5' }));
      const flag = new THREE.Mesh(flagGeo, new THREE.MeshLambertMaterial({ color: '#7d889c', side: THREE.DoubleSide }));
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.0, depthWrite: false }));
      ring.position.y = 0.4;
      const num = textSprite(st.label || String(st.id), { size: 60, color: '#ffffff', bg: 'rgba(20,30,50,0.85)', scale: 0.9 });
      num.position.set(0, 4.6, 0);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 2;
      hit.userData.stationId = st.id;
      g.add(base, pole, flag, ring, num, hit);
      this.scene.add(g);
      this.markers.push({ g, base, flag, ring, num, st });
      this.hitMeshes.push(hit);
    }

    // שלט הרישיון בפסגה
    const peak = this.path.at(1);
    const lic = textSprite('🪪 רישיון', { size: 56, color: '#3a2a00', bg: 'rgba(255,214,102,0.95)', scale: 1.2 });
    lic.position.copy(peak).add(new THREE.Vector3(0, 6.5, 0));
    sc.add(lic);

    // המכונית (אתה)
    const climber = new THREE.Group();
    const car = new THREE.Group();
    const bodyM = new THREE.MeshLambertMaterial({ color: '#ff8a2a' });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.55, 2.3), bodyM);
    body.position.y = 0.62;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 1.2), new THREE.MeshLambertMaterial({ color: '#dfe9f7' }));
    cabin.position.set(0, 1.12, -0.12);
    const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelM = new THREE.MeshLambertMaterial({ color: '#1d2433' });
    for (const [x, z] of [[-0.62, 0.72], [0.62, 0.72], [-0.62, -0.72], [0.62, -0.72]]) {
      const w = new THREE.Mesh(wheelGeo, wheelM);
      w.position.set(x, 0.32, z);
      car.add(w);
    }
    const lampM = new THREE.MeshBasicMaterial({ color: '#fff6c2' });
    for (const x of [-0.4, 0.4]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.14, 0.05), lampM);
      l.position.set(x, 0.66, 1.16);
      car.add(l);
    }
    car.add(body, cabin);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.05;
    climber.add(car, shadow);
    climber.scale.setScalar(0.85);
    this.car = car;
    this.climber = climber;
    this.climberU = STATION_U(1);
    sc.add(climber);
  }

  _distToPath(x, z) {
    let best = Infinity;
    const P = this.path.pts;
    for (let i = 0; i < P.length; i += 6) {
      const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // status: { [id]: 'done' | 'current' | 'locked' }, currentId
  setStatus(status, currentId) {
    this.status = status;
    this.currentId = currentId;
    const colors = { done: '#ffd166', weak: '#5aa9ff', current: '#ff8a2a', locked: '#7d889c' };
    for (const m of this.markers) {
      const s = status[m.st.id];
      m.flag.material.color.set(colors[s]);
      m.base.material.color.set(s === 'done' ? '#e3c27a' : s === 'weak' ? '#a9cdf5' : s === 'current' ? '#ffcf9a' : '#8f9bb0');
      m.num.material.opacity = s === 'locked' ? 0.7 : 1;
      m.ring.material.opacity = s === 'current' ? 0.85 : 0;
    }
    // צביעת השביל שעברת
    const uCur = STATION_U(currentId);
    const col = this.pathMesh.geometry.attributes.color;
    for (let i = 0; i < this.pathU.length; i++) {
      const done = this.pathU[i] <= uCur;
      const c = done ? [1.0, 0.78, 0.36] : [0.93, 0.88, 0.76];
      col.setXYZ(i * 2, ...c); col.setXYZ(i * 2 + 1, ...c);
    }
    col.needsUpdate = true;
    if (!this.walking) this.climberU = uCur;
  }

  focusStation(id, instant = false) {
    this.uTarget = STATION_U(id);
    if (instant) this.u = this.uTarget;
    this.vel = 0;
  }

  // אנימציית הליכה מתחנה לתחנה
  walkTo(fromId, toId, done) {
    this.walking = { from: STATION_U(fromId), to: STATION_U(toId), t0: performance.now(), dur: 2600, done };
    this.climberU = STATION_U(fromId);
    this.u = this.uTarget = STATION_U(fromId);
  }

  _input() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    let down = null, last = null, moved = 0, lastT = 0;
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY }; last = { ...down }; moved = 0; lastT = performance.now();
      this.vel = 0; this.dragging = true;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      const now = performance.now();
      // גרירה למעלה/שמאלה = התקדמות במעלה ההר
      const du = (dy * 1.0 - dx * 0.6) / (this.h * 3.2);
      this.uTarget = THREE.MathUtils.clamp(this.uTarget + du, 0, 1);
      this.vel = du / Math.max(1, now - lastT) * 16;
      last = { x: e.clientX, y: e.clientY }; lastT = now;
    });
    const end = (e) => {
      if (!down) return;
      this.dragging = false;
      this._tapOk = moved < 10;
      down = null;
    };
    el.addEventListener('pointerup', end);
    // פותחים תחנה רק על אירוע click (ולא pointerup) – אחרת ה-click "נוחת" על המסך שנפתח
    el.addEventListener('click', (e) => { if (this._tapOk) { this._tapOk = false; this._tap(e.clientX, e.clientY); } });
    el.addEventListener('pointercancel', () => { down = null; this.dragging = false; });
    el.addEventListener('wheel', (e) => { this.uTarget = THREE.MathUtils.clamp(this.uTarget - e.deltaY / 4000, 0, 1); }, { passive: true });
  }

  _tap(x, y) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(v, this.camera);
    const hit = ray.intersectObjects(this.hitMeshes, false)[0];
    if (hit) {
      const id = hit.object.userData.stationId;
      this.focusStation(id);
      this.onSelect && this.onSelect(id);
    }
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _cameraFor(u) {
    const p = this.path.at(u);
    const ahead = this.path.at(Math.min(1, u + 0.035));
    const a2 = this.path.at(Math.min(1, u + 0.01));
    const behind = this.path.at(Math.max(0, u - 0.01));
    const tng = a2.clone().sub(behind).setY(0).normalize();
    let out = new THREE.Vector3(p.x, 0, p.z);
    const r = out.length();
    out = r > 0.5 ? out.normalize() : new THREE.Vector3(0.6, 0, 0.8);
    const D = 30 + 10 * (1 - u), H = 13 + 10 * u;
    const pos = p.clone().addScaledVector(out, D).addScaledVector(tng, -5).add(new THREE.Vector3(0, H, 0));
    const look = p.clone().lerp(ahead, 0.3).add(new THREE.Vector3(0, 4, 0));
    if (u > 0.97) look.lerp(new THREE.Vector3(0, PEAK, 0), (u - 0.97) / 0.03);
    return { pos, look, p };
  }

  _nearestStation(u) {
    let best = 1, bd = Infinity;
    for (const st of STATIONS) { const d = Math.abs(STATION_U(st.id) - u); if (d < bd) { bd = d; best = st.id; } }
    return best;
  }

  _loop() {
    if (!this.running) return;
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    if (this.walking) {
      const w = this.walking;
      const k = Math.min(1, (performance.now() - w.t0) / w.dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.climberU = w.from + (w.to - w.from) * e;
      this.uTarget = this.climberU;
      this.u = this.climberU;
      if (k >= 1) { this.walking = null; w.done && w.done(); }
    } else if (!this.dragging && Math.abs(this.vel) > 1e-5) {
      this.uTarget = THREE.MathUtils.clamp(this.uTarget + this.vel, 0, 1);
      this.vel *= 0.92;
    }
    this.u += (this.uTarget - this.u) * Math.min(1, dt * 6);

    const cam = this._cameraFor(this.u);
    this.camera.position.copy(cam.pos);
    this.camera.lookAt(cam.look);

    // מיקום המטפס
    const cu = Math.max(0, this.climberU - (this.walking ? 0 : 0.0035));
    const cp = this.path.at(cu);
    const ahead = this.path.at(Math.min(1, cu + 0.003));
    this.climber.position.copy(cp);
    this.climber.rotation.y = Math.atan2(ahead.x - cp.x, ahead.z - cp.z);
    this.car.position.y = this.walking ? Math.abs(Math.sin(t * 14)) * 0.08 : 0;

    for (const m of this.markers) {
      if (this.status[m.st.id] === 'current') {
        const s = 1 + 0.18 * Math.sin(t * 3);
        m.ring.scale.set(s, 1, s);
        m.flag.rotation.y = Math.sin(t * 2.5) * 0.25;
      } else {
        m.flag.rotation.y = Math.sin(t * 1.4 + m.st.id) * 0.12;
      }
    }
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 110) c.position.x = -110;
    }

    const near = this._nearestStation(this.u);
    if (near !== this.focusedId) { this.focusedId = near; this.onFocus && this.onFocus(near); }
    this.renderer.render(this.scene, this.camera);
  }

  pause() { this.running = false; }
  resume() {
    if (this.running) return;
    this.running = true;
    this.clock.getDelta();
    this.resize();
    requestAnimationFrame(this._loop);
  }

  dispose() {
    this.running = false;
    this._ro.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

window.Mountain = Mountain;
window.dispatchEvent(new Event('mountain-ready'));
