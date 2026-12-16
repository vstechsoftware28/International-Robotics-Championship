import * as THREE from "three";
import gsap from "gsap";
import { isWebGLAvailable, observeVisibility, prefersReducedMotion } from "../utils/webgl.js";

const INDIA_COORDS = { lat: 20.59, lon: 78.96, label: "India" };
const PHILIPPINES_COORDS = { lat: 14.59, lon: 120.98, label: "Philippines" };

// Simplified global landmass polygons [lon, lat] for crisp dot-matrix globe rendering
const CONTINENT_POLYGONS = [
  // North America
  [[-168, 65], [-140, 70], [-95, 72], [-78, 62], [-55, 52], [-66, 44], [-80, 26], [-88, 21], [-97, 16], [-84, 9], [-78, 8], [-92, 14], [-105, 20], [-115, 31], [-125, 42], [-136, 56], [-162, 58]],
  // Greenland
  [[-52, 60], [-42, 60], [-20, 72], [-22, 82], [-55, 81], [-68, 76]],
  // South America
  [[-80, 10], [-72, 12], [-60, 8], [-48, 0], [-35, -6], [-39, -18], [-48, -28], [-58, -38], [-66, -54], [-74, -52], [-75, -38], [-71, -18], [-81, -5]],
  // Europe
  [[-9, 36], [-9, 43], [-2, 44], [-5, 50], [2, 51], [8, 55], [5, 61], [18, 70], [32, 69], [42, 66], [42, 46], [28, 41], [22, 37], [15, 38], [8, 44], [3, 42], [-5, 36]],
  // Africa
  [[-17, 15], [-13, 28], [-6, 36], [10, 37], [25, 32], [33, 31], [43, 12], [51, 12], [44, 2], [40, -11], [35, -25], [28, -33], [18, -35], [14, -22], [11, -6], [8, 4], [-8, 5], [-16, 11]],
  // Eurasia / Asia mainland + India + Southeast Asia
  [[36, 42], [44, 67], [70, 73], [105, 76], [140, 72], [174, 66], [162, 56], [142, 52], [134, 42], [128, 35], [122, 39], [122, 30], [114, 22], [108, 21], [109, 12], [103, 2], [100, 12], [96, 16], [90, 22], [85, 19], [80, 12], [77, 8], [72, 20], [67, 24], [60, 25], [54, 24], [48, 29], [36, 31]],
  // Arabian Peninsula
  [[35, 30], [48, 29], [59, 22], [53, 16], [44, 13], [39, 21]],
  // Philippines Archipelago
  [[119.5, 18.6], [122.5, 18.2], [124.2, 14.0], [126.4, 9.5], [125.6, 5.6], [121.8, 6.2], [119.8, 10.5], [118.2, 9.2], [119.8, 14.5]],
  // Japan
  [[130, 31], [136, 34], [141, 38], [145, 44], [141, 45], [137, 37], [131, 34]],
  // Indonesia / Borneo / Sumatra / Java
  [[96, 5], [105, -5], [115, -8], [118, -3], [117, 5], [108, 1], [101, -1]],
  // Australia
  [[114, -22], [122, -17], [131, -12], [137, -14], [142, -11], [149, -20], [153, -28], [149, -37], [140, -38], [130, -32], [115, -34], [113, -27]]
];

