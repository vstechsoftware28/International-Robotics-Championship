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

<<<<<<< HEAD
=======
function distPointToRect(px, py, rx, ry, rw, rh) {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.hypot(dx, dy);
}

function rectsOverlap(a, b, pad = 10) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

export function computeCountryLabelLayout({
  width,
  height,
  extraX = 0,
  globeRadiusPx,
  markers,
  arcPoints = [],
  prevBoxes = null
}) {
  const cx = width / 2;
  const cy = height / 2;
  const pad = 6;
  const minX = pad - extraX;
  const maxX = width - pad + extraX;
  const minY = pad;
  const maxY = height - pad;

  const placed = {};
  const placedList = [];

  for (let idx = 0; idx < markers.length; idx++) {
    const marker = markers[idx];
    const bw = marker.boxW || 72;
    const bh = marker.boxH || 24;
    const maxBoxX = Math.max(minX, maxX - bw);
    const maxBoxY = Math.max(minY, maxY - bh);

    const candidates = [
      { x: minX, y: minY },
      { x: maxBoxX, y: minY },
      { x: minX, y: maxBoxY },
      { x: maxBoxX, y: maxBoxY }
    ];

    for (let i = 0; i < 72; i++) {
      const angle = (i / 72) * Math.PI * 2;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      for (const extra of [6, 16, 28, 44]) {
        const r = globeRadiusPx + extra;
        const px = cx + r * ca;
        const py = cy + r * sa;
        const bx = Math.max(minX, Math.min(maxBoxX, px - bw * (0.5 - 0.5 * ca)));
        const by = Math.max(minY, Math.min(maxBoxY, py - bh * (0.5 - 0.5 * sa)));
        candidates.push({ x: bx, y: by });
      }
    }

    const prev = prevBoxes?.[marker.id] || null;
    const preferDirX = marker.preferDirX || 0;

    let best = null;
    let bestScore = Infinity;
    let fallback = null;
    let fallbackScore = Infinity;

    for (const c of candidates) {
      const box = { x: c.x, y: c.y, w: bw, h: bh };
      let overlapsOther = false;
      for (const other of placedList) {
        if (rectsOverlap(box, other, 10)) {
          overlapsOther = true;
          break;
        }
      }
      if (overlapsOther) continue;

      const dGlobe = distPointToRect(cx, cy, c.x, c.y, bw, bh);
      const pcx = c.x + bw / 2;
      const pcy = c.y + bh / 2;
      const dMarker = Math.hypot(pcx - marker.x, pcy - marker.y);

      let minArc = Infinity;
      for (const ap of arcPoints) {
        minArc = Math.min(minArc, distPointToRect(ap.x, ap.y, c.x, c.y, bw, bh));
      }
      const arcPenalty = minArc < 24 ? (24 - minArc) * 18 : 0;
      const sidePenalty = preferDirX && (pcx - cx) * preferDirX < 0 ? 90 : 0;
      const prevPenalty = prev ? Math.hypot(c.x - prev.x, c.y - prev.y) * 0.14 : 0;

      if (dGlobe >= globeRadiusPx + 4) {
        const score = dMarker + arcPenalty + sidePenalty + prevPenalty;
        if (score < bestScore) {
          bestScore = score;
          best = box;
        }
      } else {
        const globeOverlapPenalty = (globeRadiusPx + 4 - dGlobe) * 40;
        const score = dMarker + arcPenalty + globeOverlapPenalty + sidePenalty;
        if (score < fallbackScore) {
          fallbackScore = score;
          fallback = box;
        }
      }
    }

    const chosen = best || fallback || { x: minX, y: minY, w: bw, h: bh };
    placed[marker.id] = chosen;
    placedList.push(chosen);
  }

  return placed;
}

>>>>>>> master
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
<<<<<<< HEAD
        <circle cx="126" cy="168" r="7" fill="#14e2ff"/>
        <circle cx="238" cy="176" r="7" fill="#8b5cf6"/>
=======
        <polyline points="126,168 74,78 60,78" stroke="#14e2ff" stroke-width="1.5" stroke-opacity="0.88" fill="none"/>
        <polyline points="238,176 286,282 300,282" stroke="#a855f7" stroke-width="1.5" stroke-opacity="0.88" fill="none"/>
        <circle cx="126" cy="168" r="7" fill="#14e2ff"/>
        <circle cx="238" cy="176" r="7" fill="#a855f7"/>
        <rect x="4" y="64" width="60" height="24" rx="12" fill="rgba(6, 13, 30, 0.9)" stroke="#14e2ff" stroke-opacity="0.7"/>
        <text x="34" y="80" text-anchor="middle" fill="#e6fbff" font-size="10" font-weight="700" letter-spacing="1.2">INDIA</text>
        <rect x="262" y="270" width="94" height="24" rx="12" fill="rgba(6, 13, 30, 0.9)" stroke="#a855f7" stroke-opacity="0.7"/>
        <text x="309" y="286" text-anchor="middle" fill="#f5ebff" font-size="10" font-weight="700" letter-spacing="1.1">PHILIPPINES</text>
