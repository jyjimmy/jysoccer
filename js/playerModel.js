import * as THREE from 'three';

const SKIN_TONES = ['#f3caa0', '#e2ad6f', '#c88744', '#8f5726', '#f6d4b3'];
const HAIR_COLORS = ['#111827', '#292524', '#4a2511', '#713f12', '#1e293b', '#3b2416'];
const BOOT_COLORS = ['#facc15', '#f8fafc', '#38bdf8', '#fb7185', '#111827'];

// Shared cached geometries across all 23 characters for snappy WebGL performance
let SHARED = null;

function getSharedGeos() {
  if (SHARED) return SHARED;

  // Tapered athletic torso using LatheGeometry (smooth waist -> broad chest -> collar base)
  const torsoProfile = [
    new THREE.Vector2(0.01, 0.00),
    new THREE.Vector2(0.165, 0.01),
    new THREE.Vector2(0.168, 0.14),
    new THREE.Vector2(0.195, 0.30),
    new THREE.Vector2(0.238, 0.48),
    new THREE.Vector2(0.228, 0.56),
    new THREE.Vector2(0.125, 0.60),
    new THREE.Vector2(0.01, 0.60),
  ];
  const torsoLathe = new THREE.LatheGeometry(torsoProfile, 20);
  // Rotate so Lathe UV u=0.25 -> +X (front) matches CylinderGeometry
  torsoLathe.scale(0.76, 1.0, 1.08);

  SHARED = {
    torso: new THREE.CylinderGeometry(0.236, 0.168, 0.58, 22, 1, false),
    shoulder: new THREE.SphereGeometry(0.112, 12, 10),
    collar: new THREE.TorusGeometry(0.105, 0.024, 8, 18),
    pelvis: new THREE.SphereGeometry(0.20, 16, 10),
    hipBand: new THREE.CylinderGeometry(0.185, 0.198, 0.14, 16),
    neck: new THREE.CylinderGeometry(0.070, 0.082, 0.16, 10),
    head: new THREE.SphereGeometry(0.185, 18, 14),
    ear: new THREE.SphereGeometry(0.042, 8, 6),
    eye: new THREE.SphereGeometry(0.024, 8, 6),
    brow: new THREE.BoxGeometry(0.015, 0.016, 0.056),
    nose: new THREE.ConeGeometry(0.025, 0.065, 6),

    // Arms (2-bone)
    sleeve: new THREE.CylinderGeometry(0.088, 0.074, 0.22, 12),
    bicep: new THREE.CylinderGeometry(0.068, 0.060, 0.14, 10),
    elbow: new THREE.SphereGeometry(0.058, 10, 8),
    forearm: new THREE.CylinderGeometry(0.058, 0.046, 0.27, 10),
    wrist: new THREE.CylinderGeometry(0.048, 0.048, 0.045, 10),
    hand: new THREE.SphereGeometry(0.052, 10, 8),
    glove: new THREE.BoxGeometry(0.095, 0.135, 0.072),

    // Legs (2-bone)
    shortCuff: new THREE.CylinderGeometry(0.125, 0.118, 0.19, 14),
    thigh: new THREE.CylinderGeometry(0.108, 0.084, 0.26, 12),
    knee: new THREE.SphereGeometry(0.080, 10, 8),
    calf: new THREE.CylinderGeometry(0.084, 0.058, 0.36, 12),
    ankle: new THREE.SphereGeometry(0.056, 8, 8),
    // Cleat (2-part: heel + sculpted toe vamp + sole)
    bootHeel: new THREE.BoxGeometry(0.13, 0.095, 0.125),
    bootToe: new THREE.SphereGeometry(0.072, 10, 8),
    bootSole: new THREE.BoxGeometry(0.27, 0.028, 0.128),

    // Contact shadow
    shadowPlane: new THREE.PlaneGeometry(1.22, 1.22).rotateX(-Math.PI / 2),

    // Hair variations
    hairDome: new THREE.SphereGeometry(0.198, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.57),
    hairSpike: new THREE.ConeGeometry(0.058, 0.14, 6),
    hairBun: new THREE.SphereGeometry(0.082, 10, 8),
    headband: new THREE.TorusGeometry(0.192, 0.022, 8, 22),

    // Extra reference kept clean
    _torsoLathe: torsoLathe,
  };

  SHARED.torso.scale(0.75, 1.0, 1.08);
  SHARED.pelvis.scale(0.76, 0.65, 1.05);
  SHARED.hipBand.scale(0.78, 1.0, 1.08);
  SHARED.head.scale(1.02, 1.12, 0.94);
  SHARED.hairDome.scale(1.02, 1.08, 0.96);
  SHARED.nose.rotateZ(-Math.PI / 2);
  SHARED.collar.rotateX(Math.PI / 2);
  SHARED.headband.rotateX(Math.PI / 2);

  return SHARED;
}

