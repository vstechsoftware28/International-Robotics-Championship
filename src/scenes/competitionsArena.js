import * as THREE from "three";
import { isWebGLAvailable, observeVisibility, prefersReducedMotion } from "../utils/webgl.js";

function mountArenaFallbacks(section) {
  const slots = section.querySelectorAll(".arena-viewport");
  const svgMap = {
    maze: `
      <svg viewBox="0 0 320 220" class="arena-fallback-svg" fill="none">
        <rect x="30" y="25" width="260" height="170" rx="8" stroke="#14e2ff" stroke-opacity="0.35" stroke-width="1.5"/>
        <path d="M30 85 H135 V55 H215 V140 H100 V165 H245" stroke="#14e2ff" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M85 25 V55 M175 85 V115 M250 55 V115" stroke="#14e2ff" stroke-opacity="0.55" stroke-width="4" stroke-linecap="square"/>
        <circle cx="245" cy="165" r="9" fill="#14e2ff"/>
      </svg>
    `,
    obstacle: `
      <svg viewBox="0 0 320 220" class="arena-fallback-svg" fill="none">
        <path d="M40 165 C100 165, 110 70, 165 70 C220 70, 225 160, 285 110" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="6 5"/>
        <circle cx="115" cy="125" r="14" stroke="#2d6bff" stroke-width="2" fill="#0b152c"/>
        <circle cx="195" cy="95" r="14" stroke="#2d6bff" stroke-width="2" fill="#0b152c"/>
        <circle cx="245" cy="145" r="12" stroke="#2d6bff" stroke-width="2" fill="#0b152c"/>
        <rect x="65" y="138" width="26" height="18" rx="4" fill="#14e2ff"/>
      </svg>
    `,
    soccer: `
      <svg viewBox="0 0 320 220" class="arena-fallback-svg" fill="none">
        <rect x="28" y="32" width="264" height="156" rx="8" stroke="#8b5cf6" stroke-opacity="0.5" stroke-width="1.5"/>
        <line x1="160" y1="32" x2="160" y2="188" stroke="#8b5cf6" stroke-opacity="0.35"/>
        <circle cx="160" cy="110" r="32" stroke="#14e2ff" stroke-opacity="0.45"/>
        <rect x="76" y="96" width="28" height="28" rx="5" fill="#14e2ff"/>
        <rect x="216" y="96" width="28" height="28" rx="5" fill="#8b5cf6"/>
        <circle cx="160" cy="110" r="10" fill="#ffffff"/>
      </svg>
    `
  };

  slots.forEach((slot) => {
    const key = slot.dataset.arena;
    slot.innerHTML = `<div class="arena-fallback">${svgMap[key] || ""}</div>`;
  });
}

function buildMiniBot(bodyColor, glowColor) {
  const bot = new THREE.Group();

  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.16, 0.56),
    new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.78, roughness: 0.28 })
  );
  chassis.position.y = 0.12;
  bot.add(chassis);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.1, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x0d172b, metalness: 0.6, roughness: 0.35 })
  );
  canopy.position.set(0, 0.24, -0.02);
  bot.add(canopy);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.055, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: glowColor,
      emissiveIntensity: 2.6
    })
  );
  visor.position.set(0, 0.17, 0.27);
  bot.add(visor);

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090f1d, roughness: 0.7 });
  const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16);
  [
    [-0.25, 0.11, 0.17],
    [0.25, 0.11, 0.17],
    [-0.25, 0.11, -0.17],
    [0.25, 0.11, -0.17]
  ].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, wy, wz);
    bot.add(w);
  });

  return bot;
}

function createMazeScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1.4, 0.1, 50);
  camera.position.set(0, 4.3, 4.8);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0x88d4ff, 0x081022, 1.3));
  const key = new THREE.PointLight(0x14e2ff, 26, 16);
  key.position.set(2.5, 4, 2.5);
  scene.add(key);

  const stage = new THREE.Group();
  scene.add(stage);

  // Dark floor & cyan grid
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.12, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x091326, metalness: 0.65, roughness: 0.45 })
  );
  floor.position.y = -0.06;
  stage.add(floor);

  const grid = new THREE.GridHelper(4.2, 8, 0x14e2ff, 0x133252);
  grid.position.y = 0.01;
  stage.add(grid);

  // Maze walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x112542,
    emissive: 0x074b68,
    emissiveIntensity: 0.7,
    metalness: 0.75,
    roughness: 0.25
  });
  const wallEdgeMat = new THREE.MeshBasicMaterial({ color: 0x14e2ff, transparent: true, opacity: 0.65 });

  const walls = [
    [0, -2.05, 4.2, 0.12],
    [0, 2.05, 4.2, 0.12],
    [-2.05, 0, 0.12, 4.2],
    [2.05, 0, 0.12, 4.2],
    [-0.95, -0.95, 1.6, 0.14],
    [0.95, -0.35, 0.14, 1.8],
    [-0.2, 0.25, 1.5, 0.14],
    [-0.95, 1.1, 0.14, 1.2],
    [0.55, 1.15, 1.5, 0.14]
  ];

  walls.forEach(([x, z, w, d]) => {
    const h = 0.42;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    mesh.position.set(x, h / 2, z);
    stage.add(mesh);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), wallEdgeMat);
    cap.position.set(x, h + 0.015, z);
    stage.add(cap);
  });

  // Waypoints through the maze
  const waypoints = [
    new THREE.Vector3(-1.45, 0.04, 1.55),
    new THREE.Vector3(-1.45, 0.04, -0.25),
    new THREE.Vector3(-0.35, 0.04, -0.25),
    new THREE.Vector3(-0.35, 0.04, -1.45),
    new THREE.Vector3(1.5, 0.04, -1.45),
    new THREE.Vector3(1.5, 0.04, 0.65),
    new THREE.Vector3(0.15, 0.04, 0.65),
    new THREE.Vector3(0.15, 0.04, 1.65),
    new THREE.Vector3(1.55, 0.04, 1.65)
  ];

  const curve = new THREE.CatmullRomCurve3(waypoints, false, "catmullrom", 0.2);
  const pathTube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 90, 0.03, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x14e2ff, transparent: true, opacity: 0.72 })
  );
  stage.add(pathTube);

  const bot = buildMiniBot(0x7c93b8, 0x14e2ff);
  bot.scale.setScalar(0.85);
  stage.add(bot);

  // Target beacon
  const goalBeacon = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.025, 10, 32),
    new THREE.MeshBasicMaterial({ color: 0x14e2ff })
  );
  goalBeacon.rotation.x = Math.PI / 2;
  goalBeacon.position.set(1.55, 0.06, 1.65);
  stage.add(goalBeacon);

  return {
    scene,
    camera,
    stage,
    update(t, hover, px, py) {
      const progress = (t * (0.11 + hover * 0.06)) % 1;
      const pos = curve.getPointAt(progress);
      const next = curve.getPointAt(Math.min(0.999, progress + 0.02));
      bot.position.set(pos.x, 0, pos.z);
      bot.lookAt(next.x, 0, next.z);

      goalBeacon.scale.setScalar(1 + Math.sin(t * 4) * 0.14);
      stage.rotation.y = Math.sin(t * 0.25) * 0.22 + px * 0.35;
      stage.rotation.x = py * 0.16;
    }
  };
}

function createObstacleScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1.4, 0.1, 50);
  camera.position.set(0, 3.6, 5.2);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0x90b8ff, 0x060c1d, 1.3));
  const blueLight = new THREE.PointLight(0x2d6bff, 30, 16);
  blueLight.position.set(2, 3.5, 2.5);
  scene.add(blueLight);
  const cyanLight = new THREE.PointLight(0x14e2ff, 18, 14);
  cyanLight.position.set(-2.5, 2.5, -1);
  scene.add(cyanLight);

  const stage = new THREE.Group();
  scene.add(stage);

  const track = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.12, 3.4),
    new THREE.MeshStandardMaterial({ color: 0x081225, metalness: 0.6, roughness: 0.45 })
  );
  track.position.y = -0.06;
  stage.add(track);

  const grid = new THREE.GridHelper(5.0, 10, 0x2d6bff, 0x102749);
  grid.position.y = 0.01;
  stage.add(grid);

  // Dynamic obstacle pylons
  const pylonData = [
    [-1.1, -0.55],
    [0.0, 0.55],
    [1.15, -0.5]
  ];
  const pylonRings = [];
  pylonData.forEach(([x, z], idx) => {
    const pylon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.72, 16),
      new THREE.MeshStandardMaterial({
        color: 0x1e3a6e,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.65,
        metalness: 0.7,
        roughness: 0.25
      })
    );
    pylon.position.set(x, 0.36, z);
    stage.add(pylon);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.018, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(x, 0.04, z);
    stage.add(halo);
    pylonRings.push({ halo, offset: idx * 1.3 });
  });

  // Slalom bot + LiDAR scan ring
  const bot = buildMiniBot(0x8aa4cf, 0x38bdf8);
  bot.scale.setScalar(0.95);
  stage.add(bot);

  const lidarArc = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.42, 32, 1, -0.7, 1.4),
    new THREE.MeshBasicMaterial({
      color: 0x14e2ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75
    })
  );
  lidarArc.rotation.x = -Math.PI / 2;
  lidarArc.rotation.z = Math.PI / 2;
  lidarArc.position.set(0, 0.16, 0.25);
  bot.add(lidarArc);

  return {
    scene,
    camera,
    stage,
    update(t, hover, px, py) {
      const speed = 1.15 + hover * 0.55;
      const phase = t * speed;
      const x = Math.sin(phase * 0.7) * 1.95;
      const z = Math.sin(phase * 1.4) * 0.72;
      const dx = Math.cos(phase * 0.7) * 1.95 * 0.7;
      const dz = Math.cos(phase * 1.4) * 0.72 * 1.4;

      bot.position.set(x, 0, z);
      bot.lookAt(x + dx, 0, z + dz);

      const scanScale = 1 + ((t * 1.8) % 1) * 1.4;
      lidarArc.scale.setScalar(scanScale);
      lidarArc.material.opacity = Math.max(0, 0.85 - ((t * 1.8) % 1) * 0.85);

      pylonRings.forEach(({ halo, offset }) => {
        const s = 1 + Math.sin(t * 3.2 + offset) * 0.14;
        halo.scale.setScalar(s);
      });

      stage.rotation.y = Math.sin(t * 0.22) * 0.18 + px * 0.35;
      stage.rotation.x = py * 0.16;
    }
  };
}

function createSoccerScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1.4, 0.1, 50);
  camera.position.set(0, 3.8, 5.1);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xc4b5fd, 0x060b1a, 1.3));
  const violetLight = new THREE.PointLight(0x8b5cf6, 28, 16);
  violetLight.position.set(-2.2, 3.5, 2.2);
  scene.add(violetLight);
  const cyanLight = new THREE.PointLight(0x14e2ff, 26, 16);
  cyanLight.position.set(2.2, 3.5, 2.2);
  scene.add(cyanLight);

  const stage = new THREE.Group();
  scene.add(stage);

  // Pitch base
  const pitch = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 0.12, 3.3),
    new THREE.MeshStandardMaterial({ color: 0x0a1326, metalness: 0.55, roughness: 0.45 })
  );
  pitch.position.y = -0.06;
  stage.add(pitch);

  // Pitch markings
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.65 });
  const centerCircle = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.62, 48), lineMat);
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.y = 0.015;
  stage.add(centerCircle);

  const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 3.0), lineMat);
  midLine.rotation.x = -Math.PI / 2;
  midLine.position.y = 0.015;
  stage.add(midLine);

  // Goals
  [-2.35, 2.35].forEach((gx, idx) => {
    const goalColor = idx === 0 ? 0x14e2ff : 0x8b5cf6;
    const goal = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.48, 1.15),
      new THREE.MeshBasicMaterial({ color: goalColor, wireframe: true, transparent: true, opacity: 0.75 })
    );
    goal.position.set(gx, 0.24, 0);
    stage.add(goal);
  });

  // Two competing striker bots + energy soccer ball
  const strikerA = buildMiniBot(0x89a8d4, 0x14e2ff);
  strikerA.scale.setScalar(0.88);
  stage.add(strikerA);

  const strikerB = buildMiniBot(0x3a2f6e, 0x8b5cf6);
  strikerB.scale.setScalar(0.88);
  stage.add(strikerB);

  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.16, 1),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x14e2ff,
      emissiveIntensity: 2.2,
      roughness: 0.15
    })
  );
  ball.position.y = 0.16;
  stage.add(ball);

  return {
    scene,
    camera,
    stage,
    update(t, hover, px, py) {
      const speed = 1.4 + hover * 0.6;
      const p = t * speed;

      const bx = Math.sin(p) * 1.15;
      const bz = Math.sin(p * 1.7) * 0.65;
      ball.position.set(bx, 0.16 + Math.abs(Math.sin(p * 2)) * 0.04, bz);
      ball.rotation.x = p * 2.4;
      ball.rotation.z = p * 1.8;

      const ax = bx - 0.65 + Math.cos(p * 0.8) * 0.18;
      const az = bz * 0.85 + Math.sin(p * 1.2) * 0.25;
      strikerA.position.set(ax, 0, az);
      strikerA.lookAt(bx, 0, bz);

      const cx = bx + 0.65 + Math.sin(p * 0.8) * 0.18;
      const cz = bz * 0.85 - Math.sin(p * 1.2) * 0.25;
      strikerB.position.set(cx, 0, cz);
      strikerB.lookAt(bx, 0, bz);

      stage.rotation.y = Math.sin(t * 0.2) * 0.2 + px * 0.35;
      stage.rotation.x = py * 0.16;
    }
  };
}