>>>>>>> master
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
<<<<<<< HEAD
    beacons.push({ pulseRing });
    return pos;
  }

  const indiaPos = addBeacon(INDIA_COORDS, 0x14e2ff);
  const phPos = addBeacon(PHILIPPINES_COORDS, 0xa855f7);
=======
    beacons.push({ pulseRing, beaconGroup });
    return { pos, beaconGroup };
  }

  const indiaBeacon = addBeacon(INDIA_COORDS, 0x14e2ff);
  const phBeacon = addBeacon(PHILIPPINES_COORDS, 0xa855f7);
  const indiaPos = indiaBeacon.pos;
  const phPos = phBeacon.pos;
>>>>>>> master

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

<<<<<<< HEAD
=======
  // Overlay for connected country labels ("INDIA" & "PHILIPPINES")
  const labelsOverlay = document.createElement("div");
  labelsOverlay.className = "globe-labels-overlay";
  labelsOverlay.setAttribute("aria-hidden", "true");
  labelsOverlay.innerHTML = `
    <svg class="globe-leaders-svg" aria-hidden="true">
      <polyline class="globe-leader-line is-india" points="0,0 0,0" />
      <polyline class="globe-leader-line is-philippines" points="0,0 0,0" />
      <circle class="globe-leader-anchor is-india" cx="0" cy="0" r="3" />
      <circle class="globe-leader-anchor is-philippines" cx="0" cy="0" r="3" />
    </svg>
    <div class="globe-country-label is-india">
      <span class="globe-label-dot"></span>
      <span class="globe-label-text">INDIA</span>
    </div>
    <div class="globe-country-label is-philippines">
      <span class="globe-label-dot"></span>
      <span class="globe-label-text">PHILIPPINES</span>
    </div>
  `;
  container.appendChild(labelsOverlay);

  const indiaLabelEl = labelsOverlay.querySelector(".globe-country-label.is-india");
  const phLabelEl = labelsOverlay.querySelector(".globe-country-label.is-philippines");
  const indiaLineEl = labelsOverlay.querySelector(".globe-leader-line.is-india");
  const phLineEl = labelsOverlay.querySelector(".globe-leader-line.is-philippines");
  const indiaAnchorEl = labelsOverlay.querySelector(".globe-leader-anchor.is-india");
  const phAnchorEl = labelsOverlay.querySelector(".globe-leader-anchor.is-philippines");

  const tmpMarkerWorld = new THREE.Vector3();
  const tmpProjected = new THREE.Vector3();
  const tmpArcWorld = new THREE.Vector3();
  const arcSampleTs = [0.2, 0.35, 0.5, 0.65, 0.8];
  const smoothedLabelBoxes = { india: null, philippines: null };
  let labelSizes = {
    india: { w: indiaLabelEl.offsetWidth || 68, h: indiaLabelEl.offsetHeight || 26 },
    philippines: { w: phLabelEl.offsetWidth || 104, h: phLabelEl.offsetHeight || 26 }
  };

  function refreshLabelSizes() {
    labelSizes = {
      india: { w: indiaLabelEl.offsetWidth || 68, h: indiaLabelEl.offsetHeight || 26 },
      philippines: { w: phLabelEl.offsetWidth || 104, h: phLabelEl.offsetHeight || 26 }
    };
  }

  function updateCountryLabels() {
    const cw = container.clientWidth || w;
    const ch = container.clientHeight || h;
    if (cw <= 0 || ch <= 0) return;

    camera.updateMatrixWorld();
    globeGroup.updateMatrixWorld(true);

    const projectLocal = (localVec) => {
      tmpProjected.copy(localVec).applyMatrix4(globeGroup.matrixWorld).project(camera);
      return {
        x: (tmpProjected.x * 0.5 + 0.5) * cw,
        y: (-tmpProjected.y * 0.5 + 0.5) * ch
      };
    };

    const projectMarker = (beaconGroup) => {
      beaconGroup.getWorldPosition(tmpMarkerWorld);
      const normalZ = tmpMarkerWorld.clone().normalize().z;
      tmpProjected.copy(tmpMarkerWorld).project(camera);
      return {
        x: (tmpProjected.x * 0.5 + 0.5) * cw,
        y: (-tmpProjected.y * 0.5 + 0.5) * ch,
        visibility: THREE.MathUtils.clamp((normalZ + 0.14) / 0.3, 0, 1)
      };
    };

    const indiaScreen = projectMarker(indiaBeacon.beaconGroup);
    const phScreen = projectMarker(phBeacon.beaconGroup);

    const rVis = RADIUS * 1.005;
    const rSil = rVis / Math.sqrt(1 - Math.pow(rVis / camera.position.z, 2));
    const globeRadiusPx =
      (rSil / (Math.tan((camera.fov * Math.PI) / 360) * camera.position.z)) * (ch / 2);

    const stageWidth = container.parentElement?.clientWidth || cw;
    const extraX = Math.min(44, Math.max(0, (stageWidth - cw) / 2 - 8));

    const arcPoints = arcSampleTs.map((t) => {
      connectionCurve.getPointAt(t, tmpArcWorld);
      return projectLocal(tmpArcWorld);
    });

    const targetBoxes = computeCountryLabelLayout({
      width: cw,
      height: ch,
      extraX,
      globeRadiusPx,
      arcPoints,
      prevBoxes: smoothedLabelBoxes,
      markers: [
        {
          id: "india",
          x: indiaScreen.x,
          y: indiaScreen.y,
          boxW: labelSizes.india.w,
          boxH: labelSizes.india.h,
          preferDirX: indiaScreen.x <= phScreen.x ? -1 : 1
        },
        {
          id: "philippines",
          x: phScreen.x,
          y: phScreen.y,
          boxW: labelSizes.philippines.w,
          boxH: labelSizes.philippines.h,
          preferDirX: phScreen.x >= indiaScreen.x ? 1 : -1
        }
      ]
    });

    const entries = [
      {
        id: "india",
        screen: indiaScreen,
        target: targetBoxes.india,
        labelEl: indiaLabelEl,
        lineEl: indiaLineEl,
        anchorEl: indiaAnchorEl
      },
      {
        id: "philippines",
        screen: phScreen,
        target: targetBoxes.philippines,
        labelEl: phLabelEl,
        lineEl: phLineEl,
        anchorEl: phAnchorEl
      }
    ];

    const lerpFactor = reducedMotion ? 1 : 0.24;
    for (const item of entries) {
      const prev = smoothedLabelBoxes[item.id];
      const box = prev
        ? {
            x: prev.x + (item.target.x - prev.x) * lerpFactor,
            y: prev.y + (item.target.y - prev.y) * lerpFactor,
            w: item.target.w,
            h: item.target.h
          }
        : item.target;
      smoothedLabelBoxes[item.id] = box;

      item.labelEl.style.transform = `translate3d(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px, 0)`;
      item.labelEl.style.opacity = item.screen.visibility.toFixed(2);

      const attachX = Math.max(box.x, Math.min(item.screen.x, box.x + box.w));
      const attachY = box.y + box.h / 2;
      const boxCenterX = box.x + box.w / 2;
      const elbowDir = item.screen.x < boxCenterX ? -1 : 1;
      const elbowX =
        Math.abs(item.screen.x - attachX) > 14 ? attachX + elbowDir * 10 : attachX;

      item.lineEl.setAttribute(
        "points",
        `${item.screen.x.toFixed(1)},${item.screen.y.toFixed(1)} ${elbowX.toFixed(1)},${attachY.toFixed(1)} ${attachX.toFixed(1)},${attachY.toFixed(1)}`
      );
      item.lineEl.style.opacity = (item.screen.visibility * 0.9).toFixed(2);
      item.anchorEl.setAttribute("cx", item.screen.x.toFixed(1));
      item.anchorEl.setAttribute("cy", item.screen.y.toFixed(1));
      item.anchorEl.style.opacity = item.screen.visibility.toFixed(2);
    }
  }

>>>>>>> master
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
<<<<<<< HEAD
=======
    refreshLabelSizes();
    updateCountryLabels();
>>>>>>> master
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
<<<<<<< HEAD
=======
    updateCountryLabels();
>>>>>>> master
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

<<<<<<< HEAD
  if (reducedMotion) {
    renderFrame(0);
  }

=======
  let destroyed = false;
  if (typeof document !== "undefined" && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (destroyed) return;
      refreshLabelSizes();
      updateCountryLabels();
    });
  }

  renderFrame(0);

>>>>>>> master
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
<<<<<<< HEAD
=======
      destroyed = true;
>>>>>>> master
      if (rafId) cancelAnimationFrame(rafId);
      stopObserving();
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      timer.dispose();
      renderer.dispose();
<<<<<<< HEAD
=======
      labelsOverlay.remove();
>>>>>>> master
    }
  };
}