function makeWrapJerseyTexture(primary, secondary, name, number, numColor, isRef) {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Base kit color
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Subtle woven stripes
  if (isRef) {
    ctx.fillStyle = '#111827';
    for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 26, h);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x, 0, 20, h);
  }

  // Side accent panels at u=0.0 (+Z right) and u=0.5 (-Z left)
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, 28, h);
  ctx.fillRect(w - 28, 0, 28, h);
  ctx.fillRect(w * 0.5 - 26, 0, 52, h);

  // Bottom hem & neck trim
  ctx.fillRect(0, h - 22, w, 22);
  ctx.fillRect(0, 0, w, 20);

  // Three.js CylinderGeometry UV map:
  //   u = 0.25 (x=256) -> +X (FRONT chest)
  //   u = 0.75 (x=768) -> -X (BACK number + surname)
  const frontX = 256;
  const backX = 768;

  // V-neck collar on front
  ctx.fillStyle = secondary;
  ctx.beginPath();
  ctx.moveTo(frontX - 42, 0);
  ctx.lineTo(frontX + 42, 0);
  ctx.lineTo(frontX, 72);
  ctx.closePath();
  ctx.fill();

  if (!isRef) {
    // Subtle chest sponsor bar
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(frontX - 76, 228, 152, 34);

    // Club crest on left chest (+Z side of front => x slightly left of frontX)
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(frontX + 44, 148, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(frontX + 44, 148, 15, 0, Math.PI * 2);
    ctx.fill();

    // Small chest number
    ctx.font = '900 54px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 6;
    ctx.strokeText(String(number), frontX - 38, 158);
    ctx.fillStyle = numColor;
    ctx.fillText(String(number), frontX - 38, 158);

    // Back surname (crisp white arched-style label)
    if (name) {
      ctx.font = '800 42px "Microsoft YaHei", sans-serif';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 6;
      ctx.strokeText(String(name), backX, 92);
      ctx.fillStyle = numColor;
      ctx.fillText(String(name), backX, 92);
    }

    // Bold back jersey number
    ctx.font = '900 218px "Segoe UI", Arial, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 14;
    ctx.strokeText(String(number), backX, 276);
    ctx.fillStyle = numColor;
    ctx.fillText(String(number), backX, 276);
  } else {
    // Referee pocket
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(frontX + 26, 128, 36, 44);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSockTexture(primary, secondary) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 64, 128);
  // Dual top athletic stripes
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 14, 64, 12);
  ctx.fillRect(0, 34, 64, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlayerRig(p, idx, isRef = false, contactShadowTex = null) {
  const geo = getSharedGeos();
  const root = new THREE.Group();

  // Contact shadow decal on turf
  if (contactShadowTex) {
    const cShadow = new THREE.Mesh(
      geo.shadowPlane,
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.78, depthWrite: false })
    );
    cShadow.position.y = 0.02;
    root.add(cShadow);
  }

  const primary = p.isGK ? p.teamData.gkColor : p.teamData.primary;
  const secondary = p.teamData.secondary;
  const shortsColor = p.teamData.shorts;
  const numColor = p.teamData.id === 'RVR' && !p.isGK ? '#facc15' : '#ffffff';
  const skin = SKIN_TONES[idx % SKIN_TONES.length];
  const hair = HAIR_COLORS[(idx * 3) % HAIR_COLORS.length];
  const bootColor = isRef ? '#111827' : BOOT_COLORS[idx % BOOT_COLORS.length];

  const matJerseyWrap = new THREE.MeshStandardMaterial({
    map: makeWrapJerseyTexture(primary, secondary, p.name || '', p.num, numColor, isRef),
    roughness: 0.66,
    metalness: 0.04,
  });
  const matJerseySolid = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.68 });
  const matTrim = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.65 });
  const matShorts = new THREE.MeshStandardMaterial({ color: shortsColor, roughness: 0.74 });
  const matSkin = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.62 });
  const matHair = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.85 });
  const matSock = new THREE.MeshStandardMaterial({
    map: makeSockTexture(isRef ? '#111827' : primary, isRef ? '#facc15' : secondary),
    roughness: 0.76,
  });
  const matBoot = new THREE.MeshStandardMaterial({ color: bootColor, roughness: 0.36, metalness: 0.14 });
  const matSole = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 });
  const matGlove = new THREE.MeshStandardMaterial({ color: '#fef08a', roughness: 0.5 });
  const matEye = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25 });

  // Hips root (pivots height for stride bob / slide / dive / jump)
  const hipsGroup = new THREE.Group();
  hipsGroup.position.y = 0.86;
  root.add(hipsGroup);

  const pelvis = new THREE.Mesh(geo.pelvis, matShorts);
  pelvis.position.y = 0.02;
  pelvis.castShadow = true;
  hipsGroup.add(pelvis);

  const hipBand = new THREE.Mesh(geo.hipBand, matShorts);
  hipBand.position.y = 0.06;
  hipsGroup.add(hipBand);

  // Upper Body / Torso (pivots at waist for natural counter-twist & forward lean!)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.10;
  hipsGroup.add(torsoGroup);

  const torso = new THREE.Mesh(geo.torso, matJerseyWrap);
  torso.position.y = 0.29;
  torso.castShadow = true;
  torsoGroup.add(torso);

  const collar = new THREE.Mesh(geo.collar, matTrim);
  collar.position.y = 0.58;
  torsoGroup.add(collar);

  [-0.25, 0.25].forEach((zOff) => {
    const sh = new THREE.Mesh(geo.shoulder, matJerseySolid);
    sh.position.set(0, 0.52, zOff);
    sh.castShadow = true;
    torsoGroup.add(sh);
  });

  // Neck + Head Group (tracks the ball!)
  const neck = new THREE.Mesh(geo.neck, matSkin);
  neck.position.y = 0.64;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.82;
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(geo.head, matSkin);
  head.castShadow = true;
  headGroup.add(head);

  // Ears
  [-0.175, 0.175].forEach((zOff) => {
    const ear = new THREE.Mesh(geo.ear, matSkin);
    ear.position.set(-0.01, -0.01, zOff);
    headGroup.add(ear);
  });

  // Face features on +X side
  const nose = new THREE.Mesh(geo.nose, matSkin);
  nose.position.set(0.19, -0.01, 0);
  headGroup.add(nose);

  [-0.065, 0.065].forEach((zOff) => {
    const eye = new THREE.Mesh(geo.eye, matEye);
    eye.position.set(0.168, 0.028, zOff);
    headGroup.add(eye);
    const brow = new THREE.Mesh(geo.brow, matHair);
    brow.position.set(0.168, 0.068, zOff);
    headGroup.add(brow);
  });

  // 4 distinct sculpted hairstyles
  const hairStyle = idx % 4;
  const hairDome = new THREE.Mesh(geo.hairDome, matHair);
  hairDome.position.set(-0.015, 0.04, 0);
  headGroup.add(hairDome);

  if (hairStyle === 0) {
    // Spiky anime/PES striker hair
    for (let s = -1; s <= 1; s++) {
      const sp = new THREE.Mesh(geo.hairSpike, matHair);
      sp.position.set(0.08, 0.21, s * 0.075);
      sp.rotation.z = -0.55;
      headGroup.add(sp);
    }
  } else if (hairStyle === 1) {
    // Swept back ponytail/bun
    const bun = new THREE.Mesh(geo.hairBun, matHair);
    bun.position.set(-0.20, 0.06, 0);
    headGroup.add(bun);
  } else if (hairStyle === 2) {
    // Athletic headband
    const band = new THREE.Mesh(geo.headband, matTrim);
    band.position.y = 0.085;
    headGroup.add(band);
  } // hairStyle === 3: clean athletic crop

  // 2-Segment Articulated Arms
  const makeArm = (zOffset) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(0, 0.51, zOffset);

    const sleeve = new THREE.Mesh(geo.sleeve, matJerseySolid);
    sleeve.position.y = -0.10;
    sleeve.castShadow = true;
    shoulderPivot.add(sleeve);

    const bicep = new THREE.Mesh(geo.bicep, matSkin);
    bicep.position.y = -0.22;
    shoulderPivot.add(bicep);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.28, 0);
    shoulderPivot.add(elbowPivot);

    const elbowBall = new THREE.Mesh(geo.elbow, matSkin);
    elbowPivot.add(elbowBall);

    const forearm = new THREE.Mesh(geo.forearm, matSkin);
    forearm.position.y = -0.135;
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    if (p.isGK) {
      const wrist = new THREE.Mesh(geo.wrist, matTrim);
      wrist.position.y = -0.27;
      elbowPivot.add(wrist);
      const glove = new THREE.Mesh(geo.glove, matGlove);
      glove.position.set(0.015, -0.33, 0);
      elbowPivot.add(glove);
    } else {
      const hand = new THREE.Mesh(geo.hand, matSkin);
      hand.position.y = -0.29;
      elbowPivot.add(hand);
    }

    torsoGroup.add(shoulderPivot);
    return { shoulder: shoulderPivot, elbow: elbowPivot };
  };
  const armL = makeArm(-0.30);
  const armR = makeArm(0.30);

  // 2-Segment Articulated Legs + 2-part Cleats
  const makeLeg = (zOffset) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(0, -0.02, zOffset);

    const shortCuff = new THREE.Mesh(geo.shortCuff, matShorts);
    shortCuff.position.y = -0.09;
    shortCuff.castShadow = true;
    hipPivot.add(shortCuff);

    const thigh = new THREE.Mesh(geo.thigh, matSkin);
    thigh.position.y = -0.27;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.40, 0);
    hipPivot.add(kneePivot);

    const kneeBall = new THREE.Mesh(geo.knee, matSkin);
    kneePivot.add(kneeBall);

    const calf = new THREE.Mesh(geo.calf, matSock);
    calf.position.y = -0.19;
    calf.castShadow = true;
    kneePivot.add(calf);

    const footPivot = new THREE.Group();
    footPivot.position.set(0, -0.38, 0);
    kneePivot.add(footPivot);

    const ankle = new THREE.Mesh(geo.ankle, matSock);
    footPivot.add(ankle);

    const heel = new THREE.Mesh(geo.bootHeel, matBoot);
    heel.position.set(-0.01, -0.032, 0);
    heel.castShadow = true;
    footPivot.add(heel);

    const toe = new THREE.Mesh(geo.bootToe, matBoot);
    toe.scale.set(1.25, 0.62, 0.90);
    toe.position.set(0.11, -0.044, 0);
    toe.castShadow = true;
    footPivot.add(toe);

    const sole = new THREE.Mesh(geo.bootSole, matSole);
    sole.position.set(0.055, -0.082, 0);
    footPivot.add(sole);

    hipsGroup.add(hipPivot);
    return { hip: hipPivot, knee: kneePivot, foot: footPivot };
  };
  const legL = makeLeg(-0.125);
  const legR = makeLeg(0.125);

  return {
    root,
    hipsGroup,
    torsoGroup,
    headGroup,
    armL,
    armR,
    legL,
    legR,
    headYaw: 0,
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function animatePlayerRig(rig, p, ball, now, dt, isCelebrate = false) {
  rig.root.position.set(p.x, 0, p.z);
  rig.root.rotation.y = -p.angle;

  const spd = Math.hypot(p.vx || 0, p.vz || 0);
  const runFactor = clamp(spd / 7.2, 0, 1.15);
  const phase = p.animPhase || 0;

  // Reset base transforms smoothly
  rig.hipsGroup.position.set(0, 0.86, 0);
  rig.hipsGroup.rotation.set(0, 0, 0);
  rig.torsoGroup.rotation.set(0, 0, 0);
  rig.headGroup.rotation.set(0, 0, 0);

  if (p.slideTimer > 0) {
    // Low aggressive football slide tackle
    rig.hipsGroup.position.y = 0.24;
    rig.hipsGroup.rotation.z = 1.18;
    rig.torsoGroup.rotation.y = 0.22;
    rig.legR.hip.rotation.z = -0.18;
    rig.legR.knee.rotation.z = -0.08;
    rig.legR.foot.rotation.z = -0.35;
    rig.legL.hip.rotation.z = 0.65;
    rig.legL.knee.rotation.z = -1.35;
    rig.legL.foot.rotation.z = 0.1;
    rig.armL.shoulder.rotation.set(-0.2, 0, -0.85);
    rig.armL.elbow.rotation.z = 0.4;
    rig.armR.shoulder.rotation.set(0.15, 0, 0.55);
    rig.armR.elbow.rotation.z = 0.5;
    return;
  }

  if (p.saveDiveTimer > 0) {
    // Full-stretch airborne goalkeeper dive
    rig.hipsGroup.position.y = 0.92;
    rig.hipsGroup.rotation.x = p.saveDiveDir * 1.28;
    rig.torsoGroup.rotation.z = -0.15;
    rig.armL.shoulder.rotation.set(p.saveDiveDir * -0.4, 0, 2.75);
    rig.armR.shoulder.rotation.set(p.saveDiveDir * 0.4, 0, 2.75);
    rig.armL.elbow.rotation.z = 0.12;
    rig.armR.elbow.rotation.z = 0.12;
    rig.legL.hip.rotation.z = -0.25;
    rig.legR.hip.rotation.z = -0.45;
    rig.legL.knee.rotation.z = -0.35;
    rig.legR.knee.rotation.z = -0.55;
    return;
  }

  if (isCelebrate) {
    // Joyous leap with raised fist-pumping arms!
    const bounce = Math.abs(Math.sin(now * 9 + (p.index || 0)));
    rig.hipsGroup.position.y = 0.86 + bounce * 0.52;
    rig.torsoGroup.rotation.z = 0.10;
    rig.armL.shoulder.rotation.set(-0.22, 0, 2.55 + Math.sin(now * 14) * 0.25);
    rig.armR.shoulder.rotation.set(0.22, 0, 2.55 - Math.sin(now * 14) * 0.25);
    rig.armL.elbow.rotation.z = 0.55;
    rig.armR.elbow.rotation.z = 0.55;
    rig.legL.hip.rotation.z = 0.28 * bounce;
    rig.legR.hip.rotation.z = -0.28 * bounce;
    rig.legL.knee.rotation.z = -0.75 * bounce;
    rig.legR.knee.rotation.z = -0.75 * bounce;
    return;
  }

  // Natural running / sprinting / ready stance with 2-bone knee & elbow bending
  if (spd > 0.45) {
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    // Bounce twice per full stride cycle
    rig.hipsGroup.position.y = 0.84 + Math.abs(s) * 0.085 * runFactor;

    // Forward sprint lean + counter-rotating shoulder-hip twist!
    rig.torsoGroup.rotation.z = p.sprinting ? -0.26 : -0.09 * runFactor;
    rig.torsoGroup.rotation.y = s * 0.24 * runFactor;

    // Left leg: hip swings forward (+s), knee bends backward on recovery (-X)
    rig.legL.hip.rotation.z = s * 0.72 * runFactor;
    rig.legL.knee.rotation.z = -(Math.max(0, -c) * 1.12 + 0.14) * runFactor;
    rig.legL.foot.rotation.z = -s * 0.22 * runFactor;

    // Right leg (opposite phase)
    rig.legR.hip.rotation.z = -s * 0.72 * runFactor;
    rig.legR.knee.rotation.z = -(Math.max(0, c) * 1.12 + 0.14) * runFactor;
    rig.legR.foot.rotation.z = s * 0.22 * runFactor;

    // Opposite arms with bent athletic elbows (always flexed forward!)
    rig.armL.shoulder.rotation.set(-0.08, 0, -s * 0.68 * runFactor);
    rig.armL.elbow.rotation.z = 0.55 + Math.max(0, -s) * 0.65 * runFactor;

    rig.armR.shoulder.rotation.set(0.08, 0, s * 0.68 * runFactor);
    rig.armR.elbow.rotation.z = 0.55 + Math.max(0, s) * 0.65 * runFactor;
  } else {
    // Athletic ready stance + subtle breathing
    const breath = Math.sin(now * 2.6 + (p.index || 0)) * 0.025;
    rig.hipsGroup.position.y = 0.84 + breath * 0.5;
    rig.torsoGroup.rotation.z = -0.05 + breath;
    rig.legL.hip.rotation.z = 0.12;
    rig.legR.hip.rotation.z = -0.10;
    rig.legL.knee.rotation.z = -0.22;
    rig.legR.knee.rotation.z = -0.22;
    rig.armL.shoulder.rotation.set(-0.12, 0, -0.06);
    rig.armR.shoulder.rotation.set(0.12, 0, 0.06);
    rig.armL.elbow.rotation.z = 0.45;
    rig.armR.elbow.rotation.z = 0.45;
  }

  // Kicking / Shooting follow-through (overrides kicking leg + adds strike torso twist)
  if (p.kickAnim > 0) {
    const t = 1 - p.kickAnim; // 0 = impact start, 1 = recovery
    const swing = Math.sin(p.kickAnim * Math.PI);
    const foot = (p.kickFoot || 1) >= 0 ? 'R' : 'L';
    const kickLeg = foot === 'R' ? rig.legR : rig.legL;
    const plantLeg = foot === 'R' ? rig.legL : rig.legR;

    // Rapid wind-up -> snap-through!
    kickLeg.hip.rotation.z = t < 0.25 ? -0.65 : swing * 1.18;
    kickLeg.knee.rotation.z = t < 0.25 ? -1.15 : -0.12 * (1 - swing);
    kickLeg.foot.rotation.z = -0.28;
    plantLeg.knee.rotation.z = -0.32;
    rig.torsoGroup.rotation.y += (foot === 'R' ? 0.35 : -0.35) * swing;
    rig.torsoGroup.rotation.z -= 0.12 * swing;
  }

  // Head tracks the ball smoothly (clamped to natural ±42° neck turn)
  if (ball) {
    const worldAngleToBall = Math.atan2(ball.z - p.z, ball.x - p.x);
    let rel = worldAngleToBall - p.angle;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const targetYaw = clamp(-rel, -0.72, 0.72);
    rig.headYaw += (targetYaw - rig.headYaw) * Math.min(1, (dt || 0.016) * 8);
    rig.headGroup.rotation.y = rig.headYaw;
    rig.headGroup.rotation.z = ball.y > 1.5 ? 0.18 : (spd > 0.5 ? -0.06 : -0.12);
  }
}
