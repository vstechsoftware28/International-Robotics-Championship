import * as THREE from "three";
import { isWebGLAvailable, observeVisibility, prefersReducedMotion } from "../utils/webgl.js";

function createFallbackVisual(container) {
  container.classList.add("canvas-fallback");
  container.innerHTML = `
    <div class="hero-fallback-art" aria-hidden="true">
      <svg viewBox="0 0 420 480" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="hfGlow" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stop-color="#14e2ff" stop-opacity="0.35"/>
            <stop offset="55%" stop-color="#2d6bff" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="#03060f" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="hfStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#14e2ff"/>
            <stop offset="50%" stop-color="#3b82f6"/>
            <stop offset="100%" stop-color="#8b5cf6"/>
          </linearGradient>
        </defs>
        <circle cx="210" cy="220" r="190" fill="url(#hfGlow)"/>
        <ellipse cx="210" cy="225" rx="168" ry="62" transform="rotate(-18 210 225)" stroke="url(#hfStroke)" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="6 6"/>
        <ellipse cx="210" cy="225" rx="192" ry="74" transform="rotate(14 210 225)" stroke="#14e2ff" stroke-opacity="0.35" stroke-width="1"/>
        <!-- Humanoid silhouette -->
        <path d="M168 106 C168 78 252 78 252 106 L246 146 C244 160 228 168 210 168 C192 168 176 160 174 146 Z" fill="#0b152a" stroke="url(#hfStroke)" stroke-width="1.6"/>
        <rect x="178" y="108" width="64" height="24" rx="10" fill="#040814" stroke="#14e2ff" stroke-opacity="0.6"/>
        <circle cx="195" cy="120" r="5" fill="#14e2ff"/>
        <circle cx="225" cy="120" r="5" fill="#14e2ff"/>
        <rect x="195" y="168" width="30" height="22" rx="4" fill="#091124" stroke="#2d6bff" stroke-width="1.2"/>
        <path d="M142 204 L278 204 L264 316 L236 336 L184 336 L156 316 Z" fill="#0b152a" stroke="url(#hfStroke)" stroke-width="1.6"/>
        <circle cx="210" cy="252" r="22" fill="#040814" stroke="#14e2ff" stroke-width="2"/>
        <circle cx="210" cy="252" r="10" fill="#14e2ff"/>
        <path d="M142 206 L110 232 L100 326" stroke="url(#hfStroke)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.35"/>
        <path d="M278 206 L310 232 L320 326" stroke="url(#hfStroke)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.35"/>
      </svg>
    </div>
  `;
}