export function initCompetitionArenas(section) {
  if (!section) return { destroy: () => {} };

  const canvas = section.querySelector("#competitions-webgl");
  if (!canvas || !isWebGLAvailable()) {
    mountArenaFallbacks(section);
    return { isFallback: true, destroy: () => {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch {
    mountArenaFallbacks(section);
    return { isFallback: true, destroy: () => {} };
  }

  const reducedMotion = prefersReducedMotion();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const arenas = {
    maze: createMazeScene(),
    obstacle: createObstacleScene(),
    soccer: createSoccerScene()
  };

  const slots = Array.from(section.querySelectorAll(".arena-viewport")).map((el) => {
    const key = el.dataset.arena;
    const card = el.closest(".competition-showcase");
    const state = { el, key, arena: arenas[key], hover: 0, targetHover: 0, px: 0, py: 0 };

    if (card) {
      card.addEventListener("pointerenter", () => {
        state.targetHover = 1;
      });
      card.addEventListener("pointerleave", () => {
        state.targetHover = 0;
        state.px = 0;
        state.py = 0;
      });
      card.addEventListener(
        "pointermove",
        (e) => {
          const r = card.getBoundingClientRect();
          state.px = ((e.clientX - r.left) / r.width - 0.5) * 2;
          state.py = ((e.clientY - r.top) / r.height - 0.5) * 2;
        },
        { passive: true }
      );
    }
    return state;
  });

  function syncCanvasSize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w > 0 && h > 0) {
      renderer.setSize(w, h, false);
    }
  }
  syncCanvasSize();
  window.addEventListener("resize", syncCanvasSize);

  let isVisible = false;
  let rafId = null;
  const timer = new THREE.Timer();
  timer.connect(document);

  const stopObserving = observeVisibility(section, (visible) => {
    isVisible = visible;
    if (visible && !rafId && !reducedMotion) {
      animate();
    } else if (visible && reducedMotion) {
      renderAll(0.4);
    }
  });

  function renderAll(elapsed) {
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

    renderer.setScissorTest(false);
    renderer.clear(true, true, true);
    renderer.setScissorTest(true);

    for (const slot of slots) {
      if (!slot.arena) continue;
      const rect = slot.el.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        rect.bottom < 0 ||
        rect.top > window.innerHeight
      ) {
        continue;
      }

      slot.hover += (slot.targetHover - slot.hover) * 0.08;
      slot.arena.update(elapsed, slot.hover, slot.px, slot.py);

      const left = Math.round(rect.left - canvasRect.left);
      const bottom = Math.round(canvasRect.bottom - rect.bottom);
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);

      renderer.setViewport(left, bottom, width, height);
      renderer.setScissor(left, bottom, width, height);

      slot.arena.camera.aspect = width / height;
      slot.arena.camera.updateProjectionMatrix();
      renderer.render(slot.arena.scene, slot.arena.camera);
    }
  }

  function animate() {
    if (!isVisible) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animate);
    timer.update();
    const elapsed = timer.getElapsed();
    renderAll(elapsed);
  }

  if (reducedMotion) {
    renderAll(0.4);
  }

  return {
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      stopObserving();
      window.removeEventListener("resize", syncCanvasSize);
      timer.dispose();
      renderer.dispose();
    }
  };
}