function pointInPolygon(lon, lat, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLand(lon, lat) {
  for (let i = 0; i < CONTINENT_POLYGONS.length; i++) {
    if (pointInPolygon(lon, lat, CONTINENT_POLYGONS[i])) return true;
  }
  return false;
}

function latLonToVector3(lat, lon, radius) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function getTargetRotationForCoords(lat, lon) {
  const vec = latLonToVector3(lat, lon, 1);
  const rotY = -Math.atan2(vec.x, vec.z);
  const rotX = Math.asin(vec.y) * 0.65;
  return { rotX, rotY };
}

function mountGlobeFallback(container) {
  container.classList.add("canvas-fallback");
  container.innerHTML = `
    <div class="globe-fallback" aria-hidden="true">
      <svg viewBox="0 0 360 360" fill="none">
        <defs>
          <radialGradient id="gGrad" cx="45%" cy="40%" r="55%">
            <stop offset="0%" stop-color="#14e2ff" stop-opacity="0.22"/>
            <stop offset="65%" stop-color="#2d6bff" stop-opacity="0.08"/>
            <stop offset="100%" stop-color="#040814" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <circle cx="180" cy="180" r="145" fill="url(#gGrad)" stroke="#2d6bff" stroke-opacity="0.45" stroke-width="1.5"/>
        <ellipse cx="180" cy="180" rx="145" ry="52" stroke="#14e2ff" stroke-opacity="0.25"/>
        <ellipse cx="180" cy="180" rx="68" ry="145" stroke="#14e2ff" stroke-opacity="0.25"/>
        <path d="M126 168 Q182 108 238 176" stroke="#14e2ff" stroke-width="2.5" stroke-dasharray="5 4"/>
        <circle cx="126" cy="168" r="7" fill="#14e2ff"/>
        <circle cx="238" cy="176" r="7" fill="#8b5cf6"/>
      </svg>
    </div>
  `;
}

export function initGlobeExperience(container) {
  if (!container) return { focusHub: () => {}, destroy: () => {} };

  if (!isWebGLAvailable()) {
    mountGlobeFallback(container);
    return { isFallback: true, focusHub: () => {}, destroy: () => {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch {
    mountGlobeFallback(container);
    return { isFallback: true, focusHub: () => {}, destroy: () => {} };
  }

  const reducedMotion = prefersReducedMotion();
  const scene = new THREE.Scene();

  const w = container.clientWidth || 520;
  const h = container.clientHeight || 520;

  const camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 100);
  camera.position.set(0, 0, 6.2);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  // Lighting
  scene.add(new THREE.HemisphereLight(0x90d4ff, 0x050914, 1.1));
  const rimCyan = new THREE.PointLight(0x14e2ff, 26, 16);
  rimCyan.position.set(3.5, 2.5, 4);
  scene.add(rimCyan);

  const rimViolet = new THREE.PointLight(0x8b5cf6, 22, 16);
  rimViolet.position.set(-3.5, -2.0, 3);
  scene.add(rimViolet);

  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  const RADIUS = 1.72;

  // Inner dark obsidian globe core
  const coreSphere = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS * 0.985, 48, 48),
    new THREE.MeshStandardMaterial({
      color: 0x050b1a,
      metalness: 0.45,
      roughness: 0.72
    })
  );
  globeGroup.add(coreSphere);

  // Subtle lat/lon graticule wireframe
  const graticule = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS * 0.996, 28, 20),
    new THREE.MeshBasicMaterial({
      color: 0x1e40af,
      wireframe: true,
      transparent: true,
      opacity: 0.16
    })
  );
  globeGroup.add(graticule);

  // Outer atmospheric glow halo
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS * 1.12, 40, 40),
    new THREE.MeshBasicMaterial({
      color: 0x14e2ff,
      transparent: true,
      opacity: 0.06,
      side: THREE.BackSide
    })
  );
  globeGroup.add(atmo);

  // Landmass Fibonacci dot-matrix
  const totalSamples = 4200;
  const landPoints = [];
  const landColors = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < totalSamples; i++) {
    const y = 1 - (i / (totalSamples - 1)) * 2;
    const lat = Math.asin(y) * (180 / Math.PI);
    const theta = goldenAngle * i;
    const lon = (((theta * 180) / Math.PI) % 360 + 540) % 360 - 180;

    if (isLand(lon, lat)) {
      const pos = latLonToVector3(lat, lon, RADIUS * 1.005);
      landPoints.push(pos.x, pos.y, pos.z);

      // Highlight South & Southeast Asia corridor slightly brighter cyan
      const isCorridorRegion = lon > 65 && lon < 130 && lat > 0 && lat < 36;
      const color = isCorridorRegion ? new THREE.Color(0x38bdf8) : new THREE.Color(0x2563eb);
      landColors.push(color.r, color.g, color.b);
    }
  }

  const landGeo = new THREE.BufferGeometry();
  landGeo.setAttribute("position", new THREE.Float32BufferAttribute(landPoints, 3));
  landGeo.setAttribute("color", new THREE.Float32BufferAttribute(landColors, 3));

  const landDots = new THREE.Points(
    landGeo,
    new THREE.PointsMaterial({
      size: 0.038,
      vertexColors: true,
      transparent: true,
      opacity: 0.9
    })
  );
  globeGroup.add(landDots);

  // India & Philippines Beacons
  const beacons = [];
  function addBeacon(coords, colorHex) {
    const pos = latLonToVector3(coords.lat, coords.lon, RADIUS * 1.015);
    const normal = pos.clone().normalize();

    const beaconGroup = new THREE.Group();
    beaconGroup.position.copy(pos);
    beaconGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 16, 16),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    beaconGroup.add(core);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.025, 0.26, 12),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78 })
    );
    pillar.position.y = 0.13;
    beaconGroup.add(pillar);

    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.088, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9
      })
    );
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.y = 0.01;
    beaconGroup.add(pulseRing);

    globeGroup.add(beaconGroup);
    beacons.push({ pulseRing });
    return pos;
  }

  const indiaPos = addBeacon(INDIA_COORDS, 0x14e2ff);
  const phPos = addBeacon(PHILIPPINES_COORDS, 0xa855f7);

  // Glowing 3D Arc between India and Philippines
  const midPoint = indiaPos.clone().add(phPos).multiplyScalar(0.5);
  const arcAltitude = RADIUS + indiaPos.distanceTo(phPos) * 0.48;
  midPoint.normalize().multiplyScalar(arcAltitude);

  const connectionCurve = new THREE.QuadraticBezierCurve3(indiaPos, midPoint, phPos);
  const arcTube = new THREE.Mesh(
    new THREE.TubeGeometry(connectionCurve, 64, 0.016, 8, false),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85
    })
  );
  globeGroup.add(arcTube);

  // Traveling energy pulses along the India <-> Philippines bridge
  const pulses = [
    { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })), offset: 0, dir: 1 },
    { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), new THREE.MeshBasicMaterial({ color: 0x14e2ff })), offset: 0.48, dir: 1 },
    { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), new THREE.MeshBasicMaterial({ color: 0xc084fc })), offset: 0.25, dir: -1 }
  ];
  pulses.forEach((p) => globeGroup.add(p.mesh));

  // Orbital satellite ring around globe
  const orbitalRing = new THREE.Mesh(
    new THREE.TorusGeometry(RADIUS * 1.24, 0.008, 10, 120),
    new THREE.MeshBasicMaterial({ color: 0x14e2ff, transparent: true, opacity: 0.35 })
  );
  orbitalRing.rotation.set(1.2, 0.35, 0);
  globeGroup.add(orbitalRing);

  // Initial orientation centered between India & Philippines (~100°E, 17°N)
  const initialRot = getTargetRotationForCoords(17.5, 100.0);
  let targetRotX = initialRot.rotX;
  let targetRotY = initialRot.rotY;
  globeGroup.rotation.set(targetRotX, targetRotY, 0);

  // Interactive pointer drag & hover
  let isDragging = false;
  let prevX = 0;
  let prevY = 0;
  let autoDrift = true;

  const dom = renderer.domElement;
  dom.style.cursor = "grab";

  const onPointerDown = (e) => {
    isDragging = true;
    autoDrift = false;
    prevX = e.clientX;
    prevY = e.clientY;
    dom.style.cursor = "grabbing";
  };

  const onPointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;

    targetRotY += dx * 0.008;
    targetRotX = Math.max(-0.9, Math.min(0.9, targetRotX + dy * 0.006));
  };

  const onPointerUp = () => {
    if (!isDragging) return;
    isDragging = false;
    dom.style.cursor = "grab";
  };

  dom.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp);

  const onResize = () => {
    const nw = container.clientWidth || 400;
    const nh = container.clientHeight || 400;
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  };
  window.addEventListener("resize", onResize);

  let isVisible = false;
  let rafId = null;
  const timer = new THREE.Timer();
  timer.connect(document);

  const stopObserving = observeVisibility(container, (visible) => {
    isVisible = visible;
    if (visible && !rafId && !reducedMotion) {
      animate();
    } else if (visible && reducedMotion) {
      renderFrame(0);
    }
  });

  function renderFrame(elapsed) {
    if (autoDrift && !reducedMotion && !isDragging) {
      // Gentle oscillation around the India-Philippines corridor so both stay prominently visible
      globeGroup.rotation.y += (targetRotY + Math.sin(elapsed * 0.35) * 0.22 - globeGroup.rotation.y) * 0.05;
      globeGroup.rotation.x += (targetRotX + Math.cos(elapsed * 0.28) * 0.05 - globeGroup.rotation.x) * 0.05;
    } else {
      globeGroup.rotation.y += (targetRotY - globeGroup.rotation.y) * 0.08;
      globeGroup.rotation.x += (targetRotX - globeGroup.rotation.x) * 0.08;
    }

    beacons.forEach(({ pulseRing }, idx) => {
      const cycle = ((elapsed * 0.8 + idx * 0.5) % 1);
      pulseRing.scale.setScalar(1 + cycle * 2.4);
      pulseRing.material.opacity = Math.max(0, 0.9 - cycle * 0.9);
    });

    pulses.forEach((p) => {
      const raw = (elapsed * 0.36 + p.offset) % 1;
      const t = p.dir > 0 ? raw : 1 - raw;
      p.mesh.position.copy(connectionCurve.getPointAt(t));
    });

    orbitalRing.rotation.z = elapsed * 0.12;
    renderer.render(scene, camera);
  }

  function animate() {
    if (!isVisible) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animate);
    timer.update();
    renderFrame(timer.getElapsed());
  }

  if (reducedMotion) {
    renderFrame(0);
  }

  return {
    focusHub(mode) {
      let coords = { lat: 17.5, lon: 100.0 };
      if (mode === "india") coords = INDIA_COORDS;
      if (mode === "philippines") coords = PHILIPPINES_COORDS;
      const next = getTargetRotationForCoords(coords.lat, coords.lon);
      autoDrift = mode === "bridge";

      const proxy = { rx: targetRotX, ry: targetRotY };
      gsap.to(proxy, {
        rx: next.rotX,
        ry: next.rotY,
        duration: 1.1,
        ease: "power3.out",
        onUpdate: () => {
          targetRotX = proxy.rx;
          targetRotY = proxy.ry;
          if (reducedMotion) renderFrame(0);
        }
      });
    },
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      stopObserving();
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      timer.dispose();
      renderer.dispose();
    }
  };
}
