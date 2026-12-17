import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "three";
import { computeCountryLabelLayout, initGlobeExperience } from "../src/scenes/globeExperience.js";

const ROOT = path.resolve(import.meta.dirname, "..");

function distPointToRect(px, py, rx, ry, rw, rh) {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.hypot(dx, dy);
}

function rectsOverlap(a, b, pad = 0) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

test("Globe section renders clean color legend for India and Philippines and preserves coordinates/colors", () => {
  const mainJs = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const globeJs = fs.readFileSync(path.join(ROOT, "src/scenes/globeExperience.js"), "utf8");
  const styleCss = fs.readFileSync(path.join(ROOT, "src/style.css"), "utf8");

  assert.match(mainJs, /class="globe-legend"/);
  assert.match(mainJs, /globe-legend-dot is-india/);
  assert.match(mainJs, /globe-legend-dot is-philippines/);
  assert.match(mainJs, /<span class="globe-legend-name">India<\/span>/);
  assert.match(mainJs, /<span class="globe-legend-name">Philippines<\/span>/);

  assert.match(globeJs, /INDIA_COORDS = \{ lat: 20\.59, lon: 78\.96, label: "India" \}/);
  assert.match(globeJs, /PHILIPPINES_COORDS = \{ lat: 14\.59, lon: 120\.98, label: "Philippines" \}/);
  assert.match(globeJs, /addBeacon\(INDIA_COORDS, 0x14e2ff\)/);
  assert.match(globeJs, /addBeacon\(PHILIPPINES_COORDS, 0xa855f7\)/);
  assert.match(globeJs, /<span class="globe-label-text">INDIA<\/span>/);
  assert.match(globeJs, /<span class="globe-label-text">PHILIPPINES<\/span>/);

  assert.match(styleCss, /\.globe-country-label\.is-india/);
  assert.match(styleCss, /\.globe-country-label\.is-philippines/);
  assert.match(styleCss, /\.globe-legend-dot\.is-india\s*\{[^}]*#14e2ff/);
  assert.match(styleCss, /\.globe-legend-dot\.is-philippines\s*\{[^}]*#a855f7/);
});

test("Globe fallback SVG renders connected INDIA and PHILIPPINES labels outside globe circle", () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  globalThis.document = {
    createElement: () => ({
      getContext: () => null
    })
  };

  try {
    const classSet = new Set();
    const container = {
      classList: { add: (c) => classSet.add(c) },
      innerHTML: ""
    };

    const ctrl = initGlobeExperience(container);
    assert.equal(ctrl.isFallback, true);
    assert.equal(classSet.has("canvas-fallback"), true);
    assert.match(container.innerHTML, />INDIA</);
    assert.match(container.innerHTML, />PHILIPPINES</);
    assert.match(container.innerHTML, /#14e2ff/);
    assert.match(container.innerHTML, /#a855f7/);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test("computeCountryLabelLayout keeps INDIA and PHILIPPINES outside globe, clear of route arc, and non-overlapping across viewports", () => {
  const RADIUS = 1.72;
  const latLonToVector3 = (lat, lon, r) => {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);
    return new THREE.Vector3(
      -r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta)
    );
  };
  const getRot = (lat, lon) => {
    const v = latLonToVector3(lat, lon, 1);
    return { rotY: -Math.atan2(v.x, v.z), rotX: Math.asin(v.y) * 0.65 };
  };

  const india = latLonToVector3(20.59, 78.96, RADIUS * 1.015);
  const ph = latLonToVector3(14.59, 120.98, RADIUS * 1.015);
  const mid = india
    .clone()
    .add(ph)
    .multiplyScalar(0.5)
    .normalize()
    .multiplyScalar(RADIUS + india.distanceTo(ph) * 0.48);
  const curve = new THREE.QuadraticBezierCurve3(india, mid, ph);

  const viewports = [
    ["desktop", 540, 490, 44, 68, 104, 26],
    ["tablet", 432, 340, 0, 62, 92, 24],
    ["mobile", 320, 280, 0, 52, 78, 20]
  ];
  const modes = [
    ["bridge", [17.5, 100]],
    ["india", [20.59, 78.96]],
    ["philippines", [14.59, 120.98]]
  ];

  for (const [vpName, width, height, extraX, iw, pw, bh] of viewports) {
    const cam = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    cam.position.set(0, 0, 6.2);
    cam.updateMatrixWorld();

    const rVis = RADIUS * 1.005;
    const rSil = rVis / Math.sqrt(1 - Math.pow(rVis / 6.2, 2));
    const globeRadiusPx = (rSil / (Math.tan((36 * Math.PI) / 360) * 6.2)) * (height / 2);

    for (const [modeName, [lat, lon]] of modes) {
      const g = new THREE.Group();
      const rot = getRot(lat, lon);
      g.rotation.set(rot.rotX, rot.rotY, 0);
      g.updateMatrixWorld(true);

      const proj = (v) => {
        const p = v.clone().applyMatrix4(g.matrixWorld).project(cam);
        return { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height };
      };

      const im = proj(india);
      const pm = proj(ph);
      const arcPoints = [0.2, 0.35, 0.5, 0.65, 0.8].map((t) => proj(curve.getPointAt(t)));

      const result = computeCountryLabelLayout({
        width,
        height,
        extraX,
        globeRadiusPx,
        arcPoints,
        markers: [
          { id: "india", x: im.x, y: im.y, boxW: iw, boxH: bh, preferDirX: im.x <= pm.x ? -1 : 1 },
          { id: "philippines", x: pm.x, y: pm.y, boxW: pw, boxH: bh, preferDirX: pm.x >= im.x ? 1 : -1 }
        ]
      });

      const bIndia = result.india;
      const bPh = result.philippines;
      assert.ok(bIndia && bPh, `${vpName}/${modeName} should place both labels`);
      assert.equal(rectsOverlap(bIndia, bPh, 8), false, `${vpName}/${modeName} labels must not overlap`);

      for (const [labelName, box] of [["india", bIndia], ["philippines", bPh]]) {
        const dGlobe = distPointToRect(width / 2, height / 2, box.x, box.y, box.w, box.h);
        assert.ok(
          dGlobe >= globeRadiusPx + 3,
          `${vpName}/${modeName} ${labelName} must stay outside globe (${dGlobe} < ${globeRadiusPx + 3})`
        );
        assert.ok(box.x >= 6 - extraX - 0.1 && box.x + box.w <= width - 6 + extraX + 0.1);
        assert.ok(box.y >= 5.9 && box.y + box.h <= height - 5.9);

        for (const ap of arcPoints) {
          const dArc = distPointToRect(ap.x, ap.y, box.x, box.y, box.w, box.h);
          assert.ok(dArc >= 24, `${vpName}/${modeName} ${labelName} too close to arc (${dArc})`);
        }
      }
    }
  }
});
