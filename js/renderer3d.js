import * as THREE from 'three';
import { PITCH } from './engine.js';
import { AD_BOARDS } from './teams.js';
import { createPlayerRig, animatePlayerRig } from './playerModel.js';

const CAMERA_PRESETS = {
  broadcast: { offsetY: 20.8, offsetZ: 34.8, lookAheadX: 0.22, lookAheadZ: 0.10, fov: 42, label: '转播' },
  near: { offsetY: 11.8, offsetZ: 21.5, lookAheadX: 0.24, lookAheadZ: 0.12, fov: 41, label: '近景' },
  wide: { offsetY: 33.5, offsetZ: 48.0, lookAheadX: 0.14, lookAheadZ: 0.08, fov: 44, label: '远景' },
};

function makePitchTexture() {
  const w = 2048;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Outer grass apron
  ctx.fillStyle = '#205e28';
  ctx.fillRect(0, 0, w, h);

  const padX = 120;
  const padY = 82;
  const pw = w - padX * 2;
  const ph = h - padY * 2;

  // Rich alternating mowed stripes
  const stripes = 18;
  const sw = pw / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#318a3d' : '#267330';
    ctx.fillRect(padX + i * sw, padY, sw + 1, ph);
  }

  // Subtle horizontal light mowed bands for broadcast realism
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.018)';
    ctx.fillRect(padX, padY + (ph / 12) * i, pw, ph / 12);
  }

  // Natural turf grain
  for (let i = 0; i < 9500; i++) {
    const gx = Math.random() * w;
    const gy = Math.random() * h;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.036)';
    ctx.fillRect(gx, gy, 3, 2);
  }

  const mx = (x) => padX + ((x + PITCH.HALF_L) / PITCH.LENGTH) * pw;
  const mz = (z) => padY + ((z + PITCH.HALF_W) / PITCH.WIDTH) * ph;
  const sx = pw / PITCH.LENGTH;
  const sz = ph / PITCH.WIDTH;

  // Subtle worn grass patches inside 6-yard boxes & center spot
  const drawWorn = (cx, cz, rx, rz, alpha = 0.14) => {
    const grad = ctx.createRadialGradient(cx, cz, 4, cx, cz, rx);
    grad.addColorStop(0, `rgba(120, 96, 56, ${alpha})`);
    grad.addColorStop(1, 'rgba(120, 96, 56, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cz, rx, rz, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawWorn(mx(-PITCH.HALF_L + 3.2), mz(0), 56, 62, 0.18);
  drawWorn(mx(PITCH.HALF_L - 3.2), mz(0), 56, 62, 0.18);
  drawWorn(mx(-PITCH.HALF_L + PITCH.PENALTY_SPOT_DIST), mz(0), 26, 22, 0.12);
  drawWorn(mx(PITCH.HALF_L - PITCH.PENALTY_SPOT_DIST), mz(0), 26, 22, 0.12);
  drawWorn(mx(0), mz(0), 34, 28, 0.08);

  // Crisp white pitch markings
  ctx.strokeStyle = 'rgba(250, 252, 255, 0.95)';
  ctx.lineWidth = 4.4;
  ctx.fillStyle = 'rgba(250, 252, 255, 0.95)';

  ctx.strokeRect(padX, padY, pw, ph);
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(-PITCH.HALF_W));
  ctx.lineTo(mx(0), mz(PITCH.HALF_W));
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(mx(0), mz(0), PITCH.CENTER_CIRCLE_R * sx, PITCH.CENTER_CIRCLE_R * sz, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx(0), mz(0), 7, 0, Math.PI * 2);
  ctx.fill();

  const drawEnd = (side) => {
    const xLine = side * PITCH.HALF_L;
    const inward = -side;
    const pW = PITCH.PENALTY_WIDTH / 2;
    const sW = PITCH.SIX_YARD_WIDTH / 2;

    const px0 = side === -1 ? xLine : xLine - PITCH.PENALTY_LENGTH;
    ctx.strokeRect(mx(px0), mz(-pW), PITCH.PENALTY_LENGTH * sx, PITCH.PENALTY_WIDTH * sz);

    const sx0 = side === -1 ? xLine : xLine - PITCH.SIX_YARD_LENGTH;
    ctx.strokeRect(mx(sx0), mz(-sW), PITCH.SIX_YARD_LENGTH * sx, PITCH.SIX_YARD_WIDTH * sz);

    const spotX = xLine + inward * PITCH.PENALTY_SPOT_DIST;
    ctx.beginPath();
    ctx.arc(mx(spotX), mz(0), 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    if (side === -1) ctx.ellipse(mx(spotX), mz(0), 9.15 * sx, 9.15 * sz, 0, -0.65, 0.65);
    else ctx.ellipse(mx(spotX), mz(0), 9.15 * sx, 9.15 * sz, 0, Math.PI - 0.65, Math.PI + 0.65);
    ctx.stroke();
  };
  drawEnd(-1);
  drawEnd(1);

  const drawCornerArc = (x, z, a0, a1) => {
    ctx.beginPath();
    ctx.ellipse(mx(x), mz(z), 1.6 * sx, 1.6 * sz, 0, a0, a1);
    ctx.stroke();
  };
  drawCornerArc(-PITCH.HALF_L, -PITCH.HALF_W, 0, Math.PI / 2);
  drawCornerArc(PITCH.HALF_L, -PITCH.HALF_W, Math.PI / 2, Math.PI);
  drawCornerArc(PITCH.HALF_L, PITCH.HALF_W, Math.PI, Math.PI * 1.5);
  drawCornerArc(-PITCH.HALF_L, PITCH.HALF_W, Math.PI * 1.5, Math.PI * 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.fillStyle = '#0f172a';
  const spots = [
    [64, 64], [192, 64], [320, 64], [448, 64],
    [128, 128], [256, 128], [384, 128], [0, 128], [512, 128],
    [64, 192], [192, 192], [320, 192], [448, 192],
  ];
  for (const [x, y] of spots) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = x + Math.cos(a) * 20;
      const py = y + Math.sin(a) * 20;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNetTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.lineWidth = 3.2;
  for (let i = 0; i <= 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 2.5);
  return tex;
}

function makeJerseyTexture(primary, secondary, number, numColor = '#ffffff', isFront = false, isRef = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical kit stripe pattern
  if (isRef) {
    ctx.fillStyle = '#111827';
    for (let x = 0; x < 512; x += 64) {
      ctx.fillRect(x, 0, 26, 512);
    }
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let x = 0; x < 512; x += 64) {
      ctx.fillRect(x, 0, 28, 512);
    }
  }

  // Side accent trim & bottom hem
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, 34, 512);
  ctx.fillRect(478, 0, 34, 512);
  ctx.fillRect(0, 480, 512, 32);

  // V-neck collar
  ctx.fillStyle = secondary;
  ctx.beginPath();
  ctx.moveTo(188, 0);
  ctx.lineTo(324, 0);
  ctx.lineTo(256, 74);
  ctx.closePath();
  ctx.fill();

  if (!isRef) {
    if (isFront) {
      // Club crest badge on chest
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(328, 148, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(328, 148, 22, 0, Math.PI * 2);
      ctx.fill();

      // Small chest number
      ctx.font = '900 76px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 8;
      ctx.strokeText(String(number), 220, 220);
      ctx.fillStyle = numColor;
      ctx.fillText(String(number), 220, 220);
    } else {
      // Bold outlined back jersey number
      ctx.font = '900 220px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,0.52)';
      ctx.lineWidth = 14;
      ctx.strokeText(String(number), 256, 265);
      ctx.fillStyle = numColor;
      ctx.fillText(String(number), 256, 265);
    }
  } else {
    // Referee chest pocket
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(300, 128, 48, 56);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.42)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
  g.addColorStop(0.28, 'rgba(254, 243, 199, 0.45)');
  g.addColorStop(0.65, 'rgba(186, 230, 253, 0.14)');
  g.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeAdBoardTexture(text, idx) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d');
  const palettes = [
    ['#7f1d1d', '#fde047'],
    ['#0f172a', '#f8fafc'],
    ['#1e3a8a', '#facc15'],
    ['#064e3b', '#fef08a'],
  ];
  const [bg, fg] = palettes[idx % palettes.length];
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 64);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 60);
  ctx.fillStyle = fg;
  ctx.font = '800 28px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class PitchRenderer3D {
  constructor(canvas, overlayCanvas, radarCanvas) {
    this.canvas = canvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;
    this.radarCanvas = radarCanvas;
    this.radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.cameraMode = 'broadcast';
    this.camPos = new THREE.Vector3(0, 22.8, 38.5);
    this.camTarget = new THREE.Vector3(0, 0.8, 0);
    this.currentLighting = null;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(43, this.width / this.height, 0.5, 380);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, true);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.contactShadowTex = makeContactShadowTexture();
    this.playerMeshes = new Map();
    this.playerTeamSignature = '';
    this.crowdInstanced = null;
    this.crowdHeadsInstanced = null;
    this.crowdBaseData = [];
    this.cornerFlags = [];
    this.goalNets = { left: null, right: null };
    this.floodPanels = [];
    this.floodHalos = [];
    this.particles = [];
    this.jumbotronSig = '';
    this.tmpVec = new THREE.Vector3();
    this.rollAxis = new THREE.Vector3();

    this._initLights();
    this._initStadium();
    this._initJumbotron();
    this._initBall();
    this._initIndicators();
    this._initReferee();
    this._initParticles();
    this.applyLighting('night');
    this.resize();
  }

  _initLights() {
    this.hemiLight = new THREE.HemisphereLight('#c7d9f2', '#1f4d27', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff6e0', 1.65);
    this.sunLight.position.set(28, 56, 36);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 175;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d * 0.72;
    this.sunLight.shadow.camera.bottom = -d * 0.72;
    this.sunLight.shadow.bias = -0.00045;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#93c5fd', 0.55);
    this.fillLight.position.set(-36, 32, -30);
    this.scene.add(this.fillLight);

    // Crisp rim light behind far stands so sculpted players pop off the turf
    this.rimLight = new THREE.DirectionalLight('#e0f2fe', 0.92);
    this.rimLight.position.set(0, 26, -54);
    this.scene.add(this.rimLight);
  }

  applyLighting(mode) {
    if (this.currentLighting === mode) return;
    this.currentLighting = mode;

    if (mode === 'day') {
      this.scene.background = new THREE.Color('#6fb4eb');
      this.scene.fog = new THREE.Fog('#8bc5f2', 130, 290);
      this.hemiLight.color.set('#e0f2fe');
      this.hemiLight.groundColor.set('#2c6b31');
      this.hemiLight.intensity = 1.08;
      this.sunLight.color.set('#fff6dc');
      this.sunLight.intensity = 2.05;
      this.sunLight.position.set(34, 62, 32);
      this.fillLight.color.set('#bae6fd');
      this.fillLight.intensity = 0.58;
      this.renderer.toneMappingExposure = 1.16;
      this.floodPanels.forEach((m) => { m.material.emissiveIntensity = 0.08; });
      this.floodHalos.forEach((s) => { s.visible = false; });
      if (this.standConcreteMat) this.standConcreteMat.color.set('#4c5b70');
      if (this.standRoofMat) this.standRoofMat.color.set('#334155');
      if (this.apronFloorMat) this.apronFloorMat.color.set('#35533d');
      if (this.ribbonMat) this.ribbonMat.emissiveIntensity = 0.25;
    } else {
      this.scene.background = new THREE.Color('#07111e');
      this.scene.fog = new THREE.Fog('#0b1728', 110, 250);
      this.hemiLight.color.set('#93b4e8');
      this.hemiLight.groundColor.set('#14351c');
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.set('#f8fafc');
      this.sunLight.intensity = 1.80;
      this.sunLight.position.set(16, 52, 30);
      this.fillLight.color.set('#60a5fa');
      this.fillLight.intensity = 0.68;
      this.renderer.toneMappingExposure = 1.14;
      this.floodPanels.forEach((m) => { m.material.emissiveIntensity = 2.0; });
      this.floodHalos.forEach((s) => { s.visible = true; });
      if (this.standConcreteMat) this.standConcreteMat.color.set('#182230');
      if (this.standRoofMat) this.standRoofMat.color.set('#0b1220');
      if (this.apronFloorMat) this.apronFloorMat.color.set('#131d28');
      if (this.ribbonMat) this.ribbonMat.emissiveIntensity = 0.95;
    }
  }

  _initStadium() {
    const pitchW = PITCH.LENGTH * (2048 / (2048 - 240));
    const pitchD = PITCH.WIDTH * (1024 / (1024 - 164));
    const pitchGeo = new THREE.PlaneGeometry(pitchW, pitchD);
    pitchGeo.rotateX(-Math.PI / 2);
    const pitchMat = new THREE.MeshStandardMaterial({
      map: makePitchTexture(),
      roughness: 0.88,
      metalness: 0.02,
    });
    const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
    pitchMesh.receiveShadow = true;
    this.scene.add(pitchMesh);

    const floorGeo = new THREE.PlaneGeometry(260, 180);
    floorGeo.rotateX(-Math.PI / 2);
    this.apronFloorMat = new THREE.MeshStandardMaterial({
      color: '#131d28',
      roughness: 0.92,
      metalness: 0.05,
    });
    const floorMesh = new THREE.Mesh(floorGeo, this.apronFloorMat);
    floorMesh.position.y = -0.06;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    // Upgraded sloped 3D goals
    this._buildGoal(-1, '#dc2626');
    this._buildGoal(1, '#2563eb');

    this._buildAdBoards();
    this._buildStandsAndCrowd();
    this._buildFloodlights();

    this._buildDugout(-14, -39.0, '#dc2626');
    this._buildDugout(14, -39.0, '#2563eb');

    // 4 animated corner flags
    const corners = [
      [-PITCH.HALF_L, -PITCH.HALF_W],
      [PITCH.HALF_L, -PITCH.HALF_W],
      [-PITCH.HALF_L, PITCH.HALF_W],
      [PITCH.HALF_L, PITCH.HALF_W],
    ];
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.4 });
    const flagGeo = new THREE.PlaneGeometry(0.68, 0.44);
    const flagMat = new THREE.MeshStandardMaterial({ color: '#ef4444', side: THREE.DoubleSide, roughness: 0.7 });
    corners.forEach(([x, z], idx) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 0.75;
      pole.castShadow = true;
      g.add(pole);
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(0.34, 1.28, 0);
      g.add(flag);
      this.scene.add(g);
      this.cornerFlags.push({ flag, phase: idx * 1.1 });
    });
  }

  _buildGoal(side, collarColor) {
    const g = new THREE.Group();
    const xLine = side * PITCH.HALF_L;
    const gHalf = PITCH.GOAL_WIDTH / 2;
    const h = PITCH.GOAL_HEIGHT;
    const topDepth = PITCH.GOAL_DEPTH * 0.72;
    const botDepth = PITCH.GOAL_DEPTH;

    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.28 });
    const collarMat = new THREE.MeshStandardMaterial({ color: collarColor, roughness: 0.5 });

    const postGeo = new THREE.CylinderGeometry(0.095, 0.095, h, 12);
    const barGeo = new THREE.CylinderGeometry(0.095, 0.095, PITCH.GOAL_WIDTH + 0.19, 12);
    barGeo.rotateX(Math.PI / 2);

    const p1 = new THREE.Mesh(postGeo, postMat);
    p1.position.set(xLine, h / 2, -gHalf);
    p1.castShadow = true;
    const p2 = new THREE.Mesh(postGeo, postMat);
    p2.position.set(xLine, h / 2, gHalf);
    p2.castShadow = true;
    const bar = new THREE.Mesh(barGeo, postMat);
    bar.position.set(xLine, h, 0);
    bar.castShadow = true;
    g.add(p1, p2, bar);

    // Base post collars
    const collarGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.24, 12);
    const c1 = new THREE.Mesh(collarGeo, collarMat);
    c1.position.set(xLine, 0.12, -gHalf);
    const c2 = new THREE.Mesh(collarGeo, collarMat);
    c2.position.set(xLine, 0.12, gHalf);
    g.add(c1, c2);

    // Rear angled stanchions
    const stanchionLen = Math.hypot(botDepth - topDepth, h);
    const stanchionAngle = Math.atan2(botDepth - topDepth, h);
    const stGeo = new THREE.CylinderGeometry(0.055, 0.055, stanchionLen, 8);
    [-gHalf, gHalf].forEach((zPos) => {
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, topDepth, 8).rotateZ(Math.PI / 2), postMat);
      topBar.position.set(xLine + side * (topDepth / 2), h, zPos);
      g.add(topBar);

      const botBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, botDepth, 8).rotateZ(Math.PI / 2), postMat);
      botBar.position.set(xLine + side * (botDepth / 2), 0.05, zPos);
      g.add(botBar);

      const st = new THREE.Mesh(stGeo, postMat);
      st.position.set(xLine + side * ((topDepth + botDepth) / 2), h / 2, zPos);
      st.rotation.z = side * stanchionAngle;
      g.add(st);
    });

    // Translucent sloped net mesh
    const netGroup = new THREE.Group();
    const netTex = makeNetTexture();
    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.80,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const backGeo = new THREE.PlaneGeometry(PITCH.GOAL_WIDTH, stanchionLen);
    backGeo.rotateY(Math.PI / 2);
    const backNet = new THREE.Mesh(backGeo, netMat);
    backNet.position.set(xLine + side * ((topDepth + botDepth) / 2), h / 2, 0);
    backNet.rotation.z = side * stanchionAngle;
    netGroup.add(backNet);

    const roofGeo = new THREE.PlaneGeometry(topDepth, PITCH.GOAL_WIDTH);
    roofGeo.rotateX(Math.PI / 2);
    const roofNet = new THREE.Mesh(roofGeo, netMat);
    roofNet.position.set(xLine + side * (topDepth / 2), h, 0);
    netGroup.add(roofNet);

    // Side net trapezoid via custom geometry
    const makeSideShape = () => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(botDepth * side, 0);
      sh.lineTo(topDepth * side, h);
      sh.lineTo(0, h);
      sh.closePath();
      const sGeo = new THREE.ShapeGeometry(sh);
      return sGeo;
    };
    const sideGeo = makeSideShape();
    const sn1 = new THREE.Mesh(sideGeo, netMat);
    sn1.position.set(xLine, 0, -gHalf);
    const sn2 = new THREE.Mesh(sideGeo, netMat);
    sn2.position.set(xLine, 0, gHalf);
    netGroup.add(sn1, sn2);

    g.add(netGroup);
    this.goalNets[side === -1 ? 'left' : 'right'] = { group: netGroup };
    this.scene.add(g);
  }

  _buildAdBoards() {
    const boardCount = AD_BOARDS.length;
    const segW = (PITCH.LENGTH + 6) / boardCount;
    const h = 1.38;

    AD_BOARDS.forEach((txt, i) => {
      const tex = makeAdBoardTexture(txt, i);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.34,
        roughness: 0.38,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(segW - 0.12, h, 0.35), mat);
      mesh.position.set(-PITCH.HALF_L - 3 + segW * (i + 0.5), h / 2, -PITCH.HALF_W - 3.6);
      this.scene.add(mesh);
    });

    [-1, 1].forEach((side) => {
      const count = 4;
      const len = (PITCH.WIDTH + 4) / count;
      for (let i = 0; i < count; i++) {
        const txt = AD_BOARDS[(i + (side === 1 ? 2 : 0)) % AD_BOARDS.length];
        const tex = makeAdBoardTexture(txt, i + (side === 1 ? 1 : 0));
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: 0.30,
          roughness: 0.42,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, len - 0.15), mat);
        mesh.position.set(side * (PITCH.HALF_L + 5.8), h / 2, -PITCH.HALF_W - 2 + len * (i + 0.5));
        this.scene.add(mesh);
      }
    });
  }

  _buildStandsAndCrowd() {
    this.standConcreteMat = new THREE.MeshStandardMaterial({ color: '#182230', roughness: 0.92 });
    const aisleMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6, metalness: 0.35 });
    this.standRoofMat = new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: 0.6, metalness: 0.4 });
    this.ribbonMat = new THREE.MeshStandardMaterial({
      color: '#2563eb',
      emissive: '#38bdf8',
      emissiveIntensity: 0.95,
      roughness: 0.3,
    });

    const addStandSide = (length, tiers, x, z, rotY) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      for (let t = 0; t < tiers; t++) {
        const stepH = 0.92;
        const stepD = 1.65;
        const m = new THREE.Mesh(new THREE.BoxGeometry(length, stepH * (t + 1), stepD), this.standConcreteMat);
        m.position.set(0, (stepH * (t + 1)) / 2, -t * stepD);
        m.receiveShadow = true;
        g.add(m);
      }
      // Concrete aisle stairways
      const aisleCount = Math.max(3, Math.floor(length / 26));
      for (let a = 0; a < aisleCount; a++) {
        const ax = -length / 2 + (length / (aisleCount + 1)) * (a + 1);
        const stair = new THREE.Mesh(new THREE.BoxGeometry(1.4, tiers * 0.92, tiers * 1.65), aisleMat);
        stair.position.set(ax, (tiers * 0.92) / 2, -((tiers - 1) * 1.65) / 2);
        stair.rotation.x = 0.49;
        g.add(stair);
      }
      // Glowing stadium ribbon fascia
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(length, 0.42, 0.32), this.ribbonMat);
      ribbon.position.set(0, tiers * 0.46 + 0.5, -tiers * 0.8 + 0.9);
      g.add(ribbon);

      // Roof overhang + steel support pillars
      const roofY = tiers * 0.92 + 5.2;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 4, 0.6, tiers * 1.65 + 2.4), this.standRoofMat);
      roof.position.set(0, roofY, -tiers * 0.8 + 1.2);
      roof.castShadow = true;
      g.add(roof);

      const pillarCount = Math.max(4, Math.floor(length / 24));
      for (let p = 0; p <= pillarCount; p++) {
        const px = -length / 2 + (length / pillarCount) * p;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, roofY, 0.65), railMat);
        pillar.position.set(px, roofY / 2, -tiers * 1.65 + 0.4);
        g.add(pillar);
      }

      const rail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.5, 0.25), railMat);
      rail.position.set(0, 1.15, 0.9);
      g.add(rail);
      this.scene.add(g);
    };

    addStandSide(128, 10, 0, -PITCH.HALF_W - 7.4, 0);
    addStandSide(84, 9, -PITCH.HALF_L - 8.5, 0, Math.PI / 2);
    addStandSide(84, 9, PITCH.HALF_L + 8.5, 0, -Math.PI / 2);

    // Crowd spectators (torso + head)
    const specGeo = new THREE.BoxGeometry(0.60, 0.82, 0.42);
    const specMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
    const headGeo = new THREE.SphereGeometry(0.20, 8, 6);
    const headMat = new THREE.MeshStandardMaterial({ color: '#e6ba93', roughness: 0.8 });
    const palette = [
      new THREE.Color('#dc2626'),
      new THREE.Color('#2563eb'),
      new THREE.Color('#f8fafc'),
      new THREE.Color('#facc15'),
      new THREE.Color('#1e293b'),
      new THREE.Color('#ef4444'),
      new THREE.Color('#3b82f6'),
      new THREE.Color('#cbd5e1'),
    ];

    const positions = [];
    for (let t = 0; t < 10; t++) {
      const y = (t + 1) * 0.92 + 0.42;
      const z = -PITCH.HALF_W - 7.4 - t * 1.65;
      for (let x = -60; x <= 60; x += 1.55) {
        if (Math.random() < 0.14) continue;
        positions.push({ x: x + (Math.random() - 0.5) * 0.3, y, z, phase: Math.random() * Math.PI * 2 });
      }
    }
    [-1, 1].forEach((side) => {
      for (let t = 0; t < 9; t++) {
        const y = (t + 1) * 0.92 + 0.42;
        const x = side * (PITCH.HALF_L + 8.5 + t * 1.65);
        for (let z = -36; z <= 36; z += 1.65) {
          if (Math.random() < 0.18) continue;
          positions.push({ x, y, z: z + (Math.random() - 0.5) * 0.3, phase: Math.random() * Math.PI * 2 });
        }
      }
    });

    this.crowdBaseData = positions;
    this.crowdInstanced = new THREE.InstancedMesh(specGeo, specMat, positions.length);
    this.crowdHeadsInstanced = new THREE.InstancedMesh(headGeo, headMat, positions.length);
    const dummy = new THREE.Object3D();
    positions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.updateMatrix();
      this.crowdInstanced.setMatrixAt(idx, dummy.matrix);
      this.crowdInstanced.setColorAt(idx, palette[idx % palette.length]);
      dummy.position.set(p.x, p.y + 0.58, p.z);
      dummy.updateMatrix();
      this.crowdHeadsInstanced.setMatrixAt(idx, dummy.matrix);
    });
    this.crowdInstanced.instanceMatrix.needsUpdate = true;
    this.crowdHeadsInstanced.instanceMatrix.needsUpdate = true;
    if (this.crowdInstanced.instanceColor) this.crowdInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.crowdInstanced);
    this.scene.add(this.crowdHeadsInstanced);
  }

  _initJumbotron() {
    this.jumboCanvas = document.createElement('canvas');
    this.jumboCanvas.width = 512;
    this.jumboCanvas.height = 160;
    this.jumboTex = new THREE.CanvasTexture(this.jumboCanvas);
    this.jumboTex.colorSpace = THREE.SRGBColorSpace;

    const frame = new THREE.Group();
    frame.position.set(0, 14.5, -PITCH.HALF_W - 22.8);
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(20.6, 6.8, 0.9),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.5 })
    );
    frame.add(backing);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(19.4, 5.8),
      new THREE.MeshBasicMaterial({ map: this.jumboTex })
    );
    screen.position.z = 0.48;
    frame.add(screen);
    this.scene.add(frame);
  }

  _updateJumbotron(engine) {
    const min = Math.floor(engine.matchSeconds / 60);
    const sig = `${engine.config.homeTeam.id}-${engine.config.awayTeam.id}-${engine.score.home}-${engine.score.away}-${min}`;
    if (this.jumbotronSig === sig) return;
    this.jumbotronSig = sig;

    const ctx = this.jumboCanvas.getContext('2d');
    ctx.fillStyle = '#0a1424';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 152);

    ctx.fillStyle = engine.config.homeTeam.primary;
    ctx.fillRect(24, 34, 16, 92);
    ctx.fillStyle = engine.config.awayTeam.primary;
    ctx.fillRect(472, 34, 16, 92);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 36px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(engine.config.homeTeam.name, 54, 80);

    ctx.textAlign = 'right';
    ctx.fillText(engine.config.awayTeam.name, 458, 80);

    ctx.fillStyle = '#facc15';
    ctx.font = '900 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${engine.score.home} - ${engine.score.away}`, 256, 86);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 22px monospace';
    ctx.fillText(`${engine.half === 1 ? '1ST' : '2ND'}  ${String(min).padStart(2, '0')}'`, 256, 30);

    this.jumboTex.needsUpdate = true;
  }

  _buildFloodlights() {
    const towerCoords = [
      [-PITCH.HALF_L - 11, -PITCH.HALF_W - 11],
      [PITCH.HALF_L + 11, -PITCH.HALF_W - 11],
      [-PITCH.HALF_L - 11, PITCH.HALF_W + 11],
      [PITCH.HALF_L + 11, PITCH.HALF_W + 11],
    ];
    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.6 });
    const glowTex = makeGlowSpriteTexture();

    towerCoords.forEach(([x, z]) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.78, 30, 8), poleMat);
      pole.position.y = 15;
      g.add(pole);

      const panelMat = new THREE.MeshStandardMaterial({
        color: '#fefce8',
        emissive: '#fef9c3',
        emissiveIntensity: 2.0,
        roughness: 0.2,
      });
      const head = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.4, 0.9), panelMat);
      head.position.set(0, 30.5, 0);
      head.lookAt(0, 0, 0);
      g.add(head);
      this.floodPanels.push(head);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      halo.position.set(0, 30.5, 0);
      halo.scale.set(22, 22, 1);
      g.add(halo);
      this.floodHalos.push(halo);

      this.scene.add(g);
    });
  }

  _buildDugout(x, z, teamColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.2, 2.2),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.4 })
    );
    roof.position.y = 2.15;
    g.add(roof);
    const accent = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.25, 0.22),
      new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.5 })
    );
    accent.position.set(0, 2.15, 1.08);
    g.add(accent);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(10.2, 2.0, 0.14),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.28, roughness: 0.1 })
    );
    glass.position.set(0, 1.05, -0.95);
    g.add(glass);
    this.scene.add(g);
  }

  _initBall() {
    const ballGeo = new THREE.SphereGeometry(0.24, 24, 18);
    const ballMat = new THREE.MeshStandardMaterial({
      map: makeBallTexture(),
      roughness: 0.34,
      metalness: 0.08,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = true;
    this.scene.add(this.ballMesh);

    const shadowGeo = new THREE.CircleGeometry(0.36, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.ballShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.ballShadow.position.y = 0.025;
    this.scene.add(this.ballShadow);

    this.trailMeshes = [];
    const trailGeo = new THREE.SphereGeometry(0.14, 8, 8);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({
        color: '#fef08a',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }));
      this.scene.add(m);
      this.trailMeshes.push(m);
    }
  }

  _initIndicators() {
    const makeRing = (color, inner, outer, opacity) => {
      const geo = new THREE.RingGeometry(inner, outer, 36);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 0.04;
      mesh.visible = false;
      this.scene.add(mesh);
      return mesh;
    };
    this.ringHome = makeRing('#38bdf8', 0.64, 0.90, 0.94);
    this.ringAway = makeRing('#f87171', 0.58, 0.78, 0.65);
    this.ringPassTarget = makeRing('#4ade80', 0.62, 0.86, 0.78);

    // 3D Aiming Arrow for charging shots/long passes
    this.aimArrow = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.34).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
    );
    shaft.position.set(2.4, 0.06, 0);
    const tipShape = new THREE.Shape();
    tipShape.moveTo(0, -0.45);
    tipShape.lineTo(0.95, 0);
    tipShape.lineTo(0, 0.45);
    tipShape.closePath();
    const tip = new THREE.Mesh(
      new THREE.ShapeGeometry(tipShape).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
    );
    tip.position.set(4.0, 0.065, 0);
    this.aimArrow.add(shaft, tip);
    this.aimArrowShaftMat = shaft.material;
    this.aimArrowTipMat = tip.material;
    this.aimArrow.visible = false;
    this.scene.add(this.aimArrow);
  }

  _initReferee() {
    this.refRig = createPlayerRig({
      id: 'referee',
      name: '',
      num: 'R',
      isGK: false,
      teamData: { id: 'REF', primary: '#facc15', secondary: '#111827', shorts: '#111827', gkColor: '#facc15' },
    }, 3, true, this.contactShadowTex);
    this.scene.add(this.refRig.root);
  }

  _initParticles() {
    const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0 });
      const mesh = new THREE.Mesh(pGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, gravity: 14 });
    }
  }

  _spawnBurst(x, y, z, color, count = 8, speed = 5, gravity = 14) {
    let spawned = 0;
    for (const pt of this.particles) {
      if (pt.life > 0) continue;
      pt.life = pt.maxLife = 0.35 + Math.random() * 0.45;
      pt.gravity = gravity;
      pt.mesh.visible = true;
      pt.mesh.position.set(x, y, z);
      pt.mesh.material.color.set(color);
      pt.mesh.material.opacity = 0.9;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      pt.vx = Math.cos(a) * s;
      pt.vz = Math.sin(a) * s;
      pt.vy = 2.2 + Math.random() * speed * 0.9;
      spawned++;
      if (spawned >= count) break;
    }
  }

  _syncPlayerMeshes(engine) {
    const sig = `${engine.config.homeTeam.id}-${engine.config.awayTeam.id}-${engine.players.length}`;
    if (this.playerTeamSignature === sig) return;
    this.playerTeamSignature = sig;

    for (const rig of this.playerMeshes.values()) {
      this.scene.remove(rig.root);
    }
    this.playerMeshes.clear();

    engine.players.forEach((p, idx) => {
      const rig = createPlayerRig(p, idx, false, this.contactShadowTex);
      this.scene.add(rig.root);
      this.playerMeshes.set(p.id, rig);
    });
  }

  _createPlayerRig(p, idx, isRef = false) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    // Soft radial contact shadow decal at player's feet
    const cShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.contactShadowTex, transparent: true, opacity: 0.78, depthWrite: false })
    );
    cShadow.position.y = 0.02;
    root.add(cShadow);

    const primary = p.isGK ? p.teamData.gkColor : p.teamData.primary;
    const secondary = p.teamData.secondary;
    const shortsColor = p.teamData.shorts;
    const numColor = p.teamData.id === 'RVR' && !p.isGK ? '#facc15' : '#ffffff';
    const skin = SKIN_TONES[idx % SKIN_TONES.length];
    const hair = HAIR_COLORS[(idx * 3) % HAIR_COLORS.length];

    const frontTex = makeJerseyTexture(primary, secondary, p.num, numColor, true, isRef);
    const backTex = makeJerseyTexture(primary, secondary, p.num, numColor, false, isRef);
    const matJerseySide = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.68 });
    const matFront = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.68 });
    const matBack = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.68 });
    const matShorts = new THREE.MeshStandardMaterial({ color: shortsColor, roughness: 0.76 });
    const matSkin = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.65 });
    const matHair = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.85 });
    const matBoot = new THREE.MeshStandardMaterial({ color: isRef ? '#111827' : (idx % 3 === 0 ? '#facc15' : idx % 3 === 1 ? '#f8fafc' : '#111827'), roughness: 0.4 });
    const matSock = new THREE.MeshStandardMaterial({ color: isRef ? '#111827' : primary, roughness: 0.78 });
    const matGlove = new THREE.MeshStandardMaterial({ color: '#fef08a', roughness: 0.55 });

    // Sculpted athletic torso (chest + back jersey faces + rounded shoulders)
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.66, 0.52),
      [matFront, matBack, matJerseySide, matShorts, matJerseySide, matJerseySide]
    );
    torso.position.y = 1.18;
    torso.castShadow = true;
    body.add(torso);

    // Shoulder spheres for smooth silhouette
    [-0.27, 0.27].forEach((zOff) => {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), matJerseySide);
      sh.position.set(0, 1.44, zOff);
      body.add(sh);
    });

    // Shorts pelvis + trim
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.25, 0.49), matShorts);
    pelvis.position.y = 0.79;
    pelvis.castShadow = true;
    body.add(pelvis);

    // Neck + slightly oval head + hair cap
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 8), matSkin);
    neck.position.y = 1.54;
    body.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 12), matSkin);
    head.scale.set(1.0, 1.08, 0.94);
    head.position.y = 1.74;
    head.castShadow = true;
    body.add(head);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.215, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56),
      matHair
    );
    hairCap.scale.set(1.0, 1.04, 0.95);
    hairCap.position.y = 1.76;
    body.add(hairCap);

    // Arms with shoulder & hand/glove
    const makeArm = (zOffset) => {
      const pivot = new THREE.Group();
      pivot.position.set(0, 1.44, zOffset);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.074, 0.24, 10), matJerseySide);
      sleeve.position.y = -0.10;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.054, 0.34, 10), matSkin);
      forearm.position.y = -0.35;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(p.isGK ? 0.075 : 0.055, 8, 8), p.isGK ? matGlove : matSkin);
      hand.position.y = -0.53;
      sleeve.castShadow = true;
      pivot.add(sleeve, forearm, hand);
      body.add(pivot);
      return pivot;
    };
    const armL = makeArm(-0.34);
    const armR = makeArm(0.34);

    // Tapered athletic legs + socks + sculpted boots
    const makeLeg = (zOffset) => {
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.74, zOffset);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.088, 0.34, 10), matShorts);
      thigh.position.y = -0.15;
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), matSkin);
      knee.position.y = -0.32;
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.066, 0.33, 10), matSock);
      shin.position.y = -0.48;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.145), matBoot);
      boot.position.set(0.065, -0.66, 0);
      thigh.castShadow = true;
      shin.castShadow = true;
      boot.castShadow = true;
      pivot.add(thigh, knee, shin, boot);
      body.add(pivot);
      return pivot;
    };
    const legL = makeLeg(-0.145);
    const legR = makeLeg(0.145);

    return { root, body, armL, armR, legL, legR };
  }

  cycleCamera() {
    const order = ['broadcast', 'near', 'wide'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    return CAMERA_PRESETS[next].label;
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, true);

    if (this.overlayCanvas) {
      this.overlayCanvas.width = Math.floor(this.width * this.dpr);
      this.overlayCanvas.height = Math.floor(this.height * this.dpr);
      this.overlayCanvas.style.width = `${this.width}px`;
      this.overlayCanvas.style.height = `${this.height}px`;
    }
  }

  render(engine, dt, inputCharge = null) {
    this.applyLighting(engine.config.lighting);
    this._syncPlayerMeshes(engine);
    this._updateJumbotron(engine);

    // Consume particle events from engine
    while (engine.eventsQueue && engine.eventsQueue.length > 0) {
      const ev = engine.eventsQueue.shift();
      if (ev.type === 'kick') this._spawnBurst(ev.x, ev.y, ev.z, '#86efac', 7, 3.8 * ev.power, 12);
      else if (ev.type === 'slide') this._spawnBurst(ev.x, ev.y, ev.z, '#a3e635', 10, 4.2, 13);
      else if (ev.type === 'goal') {
        this._spawnBurst(ev.x, ev.y, ev.z, ev.color || '#facc15', 24, 9.5, 8);
        this._spawnBurst(ev.x, ev.y + 0.5, ev.z, '#fef08a', 16, 8.5, 7);
      }
    }

    const now = performance.now() * 0.001;
    const preset = CAMERA_PRESETS[this.cameraMode] || CAMERA_PRESETS.broadcast;
    const isGoal = engine.state === 'GOAL_CELEBRATION';

    // Smart goal-framing camera: ALWAYS keep the attacked goal clearly visible when shooting!
    let focusX = engine.ball.x + engine.ball.vx * preset.lookAheadX;
    let focusZ = engine.ball.z * 0.72 + engine.ball.vz * preset.lookAheadZ;

    const absBallX = Math.abs(engine.ball.x);
    if (absBallX > 12) {
      const goalSide = engine.ball.x >= 0 ? 1 : -1;
      const goalX = goalSide * PITCH.HALF_L;
      const blend = Math.min(0.42, ((absBallX - 12) / 34) * 0.42);
      focusX = focusX * (1 - blend) + goalX * blend;
    }

    // Extra pull toward the opponent's goal when player holds Shot!
    if (inputCharge?.type === 'shoot' && engine.activeHomePlayer) {
      const atkGoalX = engine.getAttackDir('home') * PITCH.HALF_L;
      focusX = focusX * 0.76 + atkGoalX * 0.24;
    }

    // Generous clamp so goalposts & net are comfortably inside the frame
    const clampedX = Math.max(-46.5, Math.min(46.5, focusX));
    const clampedZ = Math.max(-16, Math.min(16, focusZ));

    const isPortrait = this.camera.aspect < 1.0;
    const distScale = (isGoal ? 0.78 : 1.0) * (isPortrait ? 1.24 : 1.0);
    const desiredFov = preset.fov + (isPortrait ? 14 : 0);
    const desiredPosX = clampedX * 0.86; // slight diagonal angle into the goal mouth!
    const desiredPosY = preset.offsetY * distScale;
    const desiredPosZ = clampedZ * 0.62 + preset.offsetZ * distScale;

    const smooth = 1 - Math.pow(0.032, dt);
    this.camPos.x += (desiredPosX - this.camPos.x) * smooth;
    this.camPos.y += (desiredPosY - this.camPos.y) * smooth;
    this.camPos.z += (desiredPosZ - this.camPos.z) * smooth;

    this.camTarget.x += (clampedX - this.camTarget.x) * smooth;
    this.camTarget.y += ((isGoal ? 1.5 : 0.85) - this.camTarget.y) * smooth;
    this.camTarget.z += (clampedZ * 0.52 - this.camTarget.z) * smooth;

    if (Math.abs(this.camera.fov - desiredFov) > 0.1) {
      this.camera.fov += (desiredFov - this.camera.fov) * smooth;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // Animate 22 players + referee with 2-bone procedural football rig
    for (const p of engine.players) {
      const rig = this.playerMeshes.get(p.id);
      if (rig) animatePlayerRig(rig, p, engine.ball, now, dt, p.celebrateTimer > 0);
    }
    if (this.refRig && engine.referee) {
      animatePlayerRig(this.refRig, engine.referee, engine.ball, now, dt, false);
    }

    // Active ground rings
    const p1 = engine.activeHomePlayer;
    if (p1 && engine.config.mode === 'pvc') {
      this.ringHome.visible = true;
      this.ringHome.position.set(p1.x, 0.04, p1.z);
    } else {
      this.ringHome.visible = false;
    }

    const p2 = engine.activeAwayPlayer;
    if (p2 && engine.config.mode === 'pvc') {
      this.ringAway.visible = true;
      this.ringAway.position.set(p2.x, 0.04, p2.z);
    } else {
      this.ringAway.visible = false;
    }

    const passT = engine.intendedPassTarget;
    if (passT && engine.config.mode === 'pvc' && engine.state === 'PLAYING') {
      this.ringPassTarget.visible = true;
      this.ringPassTarget.position.set(passT.x, 0.045, passT.z);
      const pulse = 1 + Math.sin(now * 8) * 0.09;
      this.ringPassTarget.scale.set(pulse, pulse, 1);
    } else {
      this.ringPassTarget.visible = false;
    }

    // 3D Aiming Arrow when charging shot or long pass
    if (inputCharge && (inputCharge.type === 'shoot' || inputCharge.type === 'long') && p1 && p1 === engine.ballOwner) {
      this.aimArrow.visible = true;
      this.aimArrow.position.set(p1.x, 0, p1.z);
      const a = typeof p1.aimAngle === 'number' ? p1.aimAngle : p1.angle;
      this.aimArrow.rotation.y = -a;
      const lenScale = 0.75 + inputCharge.value * 0.85;
      this.aimArrow.scale.set(lenScale, 1, 1);
      const col = inputCharge.value > 0.86 ? '#ef4444' : inputCharge.value >= 0.50 ? '#facc15' : '#38bdf8';
      this.aimArrowShaftMat.color.set(col);
      this.aimArrowTipMat.color.set(col);
    } else {
      this.aimArrow.visible = false;
    }

    // Ball position & roll
    const b = engine.ball;
    this.ballMesh.position.set(b.x, b.y, b.z);
    const spdXZ = Math.hypot(b.vx, b.vz);
    if (spdXZ > 0.1) {
      this.rollAxis.set(b.vz / spdXZ, 0, -b.vx / spdXZ).normalize();
      this.ballMesh.rotateOnWorldAxis(this.rollAxis, -spdXZ * dt * 3.8);
    }
    this.ballShadow.position.set(b.x, 0.025, b.z);
    const shScale = Math.max(0.45, 1 - b.y * 0.08);
    this.ballShadow.scale.set(shScale, shScale, 1);

    // Trail
    for (let i = 0; i < this.trailMeshes.length; i++) {
      const m = this.trailMeshes[i];
      const pt = engine.ballTrail[i];
      if (pt) {
        m.visible = true;
        m.position.set(pt.x, pt.y, pt.z);
        const ratio = (i + 1) / engine.ballTrail.length;
        m.scale.setScalar(0.35 + ratio * 0.65);
        m.material.opacity = ratio * 0.38;
      } else {
        m.visible = false;
      }
    }

    // Update particles
    for (const pt of this.particles) {
      if (pt.life <= 0) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.mesh.visible = false;
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += dt * 7;
      pt.mesh.rotation.z += dt * 5;
      pt.mesh.material.opacity = (pt.life / pt.maxLife) * 0.9;
    }

    // Net ripple
    ['left', 'right'].forEach((side) => {
      const net = this.goalNets[side];
      if (!net) return;
      if (engine.netRipple.side === side && engine.netRipple.strength > 0) {
        const wob = Math.sin(now * 38) * engine.netRipple.strength * 0.45;
        net.group.position.x = side === 'left' ? -Math.abs(wob) : Math.abs(wob);
      } else {
        net.group.position.x = 0;
      }
    });

    this.cornerFlags.forEach((f) => {
      f.flag.rotation.y = Math.sin(now * 3.5 + f.phase) * 0.25;
    });

    if (this.crowdInstanced && isGoal) {
      const dummy = new THREE.Object3D();
      this.crowdBaseData.forEach((p, idx) => {
        const bounce = Math.abs(Math.sin(now * 8 + p.phase)) * 0.45;
        dummy.position.set(p.x, p.y + bounce, p.z);
        dummy.updateMatrix();
        this.crowdInstanced.setMatrixAt(idx, dummy.matrix);
        if (this.crowdHeadsInstanced) {
          dummy.position.set(p.x, p.y + bounce + 0.58, p.z);
          dummy.updateMatrix();
          this.crowdHeadsInstanced.setMatrixAt(idx, dummy.matrix);
        }
      });
      this.crowdInstanced.instanceMatrix.needsUpdate = true;
      if (this.crowdHeadsInstanced) this.crowdHeadsInstanced.instanceMatrix.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);
    this._renderOverlay(engine, inputCharge);
    this._renderRadar(engine);
  }

  _projectToScreen(x, y, z) {
    this.tmpVec.set(x, y, z).project(this.camera);
    return {
      sx: (this.tmpVec.x * 0.5 + 0.5) * this.width,
      sy: (-this.tmpVec.y * 0.5 + 0.5) * this.height,
      visible: this.tmpVec.z < 1,
    };
  }

  _renderOverlay(engine, inputCharge) {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    if (engine.config.mode !== 'pvc') return;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const p = engine.activeHomePlayer;
    if (p) {
      const head = this._projectToScreen(p.x, 2.38, p.z);
      if (head.visible) {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(head.sx, head.sy + 4);
        ctx.lineTo(head.sx - 6.5, head.sy - 6);
        ctx.lineTo(head.sx + 6.5, head.sy - 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const label = `${p.num} ${p.name}`;
        ctx.font = '800 12px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
        ctx.fillText(label, head.sx + 1, head.sy - 13);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(label, head.sx, head.sy - 14);
      }

      if (inputCharge && inputCharge.value > 0.04) {
        const feet = this._projectToScreen(p.x, 0.1, p.z);
        if (feet.visible) {
          const bw = 56;
          const bh = 7;
          const bx = feet.sx - bw / 2;
          const by = feet.sy + 14;
          ctx.fillStyle = 'rgba(10, 18, 29, 0.9)';
          ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.30)';
          ctx.fillRect(bx + bw * 0.50, by, bw * 0.34, bh);
          const v = inputCharge.value;
          ctx.fillStyle = v > 0.86 ? '#ef4444' : v >= 0.50 ? '#facc15' : '#38bdf8';
          ctx.fillRect(bx, by, bw * v, bh);
        }
      }
    }

    ctx.restore();
  }

  _renderRadar(engine) {
    const ctx = this.radarCtx;
    if (!ctx || !this.radarCanvas) return;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 26, 20, 0.80)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.42)';
    ctx.lineWidth = 1;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(w / 2, 2);
    ctx.lineTo(w / 2, h - 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.16, 0, Math.PI * 2);
    ctx.stroke();

    const bxW = (PITCH.PENALTY_LENGTH / PITCH.LENGTH) * w;
    const bxH = (PITCH.PENALTY_WIDTH / PITCH.WIDTH) * h;
    ctx.strokeRect(2, (h - bxH) / 2, bxW, bxH);
    ctx.strokeRect(w - 2 - bxW, (h - bxH) / 2, bxW, bxH);

    for (const p of engine.players) {
      const rx = 2 + ((p.x + PITCH.HALF_L) / PITCH.LENGTH) * (w - 4);
      const rz = 2 + ((p.z + PITCH.HALF_W) / PITCH.WIDTH) * (h - 4);
      ctx.fillStyle = p.team === 'home' ? engine.config.homeTeam.primary : engine.config.awayTeam.primary;
      ctx.beginPath();
      ctx.arc(rx, rz, p === engine.activeHomePlayer ? 4.1 : 3.0, 0, Math.PI * 2);
      ctx.fill();
      if (p === engine.activeHomePlayer) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    const bx = 2 + ((engine.ball.x + PITCH.HALF_L) / PITCH.LENGTH) * (w - 4);
    const bz = 2 + ((engine.ball.z + PITCH.HALF_W) / PITCH.WIDTH) * (h - 4);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(bx, bz, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