function createGlowTexture(innerColor, outerColor) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.35, outerColor);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function initHeroRobotScene(container) {
  if (!container) return { destroy: () => {} };

  if (!isWebGLAvailable()) {
    createFallbackVisual(container);
    return { isFallback: true, destroy: () => {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch {
    createFallbackVisual(container);
    return { isFallback: true, destroy: () => {} };
  }

  const reducedMotion = prefersReducedMotion();
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x03060f, 0.045);

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
  camera.position.set(0, 0.35, 8.8);

  const updateRendererPixelRatio = (w) => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w <= 820 ? 1.5 : 2));
  };
  updateRendererPixelRatio(width);
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);

  // Studio-grade Three-Point + Holographic Lighting
  const hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x090d1c, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xe6f4ff, 2.2);
  keyLight.position.set(3.5, 5, 6);
  scene.add(keyLight);

  const cyanRim = new THREE.PointLight(0x00f0ff, 42, 19, 1.55);
  cyanRim.position.set(3.4, 2.0, 3.6);
  scene.add(cyanRim);

  const blueFill = new THREE.PointLight(0x2979ff, 35, 19, 1.55);
  blueFill.position.set(-3.8, -0.5, 3.0);
  scene.add(blueFill);

  const violetBack = new THREE.PointLight(0x9d5cff, 32, 17, 1.45);
  violetBack.position.set(-1.4, 2.6, -3.5);
  scene.add(violetBack);

  // Materials
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0xaab8cf,
    metalness: 0.88,
    roughness: 0.22
  });

  const satinArmorMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d6b,
    metalness: 0.78,
    roughness: 0.3
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x101829,
    metalness: 0.65,
    roughness: 0.42
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x050b16,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.95
  });

  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0x99f8ff,
    emissive: 0x00f0ff,
    emissiveIntensity: 3.35,
    roughness: 0.14
  });

  const violetGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd8b4fe,
    emissive: 0x9333ea,
    emissiveIntensity: 2.5,
    roughness: 0.18
  });

  const blueGlowMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    emissive: 0x2979ff,
    emissiveIntensity: 2.75,
    roughness: 0.18
  });

  // Master stage group
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  // Humanoid Robot hierarchy
  const robotRoot = new THREE.Group();
  robotRoot.position.y = -0.15;
  stageGroup.add(robotRoot);

  const torsoGroup = new THREE.Group();
  robotRoot.add(torsoGroup);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.38, 0);
  torsoGroup.add(headGroup);

  // --- HEAD & HELMET ---
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.56, 36, 32), titaniumMat);
  cranium.scale.set(0.92, 1.08, 1.04);
  headGroup.add(cranium);

  const helmetCrest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.78), satinArmorMat);
  helmetCrest.position.set(0, 0.42, -0.02);
  headGroup.add(helmetCrest);

  const crestLight = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.56), cyanGlowMat);
  crestLight.position.set(0, 0.62, 0.02);
  headGroup.add(crestLight);

  // Brow cowl
  const browCowl = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, 0.36), satinArmorMat);
  browCowl.position.set(0, 0.19, 0.36);
  browCowl.rotation.x = 0.14;
  headGroup.add(browCowl);

  // Visor face shield
  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.51, 0.45, 0.44, 32, 1, false, -Math.PI * 0.38, Math.PI * 0.76),
    visorMat
  );
  visor.position.set(0, -0.02, 0.12);
  headGroup.add(visor);

  // Jaw / chin guard
  const jawGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.26, 0.3, 18), carbonMat);
  jawGuard.position.set(0, -0.34, 0.14);
  jawGuard.scale.set(1.0, 1, 1.12);
  headGroup.add(jawGuard);

  // Glowing robotic eyes + outer iris rings
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 24), cyanGlowMat);
  leftEye.position.set(-0.2, 0.02, 0.54);
  leftEye.scale.set(1.3, 0.75, 0.55);
  headGroup.add(leftEye);

  const rightEye = leftEye.clone();
  rightEye.position.x = 0.2;
  headGroup.add(rightEye);

  const eyeRingGeo = new THREE.TorusGeometry(0.115, 0.01, 12, 32);
  const leftEyeRing = new THREE.Mesh(eyeRingGeo, blueGlowMat);
  leftEyeRing.position.set(-0.2, 0.02, 0.545);
  leftEyeRing.scale.set(1.25, 0.8, 1);
  headGroup.add(leftEyeRing);

  const rightEyeRing = leftEyeRing.clone();
  rightEyeRing.position.x = 0.2;
  headGroup.add(rightEyeRing);

  // Ear sensor pods & antennas
  [-1, 1].forEach((side) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 24), satinArmorMat);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(side * 0.52, -0.02, -0.04);
    headGroup.add(pod);

    const podRing = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 10, 28), cyanGlowMat);
    podRing.rotation.y = Math.PI / 2;
    podRing.position.set(side * 0.585, -0.02, -0.04);
    headGroup.add(podRing);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.42, 12), titaniumMat);
    antenna.position.set(side * 0.55, 0.24, -0.1);
    antenna.rotation.z = side * -0.14;
    headGroup.add(antenna);
  });

  // --- NECK & COLLAR ---
  const neckCore = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.44, 24), carbonMat);
  neckCore.position.set(0, 0.84, -0.02);
  torsoGroup.add(neckCore);

  [-0.08, 0.04, 0.16].forEach((yOffset) => {
    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.022, 12, 32), titaniumMat);
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.set(0, 0.82 + yOffset, -0.02);
    torsoGroup.add(neckRing);
  });

  const collarFrame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.075, 16, 36), satinArmorMat);
  collarFrame.rotation.x = Math.PI / 2 + 0.16;
  collarFrame.position.set(0, 0.62, 0.05);
  torsoGroup.add(collarFrame);

  // --- TORSO & CHEST REACTOR ---
  const innerTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.52, 1.38, 24), carbonMat);
  innerTorso.position.set(0, 0.0, 0);
  innerTorso.scale.set(1.15, 1, 0.72);
  torsoGroup.add(innerTorso);

  // Sculpted pectoral chest plates
  [-1, 1].forEach((side) => {
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.34), titaniumMat);
    chestPlate.position.set(side * 0.4, 0.2, 0.32);
    chestPlate.rotation.y = side * -0.22;
    chestPlate.rotation.z = side * -0.08;
    torsoGroup.add(chestPlate);

    const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.03, 0.04), cyanGlowMat);
    chestTrim.position.set(side * 0.44, 0.44, 0.48);
    chestTrim.rotation.y = side * -0.22;
    torsoGroup.add(chestTrim);
  });

  // Back thruster/spine pack
  const spinePack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.96, 0.38), satinArmorMat);
  spinePack.position.set(0, 0.1, -0.44);
  torsoGroup.add(spinePack);

  // Chest Energy Reactor Core
  const reactorHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.14, 32), carbonMat);
  reactorHousing.rotation.x = Math.PI / 2;
  reactorHousing.position.set(0, 0.15, 0.48);
  torsoGroup.add(reactorHousing);

  const reactorRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 16, 48), cyanGlowMat);
  reactorRing.position.set(0, 0.15, 0.55);
  torsoGroup.add(reactorRing);

  const reactorInnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.015, 14, 36), violetGlowMat);
  reactorInnerRing.position.set(0, 0.15, 0.56);
  torsoGroup.add(reactorInnerRing);

  const reactorCore = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 24), cyanGlowMat);
  reactorCore.position.set(0, 0.15, 0.54);
  torsoGroup.add(reactorCore);

  // Abdominal hydraulic ribs
  [-0.36, -0.52, -0.68].forEach((yPos, idx) => {
    const abPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52 - idx * 0.04, 0.48 - idx * 0.04, 0.12, 20),
      idx === 1 ? satinArmorMat : carbonMat
    );
    abPlate.position.set(0, yPos, 0.04);
    abPlate.scale.set(1.12, 1, 0.72);
    torsoGroup.add(abPlate);
  });

  // Pelvis / Waist Chassis
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.36, 0.38, 16), titaniumMat);
  waist.position.set(0, -0.94, 0.02);
  waist.scale.set(1.16, 1, 0.74);
  torsoGroup.add(waist);

  const waistBelt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.46), blueGlowMat);
  waistBelt.position.set(0, -0.82, 0.14);
  torsoGroup.add(waistBelt);

  // --- SHOULDERS, ARMS & HANDS ---
  const armJoints = [];
  [-1, 1].forEach((side) => {
    const shoulderGroup = new THREE.Group();
    shoulderGroup.position.set(side * 1.06, 0.44, 0);
    torsoGroup.add(shoulderGroup);

    // Shoulder joint sphere
    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 24), carbonMat);
    shoulderGroup.add(shoulderBall);

    // Shoulder Pauldron armor
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 24, 20, 0, Math.PI * 2, 0, Math.PI * 0.58),
      titaniumMat
    );
    pauldron.position.set(side * 0.08, 0.1, 0);
    pauldron.rotation.z = side * -0.45;
    shoulderGroup.add(pauldron);

    const shoulderGlow = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.016, 12, 32), cyanGlowMat);
    shoulderGlow.rotation.y = Math.PI / 2;
    shoulderGlow.position.set(side * 0.06, 0, 0);
    shoulderGroup.add(shoulderGlow);

    // Upper Arm
    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.56, 10, 20), satinArmorMat);
    upperArm.position.set(side * 0.1, -0.48, 0.02);
    upperArm.rotation.z = side * 0.12;
    shoulderGroup.add(upperArm);

    // Elbow servo
    const elbowGroup = new THREE.Group();
    elbowGroup.position.set(side * 0.17, -0.92, 0.06);
    shoulderGroup.add(elbowGroup);

    const elbowJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.24, 20), carbonMat);
    elbowJoint.rotation.z = Math.PI / 2;
    elbowGroup.add(elbowJoint);

    const elbowRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.014, 10, 24), violetGlowMat);
    elbowRing.rotation.y = Math.PI / 2;
    elbowRing.position.x = side * 0.12;
    elbowGroup.add(elbowRing);

    // Forearm
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.72, 20), titaniumMat);
    forearm.position.set(side * -0.04, -0.42, 0.18);
    forearm.rotation.x = -0.42;
    forearm.rotation.z = side * -0.08;
    elbowGroup.add(forearm);

    const forearmStrip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.04), cyanGlowMat);
    forearmStrip.position.set(side * 0.06, -0.4, 0.25);
    forearmStrip.rotation.x = -0.42;
    elbowGroup.add(forearmStrip);

    // Articulated robotic hand
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.1), carbonMat);
    hand.position.set(side * -0.07, -0.82, 0.36);
    hand.rotation.x = -0.42;
    elbowGroup.add(hand);

    armJoints.push({ side, shoulderGroup, elbowGroup });
  });

  // Upper legs / hip stabilizers (extending smoothly off lower frame)
  [-1, 1].forEach((side) => {
    const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 20), carbonMat);
    hipBall.position.set(side * 0.44, -1.22, 0);
    torsoGroup.add(hipBall);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.65, 10, 20), satinArmorMat);
    thigh.position.set(side * 0.48, -1.72, 0.02);
    thigh.rotation.z = side * 0.05;
    torsoGroup.add(thigh);
  });

  // --- HOLOGRAPHIC ORBITAL RINGS & TELEMETRY NODES ---
  const holoGroup = new THREE.Group();
  stageGroup.add(holoGroup);

  const rings = [];
  const ringConfigs = [
    { radius: 2.35, tube: 0.014, color: 0x00f0ff, opacity: 0.78, rx: 1.15, ry: 0.35, speed: 0.28 },
    { radius: 2.72, tube: 0.01, color: 0x2979ff, opacity: 0.58, rx: 0.55, ry: -0.62, speed: -0.2 },
    { radius: 3.08, tube: 0.008, color: 0x9d5cff, opacity: 0.52, rx: 1.48, ry: -0.25, speed: 0.14 }
  ];

  ringConfigs.forEach((cfg, idx) => {
    const rPivot = new THREE.Group();
    rPivot.rotation.set(cfg.rx, cfg.ry, 0);

    const rMesh = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.radius, cfg.tube, 12, 140),
      new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity
      })
    );
    rPivot.add(rMesh);

    // Partial glowing arc segment
    const arcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.radius, cfg.tube * 2.4, 12, 48, Math.PI * 0.35),
      new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.92
      })
    );
    arcMesh.rotation.z = idx * 2.1;
    rPivot.add(arcMesh);

    // Orbiting telemetry node
    const node = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 16, 16),
      new THREE.MeshBasicMaterial({ color: cfg.color })
    );
    node.position.set(cfg.radius, 0, 0);
    rPivot.add(node);

    holoGroup.add(rPivot);
    rings.push({ pivot: rPivot, arc: arcMesh, speed: cfg.speed });
  });

  // --- VOLUMETRIC HALO SPRITE BEHIND ROBOT ---
  const haloSpriteMat = new THREE.SpriteMaterial({
    map: createGlowTexture("rgba(0, 240, 255, 0.44)", "rgba(41, 121, 255, 0.18)"),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const haloSprite = new THREE.Sprite(haloSpriteMat);
  haloSprite.scale.set(7.5, 7.5, 1);
  haloSprite.position.set(0, 0.4, -1.8);
  stageGroup.add(haloSprite);

  // --- FLOATING ENERGY PARTICLES ---
  const particleCount = 520;
  const pPositions = new Float32Array(particleCount * 3);
  const pColors = new Float32Array(particleCount * 3);
  const palette = [
    new THREE.Color(0x14e2ff),
    new THREE.Color(0x3b82f6),
    new THREE.Color(0x8b5cf6)
  ];

  for (let i = 0; i < particleCount; i++) {
    pPositions[i * 3] = (Math.random() - 0.5) * 15;
    pPositions[i * 3 + 1] = (Math.random() - 0.5) * 10;
    pPositions[i * 3 + 2] = (Math.random() - 0.5) * 8;

    const c = palette[i % palette.length];
    pColors[i * 3] = c.r;
    pColors[i * 3 + 1] = c.g;
    pColors[i * 3 + 2] = c.b;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
  particleGeo.setAttribute("color", new THREE.BufferAttribute(pColors, 3));

  const particleTex = createGlowTexture("rgba(255,255,255,1)", "rgba(20,226,255,0.35)");
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({
      size: 0.085,
      map: particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  scene.add(particles);

  // Interaction & animation state
  let targetPointerX = 0;
  let targetPointerY = 0;
  let smoothPointerX = 0;
  let smoothPointerY = 0;
  let scrollShift = 0;
  let isVisible = true;
  let rafId = null;

  const onPointerMove = (e) => {
    targetPointerX = (e.clientX / window.innerWidth - 0.5) * 2;
    targetPointerY = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    updateRendererPixelRatio(w);
    renderer.setSize(w, h);
    updateResponsiveLayout(w);
  };

  function updateResponsiveLayout(w) {
    // Shift robot slightly right on desktop viewports so left typography breathes,
    // and center cleanly above stacked text on tablet/mobile (<= 820px)
    if (w > 1080) {
      stageGroup.position.set(1.55, 0.1, 0);
      stageGroup.scale.setScalar(1.0);
    } else if (w > 820) {
      stageGroup.position.set(1.2, 0.08, 0);
      stageGroup.scale.setScalar(0.9);
    } else if (w > 520) {
      stageGroup.position.set(0, 0.88, -0.55);
      stageGroup.scale.setScalar(0.76);
    } else {
      stageGroup.position.set(0, 0.94, -1.05);
      stageGroup.scale.setScalar(0.62);
    }
  }
  updateResponsiveLayout(width);
  window.addEventListener("resize", onResize);

  const timer = new THREE.Timer();
  timer.connect(document);
  const stopObserving = observeVisibility(container, (visible) => {
    isVisible = visible;
    if (visible && !rafId && !reducedMotion) {
      animate();
    }
  });

  function renderFrame(elapsed) {
    smoothPointerX += (targetPointerX - smoothPointerX) * 0.05;
    smoothPointerY += (targetPointerY - smoothPointerY) * 0.05;

    const idleFloat = reducedMotion ? 0 : Math.sin(elapsed * 1.1) * 0.09;
    robotRoot.position.y = -0.15 + idleFloat - scrollShift * 0.55;

    // Torso & head tracking toward pointer
    torsoGroup.rotation.y = smoothPointerX * 0.28;
    torsoGroup.rotation.x = -smoothPointerY * 0.1 + scrollShift * 0.12;

    headGroup.rotation.y = smoothPointerX * 0.34;
    headGroup.rotation.x = -smoothPointerY * 0.22 + (reducedMotion ? 0 : Math.sin(elapsed * 0.8) * 0.03);

    // Subtle breathing arm motion
    armJoints.forEach(({ side, shoulderGroup, elbowGroup }) => {
      const breath = reducedMotion ? 0 : Math.sin(elapsed * 1.1 + side * 0.4) * 0.03;
      shoulderGroup.rotation.z = side * (0.04 + breath);
      elbowGroup.rotation.x = -0.15 + breath * 1.5;
    });

    // Pulsing eyes & chest core
    const pulse = reducedMotion ? 1 : 0.85 + Math.sin(elapsed * 2.6) * 0.25;
    cyanGlowMat.emissiveIntensity = 2.8 * pulse;
    reactorRing.rotation.z = elapsed * 0.6;
    reactorInnerRing.rotation.z = -elapsed * 0.9;

    // Holographic rings
    rings.forEach((r) => {
      r.pivot.rotation.z = elapsed * r.speed;
    });

    // Dynamic lights subtle drift
    cyanRim.position.x = 3.4 + smoothPointerX * 0.8;
    cyanRim.position.y = 2.0 - smoothPointerY * 0.6;

    // Camera subtle parallax
    camera.position.x = smoothPointerX * 0.32;
    camera.position.y = 0.35 - smoothPointerY * 0.18;
    camera.lookAt(stageGroup.position.x * 0.38, 0.15, 0);

    particles.rotation.y = elapsed * 0.02;
    particles.rotation.x = Math.sin(elapsed * 0.08) * 0.04;

    renderer.render(scene, camera);
  }

  function animate() {
    if (!isVisible) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animate);
    timer.update();
    const elapsed = timer.getElapsed();
    renderFrame(elapsed);
  }

  if (reducedMotion) {
    renderFrame(0);
  } else {
    animate();
  }

  return {
    setScrollProgress(progress) {
      scrollShift = Math.max(0, Math.min(1, progress));
      if (reducedMotion) renderFrame(0);
    },
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      stopObserving();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      timer.dispose();
      renderer.dispose();
    }
  };
}
