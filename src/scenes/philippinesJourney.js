import * as THREE from "three";
import gsap from "gsap";

function mat(opts) {
  return new THREE.MeshStandardMaterial(opts);
}

function makeCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeBannerTexture(title, subtitle, accentColor = "#38bdf8", badgeText = "") {
  return makeCanvasTexture(1024, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#071226");
    grad.addColorStop(1, "#102142");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 8, w, 8);

    ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 18, w - 20, h - 34);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 38px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(title, w / 2, subtitle ? 76 : h / 2);

    if (subtitle) {
      ctx.fillStyle = accentColor;
      ctx.font = "600 23px 'JetBrains Mono', monospace";
      ctx.fillText(subtitle, w / 2, 134);
    }

    if (badgeText) {
      ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
      ctx.fillRect(w - 290, 26, 266, 36);
      ctx.fillStyle = "#fcd34d";
      ctx.font = "bold 17px 'JetBrains Mono', monospace";
      ctx.fillText(badgeText, w - 157, 45);
    }
  });
}

function makeIndiaFlagTex() {
  return makeCanvasTexture(240, 160, (ctx, w, h) => {
    ctx.fillStyle = "#FF9933";
    ctx.fillRect(0, 0, w, h / 3);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, h / 3, w, h / 3);
    ctx.fillStyle = "#138808";
    ctx.fillRect(0, (h * 2) / 3, w, h / 3);
    ctx.strokeStyle = "#000080";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h / 8, 0, Math.PI * 2);
    ctx.stroke();
  });
}

function makePhilippinesFlagTex() {
  return makeCanvasTexture(240, 160, (ctx, w, h) => {
    ctx.fillStyle = "#0038A8";
    ctx.fillRect(0, 0, w, h / 2);
    ctx.fillStyle = "#CE1126";
    ctx.fillRect(0, h / 2, w, h / 2);
    // White triangle at hoist
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.42, h / 2);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    // Stylized golden sun
    ctx.fillStyle = "#FCD116";
    ctx.beginPath();
    ctx.arc(w * 0.14, h / 2, 16, 0, Math.PI * 2);
    ctx.fill();
  });
}

function createTravelPerson(jacketHex, packHex = 0x0f172a, isOfficial = false, withSuitcase = false) {
  const root = new THREE.Group();
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = 0.56;
  root.add(bodyRoot);

  const pantMat = mat({ color: isOfficial ? 0x0f172a : 0x1e293b, roughness: 0.72 });
  const skinMat = mat({ color: 0xe6b48c, roughness: 0.55 });
  const coatMat = mat({ color: jacketHex, roughness: 0.45, metalness: 0.08 });

  function makeLeg(xOff) {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.48, 0.12), pantMat);
    mesh.position.y = -0.24;
    mesh.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.17), mat({ color: 0x0f172a }));
    shoe.position.set(0, -0.5, 0.03);
    leg.add(mesh, shoe);
    bodyRoot.add(leg);
    return leg;
  }

  const leftLeg = makeLeg(-0.08);
  const rightLeg = makeLeg(0.08);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.19), coatMat);
  torso.position.y = 0.22;
  torso.castShadow = true;
  bodyRoot.add(torso);

  if (!isOfficial) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.11), mat({ color: packHex }));
    pack.position.set(0, 0.22, -0.14);
    bodyRoot.add(pack);
  }

  function makeArm(xOff) {
    const arm = new THREE.Group();
    arm.position.set(xOff, 0.39, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.3, 0.095), coatMat);
    sleeve.position.y = -0.15;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), skinMat);
    hand.position.y = -0.32;
    arm.add(sleeve, hand);
    bodyRoot.add(arm);
    return arm;
  }

  const leftArm = makeArm(-0.21);
  const rightArm = makeArm(0.21);

  const head = new THREE.Group();
  head.position.set(0, 0.46, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat);
  skull.position.y = 0.14;
  skull.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mat({ color: 0x1e293b, roughness: 0.7 })
  );
  hair.position.set(0, 0.155, -0.01);
  head.add(skull, hair);
  bodyRoot.add(head);

  let suitcase = null;
  if (withSuitcase) {
    suitcase = new THREE.Group();
    const caseBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.44, 0.32),
      mat({ color: 0x0ea5e9, metalness: 0.45, roughness: 0.35 })
    );
    caseBox.position.y = 0.25;
    caseBox.castShadow = true;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.12), mat({ color: 0x94a3b8 }));
    handle.position.y = 0.56;
    suitcase.add(caseBox, handle);
    suitcase.position.set(0.32, 0, -0.08);
    root.add(suitcase);
  }

  return { group: root, bodyRoot, leftLeg, rightLeg, leftArm, rightArm, head, suitcase };
}

function posePerson(p, { sit = 0, walk = 0, gesture = 0, yaw = 0 }) {
  p.group.rotation.y = yaw;
  const w = Math.max(0, 1 - sit);
  p.leftLeg.rotation.x = Math.sin(walk) * 0.55 * w + sit * (-Math.PI / 2 + 0.1);
  p.rightLeg.rotation.x = -Math.sin(walk) * 0.55 * w + sit * (-Math.PI / 2 + 0.1);
  p.bodyRoot.position.y = 0.56 * (1 - sit) + 0.28 * sit;
  p.leftArm.rotation.x = -Math.sin(walk) * 0.45 * w - sit * 0.4;
  p.rightArm.rotation.x = Math.sin(walk) * 0.45 * w - gesture * 0.7;
  p.rightArm.rotation.z = gesture > 0.1 ? -0.35 : -0.06;
  p.head.rotation.y = Math.sin(gesture * 2.2) * 0.22;
}

/**
 * Detailed Commercial Passenger Airliner (spinning turbofans, cockpit windows, cabin glow, retractable gear)
 */
function buildPassengerAirliner(accentHex) {
  const root = new THREE.Group();
  const craft = new THREE.Group();
  root.add(craft);

  const whiteCoat = mat({ color: 0xf8fafc, metalness: 0.28, roughness: 0.25 });
  const accentMat = mat({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.25, metalness: 0.5 });
  const darkMetal = mat({ color: 0x0f172a, metalness: 0.75, roughness: 0.35 });

  // Fuselage cylinder aligned along X
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 6.2, 24), whiteCoat);
  fuselage.rotation.z = Math.PI / 2;
  fuselage.castShadow = true;
  craft.add(fuselage);

  // Belly competition stripe
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 5.4, 20, 1, false, 0, Math.PI), accentMat);
  belly.rotation.z = Math.PI / 2;
  belly.rotation.x = Math.PI;
  craft.add(belly);

  // Conical Nose + Tinted Cockpit Glass
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.85, 24), whiteCoat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 4.02;
  nose.castShadow = true;
  craft.add(nose);

  const cockpitGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.66, 0.78, 0.45, 16, 1, false, -0.7, 1.4),
    mat({ color: 0x020617, metalness: 0.92, roughness: 0.08 })
  );
  cockpitGlass.rotation.z = -Math.PI / 2;
  cockpitGlass.rotation.x = -Math.PI / 2;
  cockpitGlass.position.set(3.45, 0.32, 0);
  craft.add(cockpitGlass);

  // Illuminated Passenger Cabin Window Strip
  const windowStrip = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.16, 1.72),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd })
  );
  windowStrip.position.set(0.2, 0.22, 0);
  craft.add(windowStrip);

  // Tapered Tail Cone + Vertical Fin (India Tricolour accent tail)
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.0, 20), whiteCoat);
  tailCone.rotation.z = Math.PI / 2;
  tailCone.position.x = -4.05;
  craft.add(tailCone);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.8, 0.12), accentMat);
  fin.position.set(-3.7, 1.25, 0);
  fin.rotation.z = 0.28;
  fin.castShadow = true;
  craft.add(fin);

  const tailPlane = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 3.4), whiteCoat);
  tailPlane.position.set(-4.0, 0.35, 0);
  craft.add(tailPlane);

  // Swept Main Wings + Winglets
  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.11, 4.4), whiteCoat);
    wing.position.set(-0.15, -0.18, side * 2.5);
    wing.rotation.y = side * -0.26;
    wing.castShadow = true;
    craft.add(wing);

    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.09), accentMat);
    winglet.position.set(-0.78, 0.08, side * 4.65);
    winglet.rotation.x = side * 0.2;
    craft.add(winglet);
  });

  // Wingtip Navigation Strobe Lights
  const strobeLeft = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  strobeLeft.position.set(-0.7, -0.15, -4.68);
  const strobeRight = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  strobeRight.position.set(-0.7, -0.15, 4.68);
  craft.add(strobeLeft, strobeRight);

  // Twin Under-Wing Jet Engines with Spinning Fan Blades
  const engineFans = [];
  [-1.95, 1.95].forEach((ez) => {
    const pod = new THREE.Group();
    pod.position.set(0.45, -0.56, ez);
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.33, 1.35, 18), whiteCoat);
    cowl.rotation.z = Math.PI / 2;
    cowl.castShadow = true;
    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12), darkMetal);
    intake.rotation.z = Math.PI / 2;
    intake.position.x = 0.65;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.56, 0.09), mat({ color: 0xcbd5e1, metalness: 0.9 }));
    blade.position.x = 0.66;
    pod.add(cowl, intake, blade);
    craft.add(pod);
    engineFans.push(blade);
  });

  // Retractable Nose & Main Landing Gear
  const gears = [];
  [
    [2.9, -0.75, 0],
    [-0.4, -0.75, -1.05],
    [-0.4, -0.75, 1.05]
  ].forEach(([gx, gy, gz]) => {
    const gGroup = new THREE.Group();
    gGroup.position.set(gx, gy, gz);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.58, 8), darkMetal);
    strut.position.y = -0.29;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 14), darkMetal);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = -0.58;
    gGroup.add(strut, wheel);
    craft.add(gGroup);
    gears.push({ group: gGroup, wheel });
  });

  return { root, craft, engineFans, gears, strobeLeft, strobeRight };
}

/**
 * Reusable Competition Robot Builder for Intro & Day 1 Arena
 */
function buildCompetitionBot(bodyHex, glowHex, mode = "obstacle") {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.24, 0.68),
    mat({ color: bodyHex, metalness: 0.72, roughness: 0.25 })
  );
  body.position.y = 0.2;
  body.castShadow = true;
  g.add(body);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.09, 0.44),
    new THREE.MeshBasicMaterial({ color: glowHex })
  );
  visor.position.set(0.36, 0.26, 0);
  g.add(visor);

  let turret = null;
  let scanCone = null;
  let kicker = null;

  if (mode === "obstacle") {
    turret = new THREE.Group();
    turret.position.set(0.16, 0.39, 0);
    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.16, 12),
      mat({ color: 0x0f172a, emissive: glowHex, emissiveIntensity: 0.45 })
    );
    scanCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 2.0, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    scanCone.rotation.z = Math.PI / 2;
    scanCone.position.x = 1.1;
    turret.add(dome, scanCone);
    g.add(turret);
  } else {
    kicker = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.15, 0.44),
      mat({ color: glowHex, emissive: glowHex, emissiveIntensity: 0.55 })
    );
    kicker.position.set(0.45, 0.13, 0);
    g.add(kicker);
  }

  return { group: g, turret, scanCone, kicker };
}

/**
 * Builds the Complete Continuous 3D Journey for either "obstacle" or "soccer"
 */
export function buildPhilippinesJourney(variant, onChapter, onBenefitStep) {
  const isObstacle = variant === "obstacle";
  const accentHex = isObstacle ? 0x2979ff : 0x9d5cff;
  const accentStr = isObstacle ? "#38bdf8" : "#c084fc";
  const secondaryHex = 0x00f0ff;

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(isObstacle ? 0x040b1d : 0x06071c);
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.015);

  const camera = new THREE.PerspectiveCamera(48, 16 / 10, 0.1, 160);

  const hemi = new THREE.HemisphereLight(0xa5d8ff, 0x091124, 1.35);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5e4, 2.1);
  sun.position.set(0, 24, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const world = new THREE.Group();
  scene.add(world);

  // Continuous world ground bed
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 64),
    mat({ color: 0x060e20, roughness: 0.92, metalness: 0.08 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(42, -0.02, 0);
  ground.receiveShadow = true;
  world.add(ground);

  // =========================================================================
  // ZONE 0 (x = -48): COMPETITION UNIQUE INTRO ARENA
  // =========================================================================
  const introZone = new THREE.Group();
  introZone.position.set(-48, 0, 0);
  world.add(introZone);

  let introBotA = null;
  let introBotB = null;
  let introBall = null;
  let introCurve = null;
  const introObstacles = [];

  if (isObstacle) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(14, 0.16, 6.2), mat({ color: 0x09162e, roughness: 0.45 }));
    pad.position.y = 0.08;
    pad.receiveShadow = true;
    introZone.add(pad);
    const grid = new THREE.GridHelper(13.5, 16, 0x2979ff, 0x102749);
    grid.position.y = 0.17;
    introZone.add(grid);

    [
      [-3.0, -0.8],
      [-0.2, 0.9],
      [2.6, -0.7]
    ].forEach(([ox, oz]) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.42, 1.1, 8),
        mat({ color: 0x1d4ed8, emissive: 0x1e40af, emissiveIntensity: 0.7, metalness: 0.6 })
      );
      mesh.position.set(ox, 0.65, oz);
      mesh.castShadow = true;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.035, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(ox, 0.2, oz);
      introZone.add(mesh, ring);
      introObstacles.push({ x: ox, z: oz, ring });
    });

    introCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.6, 0.16, 0),
      new THREE.Vector3(-3.0, 0.16, 1.15),
      new THREE.Vector3(-0.2, 0.16, -1.05),
      new THREE.Vector3(2.6, 0.16, 1.05),
      new THREE.Vector3(5.6, 0.16, 0)
    ]);
    introZone.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(introCurve, 64, 0.04, 8, false),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.5 })
      )
    );
    introBotA = buildCompetitionBot(0x38bdf8, 0x00f0ff, "obstacle");
    introZone.add(introBotA.group);
  } else {
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.16, 7.2), mat({ color: 0x091d28, roughness: 0.7 }));
    pitch.position.y = 0.08;
    introZone.add(pitch);
    const circle = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.08, 36),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, side: THREE.DoubleSide })
    );
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.17;
    introZone.add(circle);

    // Goal post
    const goalPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 1.15, 2.5),
      new THREE.MeshBasicMaterial({ color: 0x9d5cff, wireframe: true })
    );
    goalPost.position.set(5.8, 0.72, 0);
    introZone.add(goalPost);

    introBotA = buildCompetitionBot(0x0ea5e9, 0x00f0ff, "soccer");
    introBotB = buildCompetitionBot(0x7c3aed, 0xc084fc, "soccer");
    introBall = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.24, 1),
      mat({ color: 0xf8fafc, emissive: 0x38bdf8, emissiveIntensity: 0.2 })
    );
    introZone.add(introBotA.group, introBotB.group, introBall);
  }

  // =========================================================================
  // ZONE 1 (x = -26 .. +18): DEPARTURE AIRPORT -> OCEAN FLIGHT -> PH ARRIVAL
  // =========================================================================
  const depTerminal = new THREE.Group();
  depTerminal.position.set(-28, 0, -5.8);
  world.add(depTerminal);

  const termBody = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.2, 4.4), mat({ color: 0x0f1f3d, metalness: 0.45 }));
  termBody.position.y = 2.1;
  depTerminal.add(termBody);
  const termGlass = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 2.5, 0.16),
    mat({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.55, metalness: 0.8 })
  );
  termGlass.position.set(0, 1.9, 2.22);
  depTerminal.add(termGlass);

  // Flight Information Board
  const fids = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.25),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("INTERNATIONAL DEPARTURES", "ROUTE: INDIA → PHILIPPINES · NOW BOARDING", accentStr)
    })
  );
  fids.position.set(0, 3.6, 2.34);
  depTerminal.add(fids);

  // Departure Runway (-34..-15) & Arrival Runway (+9..+22) flanking open Ocean (-15..+9)
  const runwayMat = mat({ color: 0x0f172a, roughness: 0.85 });
  const depRunway = new THREE.Mesh(new THREE.PlaneGeometry(20, 6.2), runwayMat);
  depRunway.rotation.x = -Math.PI / 2;
  depRunway.position.set(-25, 0.02, 1.2);
  const arrRunway = new THREE.Mesh(new THREE.PlaneGeometry(14, 6.2), runwayMat);
  arrRunway.rotation.x = -Math.PI / 2;
  arrRunway.position.set(15.5, 0.02, 1.2);
  world.add(depRunway, arrRunway);

  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  [-33, -29.5, -26, -22.5, -19, 10.5, 14, 17.5, 21].forEach((rx) => {
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.18), stripeMat);
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(rx, 0.03, 1.2);
    world.add(mark);
  });

  // Open Sapphire Ocean between Departure India Coast & Arrival Philippines Coast (-15 .. +9)
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(24.5, 56),
    mat({ color: 0x034078, emissive: 0x011d3a, emissiveIntensity: 0.3, roughness: 0.22, metalness: 0.65 })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(-3, 0.015, 0);
  world.add(ocean);

  const cloudMat = mat({ color: 0xf8fafc, roughness: 0.9, emissive: 0x1e3a8a, emissiveIntensity: 0.12 });
  const clouds = [];
  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    [
      [0, 0, 0, 1.1],
      [0.9, -0.2, 0.3, 0.85],
      [-0.85, -0.15, -0.2, 0.9]
    ].forEach(([cx, cy, cz, cr]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 10), cloudMat);
      puff.position.set(cx, cy, cz);
      cg.add(puff);
    });
    cg.position.set(-14 + i * 2.5, 5.2 + (i % 3) * 1.1, -2.5 + ((i % 2 === 0 ? -1 : 1) * (1.8 + (i % 3))));
    world.add(cg);
    clouds.push(cg);
  }

  // 3D Holographic Digital Globe showing INDIA -> PHILIPPINES Flight Route
  const digitalGlobeGroup = new THREE.Group();
  digitalGlobeGroup.position.set(-2.5, 11.4, -3.6);
  world.add(digitalGlobeGroup);

  const globeCore = new THREE.Mesh(
    new THREE.SphereGeometry(2.15, 24, 18),
    mat({ color: 0x071b3d, emissive: 0x04122b, emissiveIntensity: 0.65, metalness: 0.5, roughness: 0.35 })
  );
  const globeWire = new THREE.Mesh(
    new THREE.SphereGeometry(2.18, 18, 12),
    new THREE.MeshBasicMaterial({ color: accentHex, wireframe: true, transparent: true, opacity: 0.42 })
  );
  digitalGlobeGroup.add(globeCore, globeWire);

  // India & Philippines beacon pins + curved orbital trajectory ring on digital globe
  const indiaPin = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
  );
  indiaPin.position.set(-1.35, 0.72, 1.56);
  const phPin = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  phPin.position.set(1.42, 0.58, 1.54);
  const globeCurve = new THREE.CatmullRomCurve3([
    indiaPin.position.clone(),
    new THREE.Vector3(0.05, 1.38, 2.28),
    phPin.position.clone()
  ]);
  const globeArc = new THREE.Mesh(
    new THREE.TubeGeometry(globeCurve, 32, 0.045, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
  );
  const globeFlightDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  digitalGlobeGroup.add(indiaPin, phPin, globeArc, globeFlightDot);

  // Illuminated Route Arc (INDIA -> PHILIPPINES) floating over ocean sky path
  const routeArc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-19, 1.4, -1.8),
    new THREE.Vector3(-4, 11.8, -1.8),
    new THREE.Vector3(11, 1.4, -1.8)
  ]);
  world.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(routeArc, 48, 0.06, 8, false),
      new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.62 })
    )
  );
  const routeBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.05),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture("INDIA  ✈  PHILIPPINES", "INTERNATIONAL FLIGHT ROUTE MAP", "#00f0ff") })
  );
  routeBanner.position.set(-2.5, 14.3, -3.2);
  world.add(routeBanner);

  // Arrival Terminal (Philippines International Airport — NO invented city or airport name)
  const arrTerminal = new THREE.Group();
  arrTerminal.position.set(15.5, 0, -5.8);
  world.add(arrTerminal);
  const arrBody = new THREE.Mesh(new THREE.BoxGeometry(9.8, 4.0, 4.2), mat({ color: 0x162447, metalness: 0.4 }));
  arrBody.position.y = 2.0;
  arrTerminal.add(arrBody);
  const arrSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 1.35),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("WELCOME TO THE PHILIPPINES", "INTERNATIONAL ARRIVAL TERMINAL · DELEGATIONS", "#fcd34d")
    })
  );
  arrSign.position.set(0, 3.35, 2.15);
  arrTerminal.add(arrSign);

  // Commercial Passenger Airliner
  const plane = buildPassengerAirliner(accentHex);
  plane.root.position.set(-24, 1.15, 1.2);
  world.add(plane.root);

  // =========================================================================
  // ZONE 2 (x = +34): DAY 1 — INTERNATIONAL ROBOTICS COMPETITION ARENA
  // =========================================================================
  const compArena = new THREE.Group();
  compArena.position.set(34, 0, 0);
  world.add(compArena);

  const arenaBase = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.16, 12.6),
    mat({ color: 0x0a162e, metalness: 0.5, roughness: 0.4 })
  );
  arenaBase.position.y = 0.08;
  arenaBase.receiveShadow = true;
  compArena.add(arenaBase);

  const day1Board = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 1.7),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("DAY 1 – INTERNATIONAL ROBOTICS CHAMPIONSHIP", isObstacle ? "ESCAPE THROUGH THE OBSTACLE FINALS" : "CLASH ARENA CHAMPIONSHIP", accentStr)
    })
  );
  day1Board.position.set(0, 4.8, -5.8);
  compArena.add(day1Board);

  // Audience bleachers + judges bench + international pennants
  const spectatorRows = [];
  [-4.6, -5.3].forEach((sz, rIdx) => {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.55 + rIdx * 0.45, 0.8), mat({ color: 0x1e293b }));
    bench.position.set(0, 0.3 + rIdx * 0.25, sz);
    compArena.add(bench);
    for (let sx = -5.2; sx <= 5.2; sx += 0.9) {
      const fan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 0.52, 8),
        mat({ color: (Math.abs(Math.round(sx)) + rIdx) % 2 === 0 ? accentHex : 0x38bdf8 })
      );
      fan.position.set(sx, 0.85 + rIdx * 0.5, sz);
      compArena.add(fan);
      spectatorRows.push({ mesh: fan, phase: sx + rIdx });
    }
  });

  // India & Philippines Arena Display Flags
  const indPole = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshBasicMaterial({ map: makeIndiaFlagTex(), side: THREE.DoubleSide }));
  indPole.position.set(-5.8, 4.2, -5.6);
  const phPole = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshBasicMaterial({ map: makePhilippinesFlagTex(), side: THREE.DoubleSide }));
  phPole.position.set(5.8, 4.2, -5.6);
  compArena.add(indPole, phPole);

  // Judges Desk + Digital Scoreboard beside Stage
  const judgesDesk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.72, 0.9), mat({ color: 0x1e293b, metalness: 0.4 }));
  judgesDesk.position.set(-4.8, 0.48, -2.9);
  compArena.add(judgesDesk);
  [-5.6, -4.0].forEach((jx) => {
    const judge = createTravelPerson(0x0f172a, 0x0f172a, true);
    judge.group.position.set(jx, 0.16, -3.55);
    posePerson(judge, { sit: 1, yaw: 0 });
    compArena.add(judge.group);
  });

  const digitalScoreboard = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 1.3),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("SCOREBOARD · LIVE ARENA", isObstacle ? "SENSORS: ACTIVE | RUN 01" : "MATCH IN PROGRESS · GOAL", "#00f0ff")
    })
  );
  digitalScoreboard.position.set(4.9, 2.8, -3.2);
  compArena.add(digitalScoreboard);

  // Day 1 Competition Pit Tables + Center Arena Action
  const day1Obstacles = [];
  let day1BotA = null;
  let day1Teammate = null;
  let day1BotB = null;
  let day1Ball = null;
  let day1Curve = null;

  if (isObstacle) {
    day1Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.8, 0.2, 1.2),
      new THREE.Vector3(-2.1, 0.2, -0.6),
      new THREE.Vector3(0.4, 0.2, 1.4),
      new THREE.Vector3(2.9, 0.2, -0.8),
      new THREE.Vector3(5.0, 0.2, 0.8)
    ]);
    compArena.add(
      new THREE.Mesh(new THREE.TubeGeometry(day1Curve, 64, 0.045, 8, false), new THREE.MeshBasicMaterial({ color: 0x00f0ff }))
    );
    [
      [-2.1, 0.8],
      [0.4, -0.6],
      [2.9, 0.9]
    ].forEach(([ox, oz]) => {
      const obs = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.4, 1.0, 8),
        mat({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.6 })
      );
      obs.position.set(ox, 0.65, oz);
      compArena.add(obs);
      day1Obstacles.push(obs);
    });
    day1BotA = buildCompetitionBot(0x38bdf8, 0x00f0ff, "obstacle");
    compArena.add(day1BotA.group);
  } else {
    const field = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.08, 5.4), mat({ color: 0x0a2e2c }));
    field.position.set(0, 0.18, 0.4);
    compArena.add(field);
    [-5.1, 5.1].forEach((gx) => {
      const gp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 2.2), new THREE.MeshBasicMaterial({ color: gx > 0 ? 0xc084fc : 0x00f0ff, wireframe: true }));
      gp.position.set(gx, 0.7, 0.4);
      compArena.add(gp);
    });
    day1BotA = buildCompetitionBot(0x0ea5e9, 0x00f0ff, "soccer");
    day1Teammate = buildCompetitionBot(0x38bdf8, 0x00f0ff, "soccer");
    day1BotB = buildCompetitionBot(0x9333ea, 0xc084fc, "soccer");
    day1Ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), mat({ color: 0xffffff }));
    compArena.add(day1BotA.group, day1Teammate.group, day1BotB.group, day1Ball);
  }

  // =========================================================================
  // ZONE 3 (x = +58): DAY 2 — EDUCATIONAL MINISTER MEETING (PLANNED)
  // =========================================================================
  const ministerZone = new THREE.Group();
  ministerZone.position.set(58, 0, 0);
  world.add(ministerZone);

  const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(14, 0.16, 11), mat({ color: 0x172542, roughness: 0.35, metalness: 0.25 }));
  hallFloor.position.y = 0.08;
  ministerZone.add(hallFloor);

  // Classical Pillars + Conference Screen (explicit Planned / Subject to Confirmation)
  [-5.2, -1.8, 1.8, 5.2].forEach((px) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 16), mat({ color: 0xe2e8f0, roughness: 0.3 }));
    col.position.set(px, 2.2, -4.6);
    ministerZone.add(col);
  });
  const ministerScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.6),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("DAY 2 – MEETING WITH EDUCATIONAL MINISTER", "EDUCATION & ROBOTICS DIALOGUE · PLANNED / SUBJECT TO CONFIRMATION", "#fcd34d", "SUBJECT TO CONFIRMATION")
    })
  );
  ministerScreen.position.set(0, 3.6, -4.2);
  ministerZone.add(ministerScreen);

  // Long Conference Table + Flags + Generic Delegations (no minister face/name)
  const confTable = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.78, 2.2), mat({ color: 0x451a03, roughness: 0.25, metalness: 0.2 }));
  confTable.position.set(0, 0.52, 0);
  confTable.castShadow = true;
  ministerZone.add(confTable);

  const mInd = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5), new THREE.MeshBasicMaterial({ map: makeIndiaFlagTex(), side: THREE.DoubleSide }));
  mInd.position.set(-1.1, 1.2, 0);
  const mPh = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5), new THREE.MeshBasicMaterial({ map: makePhilippinesFlagTex(), side: THREE.DoubleSide }));
  mPh.position.set(1.1, 1.2, 0);
  ministerZone.add(mInd, mPh);

  [-2.2, -0.7, 0.7, 2.2].forEach((dx, idx) => {
    const rep = createTravelPerson(0x1e293b, 0x0f172a, true);
    rep.group.position.set(dx, 0.16, -1.5);
    posePerson(rep, { sit: 1, gesture: idx % 2 === 0 ? 0.6 : 0, yaw: 0 });
    ministerZone.add(rep.group);
  });

  // =========================================================================
  // ZONE 4 (x = +80): DAY 3 — EDUCATIONAL SCHOOL VISIT (PLANNED)
  // =========================================================================
  const schoolZone = new THREE.Group();
  schoolZone.position.set(80, 0, 0);
  world.add(schoolZone);

  const schoolLawn = new THREE.Mesh(new THREE.BoxGeometry(15, 0.14, 12), mat({ color: 0x0d3b2e, roughness: 0.85 }));
  schoolLawn.position.y = 0.07;
  schoolZone.add(schoolLawn);

  const schoolBldg = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.6, 3.6), mat({ color: 0xf1f5f9, roughness: 0.45 }));
  schoolBldg.position.set(0, 1.85, -3.8);
  schoolZone.add(schoolBldg);
  const roofTerracotta = new THREE.Mesh(new THREE.ConeGeometry(7.8, 1.4, 4), mat({ color: 0xc2410c, roughness: 0.6 }));
  roofTerracotta.rotation.y = Math.PI / 4;
  roofTerracotta.position.set(0, 4.35, -3.8);
  schoolZone.add(roofTerracotta);

  const schoolBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.45),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("DAY 3 – EDUCATIONAL SCHOOL VISIT", "CLASSROOM INTERACTION & ROBOTICS DEMO · PLANNED / SUBJECT TO CONFIRMATION", "#38bdf8", "SUBJECT TO CONFIRMATION")
    })
  );
  schoolBanner.position.set(0, 2.7, -1.92);
  schoolZone.add(schoolBanner);

  // Classroom Teacher Figure + Courtyard Classroom Tables + Local Students
  const teacher = createTravelPerson(0xf8fafc, 0x0f172a, true);
  teacher.group.scale.setScalar(1.1);
  teacher.group.position.set(0, 0.14, 0.6);
  posePerson(teacher, { gesture: 0.7, yaw: 0 });
  schoolZone.add(teacher.group);

  [-2.6, 2.6].forEach((tx, idx) => {
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.68, 1.4), mat({ color: 0x1e3a5f }));
    table.position.set(tx, 0.48, 0.8);
    const modelBot = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 0.45), mat({ color: idx === 0 ? 0x00f0ff : 0xc084fc, emissive: accentHex, emissiveIntensity: 0.4 }));
    modelBot.position.set(tx, 0.92, 0.8);
    schoolZone.add(table, modelBot);

    const localStd = createTravelPerson(0x0284c7, 0x0f172a, false);
    localStd.group.position.set(tx + 0.8, 0.14, 1.8);
    posePerson(localStd, { gesture: 0.8, yaw: -Math.PI * 0.8 });
    schoolZone.add(localStd.group);
  });

  // =========================================================================
  // ZONE 5 (x = +102): DAY 4 — UNIVERSITY VISIT (PLANNED)
  // =========================================================================
  const uniZone = new THREE.Group();
  uniZone.position.set(102, 0, 0);
  world.add(uniZone);

  const uniFloor = new THREE.Mesh(new THREE.BoxGeometry(15, 0.16, 12), mat({ color: 0x0f1a33, metalness: 0.45 }));
  uniFloor.position.y = 0.08;
  uniZone.add(uniFloor);

  const uniFacade = new THREE.Mesh(new THREE.BoxGeometry(8.2, 5.2, 3.2), mat({ color: 0x0b2545, metalness: 0.72, roughness: 0.18 }));
  uniFacade.position.set(-1.6, 2.65, -4.0);
  const uniWing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.1, 3.6), mat({ color: 0x163868, metalness: 0.65, roughness: 0.22 }));
  uniWing.position.set(4.5, 2.1, -3.5);
  uniZone.add(uniFacade, uniWing);

  // University host engineering students inside lab
  [-1.2, 3.5].forEach((ux, idx) => {
    const uStd = createTravelPerson(idx === 0 ? 0xf8fafc : 0x38bdf8, 0x0f172a, false);
    uStd.group.position.set(ux, 0.16, 0.8);
    posePerson(uStd, { gesture: 0.5, yaw: -Math.PI * 0.2 });
    uniZone.add(uStd.group);
  });

  const uniSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.45),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("DAY 4 – UNIVERSITY VISIT", "ENGINEERING LABORATORIES & ROBOTICS LAB · SUBJECT TO CONFIRMATION", accentStr, "SUBJECT TO CONFIRMATION")
    })
  );
  uniSign.position.set(0, 4.1, -2.35);
  uniZone.add(uniSign);

  // Articulated 3D Research Robotic Arm Demonstration Plinth
  const armPlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.5, 20), mat({ color: 0x1e293b }));
  armPlinth.position.set(1.6, 0.4, 0.6);
  uniZone.add(armPlinth);

  const robotArmBase = new THREE.Group();
  robotArmBase.position.set(1.6, 0.65, 0.6);
  const armUpper = new THREE.Group();
  const link1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), mat({ color: 0x38bdf8, metalness: 0.7 }));
  link1.position.y = 0.75;
  const armFore = new THREE.Group();
  armFore.position.y = 1.45;
  const link2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 0.18), mat({ color: 0xf8fafc, metalness: 0.6 }));
  link2.position.y = 0.6;
  const gripper = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 8, 20), new THREE.MeshBasicMaterial({ color: 0x00f0ff }));
  gripper.position.y = 1.3;
  armFore.add(link2, gripper);
  armUpper.add(link1, armFore);
  robotArmBase.add(armUpper);
  uniZone.add(robotArmBase);

  // =========================================================================
  // ZONE 6 (x = +124): DAY 5 — PHILIPPINE CULTURAL EXPERIENCE (SUNSET)
  // =========================================================================
  const cultureZone = new THREE.Group();
  cultureZone.position.set(124, 0, 0);
  world.add(cultureZone);

  const promenade = new THREE.Mesh(new THREE.BoxGeometry(16, 0.16, 12), mat({ color: 0x1a1426, roughness: 0.75 }));
  promenade.position.y = 0.08;
  cultureZone.add(promenade);

  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.36, 4.4), mat({ color: 0x3b1f2b, roughness: 0.55 }));
  stageDeck.position.set(0, 0.28, -1.8);
  const pavilionRoof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 1.45, 4), mat({ color: 0x7c2d12, roughness: 0.65 }));
  pavilionRoof.rotation.y = Math.PI / 4;
  pavilionRoof.position.set(0, 4.35, -1.8);
  cultureZone.add(stageDeck, pavilionRoof);

  const cultureBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 1.45),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture("DAY 5 – CULTURAL EXPERIENCES IN THE PHILIPPINES", "TRADITIONAL PERFORMANCES · LOCAL ARCHITECTURE · GROUP PHOTOGRAPHS", "#fb7185")
    })
  );
  cultureBanner.position.set(0, 4.0, -4.0);
  cultureZone.add(cultureBanner);

  // Colourful Fiesta Bunting Flags & Bamboo Stage Lights
  const fiestaColors = [0xf43f5e, 0xfbbf24, 0x22c55e, 0x38bdf8, 0xa855f7];
  for (let bi = -4; bi <= 4; bi++) {
    const lantern = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: fiestaColors[Math.abs(bi) % fiestaColors.length] })
    );
    lantern.position.set(bi * 1.15, 3.1 + Math.abs(bi) * 0.08, -1.8);
    cultureZone.add(lantern);
  }

  // Stylized Tropical Palms & Cultural Performers
  [-5.8, 5.8].forEach((px) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 3.8, 8), mat({ color: 0x451a03 }));
    trunk.position.set(px, 1.9, -3.2);
    const frond = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.2, 7), mat({ color: 0x15803d }));
    frond.position.set(px, 4.0, -3.2);
    cultureZone.add(trunk, frond);
  });

  const performers = [-1.4, 1.4].map((dx, idx) => {
    const pf = createTravelPerson(idx === 0 ? 0xf43f5e : 0xfbbf24, 0x0f172a, true);
    pf.group.position.set(dx, 0.45, -1.8);
    cultureZone.add(pf.group);
    return pf;
  });

  // Group camera flash spotlight for memorable photo moment on Day 5
  const photoFlash = new THREE.PointLight(0xffffff, 0, 14);
  photoFlash.position.set(0, 2.5, 3.5);
  cultureZone.add(photoFlash);

  // =========================================================================
  // 4 TRAVELING STUDENTS TRACKED SMOOTHLY ACROSS TERMINAL, FLIGHT & DAYS 1-5
  // =========================================================================
  const crew = [
    createTravelPerson(0x00f0ff, 0x0369a1, false, true),
    createTravelPerson(0xf59e0b, 0x1e293b, false, true),
    createTravelPerson(accentHex, 0x0f172a, false, false),
    createTravelPerson(0x38bdf8, 0x1e1b4b, false, false)
  ];
  crew.forEach((p) => world.add(p.group));

  // Scrubbable Master Animation State
  const state = {
    introProgress: 0,
    goalSplash: 0,
    boardWalk: 0, // 0..1 students walking to gate/aircraft
    arrivedExplore: 0, // 0..1 students disembarking and exploring in Philippines arrival
    schoolEnter: 0, // 0..1 students entering school campus
    planeX: -24,
    planeY: 1.15,
    planePitch: 0,
    planeRoll: 0,
    gearDeploy: 1,
    crewZoneX: -30, // base anchor for student delegation per Day (hidden in flight)
    crewSpreadMode: 0, // 0=airport board, 0.5=PH arrival explore, 1=day1, 2=day2, 3=day3, 4=day4, 5=day5
    flashIntensity: 0,
    sunsetMix: 0, // 0=cool night/tech, 0.4=sky blue flight, 1=warm golden sunset
    camX: -48,
    camY: 3.4,
    camZ: 7.4,
    lookX: -48,
    lookY: 0.6,
    lookZ: 0
  };

  let prevPlaneX = -24;
  let wheelAngle = 0;

  const tl = gsap.timeline({ paused: true, repeat: -1 });

  // CHAPTER 0 (0.0 -> 5.5s): Unique Competition Intro (Obstacle Rover OR Robot Soccer Field)
  tl.addLabel("scene-0", 0)
    .call(() => {
      onChapter?.(0);
      onBenefitStep?.(-1);
    }, null, 0)
    .to(state, {
      introProgress: 1,
      goalSplash: isObstacle ? 0 : 1,
      camX: -46.5,
      camY: 3.1,
      camZ: 6.4,
      lookX: -48,
      lookY: 0.65,
      lookZ: 0,
      duration: 5.5,
      ease: "power1.inOut"
    });

  // CHAPTER 1 (5.5 -> 16.5s): INDIA -> PHILIPPINES Airport Boarding, Takeoff, Cloud/Ocean Flight & Landing
  tl.addLabel("scene-1", 5.5)
    .call(() => {
      onChapter?.(1);
      onBenefitStep?.(-1);
    }, null, 5.5)
    .to(
      state,
      {
        boardWalk: 1,
        camX: -28.5,
        camY: 3.4,
        camZ: 8.6,
        lookX: -26.5,
        lookY: 1.9,
        lookZ: -1.5,
        duration: 3.2,
        ease: "power1.inOut"
      },
      5.5
    )
    // Liftoff from runway into cloud corridor
    .to(
      state,
      {
        planeX: -12,
        planeY: 6.8,
        planePitch: 0.24,
        gearDeploy: 0,
        sunsetMix: 0.45,
        camX: -17.5,
        camY: 5.8,
        camZ: 9.8,
        lookX: -11,
        lookY: 5.8,
        lookZ: 0.5,
        duration: 2.8,
        ease: "power2.in"
      },
      8.7
    )
    // High-altitude Ocean & Cloud Flight tracking INDIA -> PHILIPPINES on 3D Digital Globe
    .to(
      state,
      {
        planeX: 4,
        planeY: 10.2,
        planePitch: 0.02,
        planeRoll: -0.1,
        camX: -2.2,
        camY: 11.4,
        camZ: 12.2,
        lookX: -2.0,
        lookY: 11.0,
        lookZ: -2.2,
        duration: 2.6,
        ease: "none"
      },
      11.5
    )
    // Approach & Touchdown at Philippine Terminal ("WELCOME TO THE PHILIPPINES")
    .to(
      state,
      {
        planeX: 16.5,
        planeY: 1.15,
        planePitch: -0.06,
        planeRoll: 0,
        gearDeploy: 1,
        sunsetMix: 0.15,
        camX: 14.5,
        camY: 3.4,
        camZ: 9.8,
        lookX: 15.5,
        lookY: 2.3,
        lookZ: -2.0,
        duration: 2.4,
        ease: "power2.out"
      },
      14.1
    )
    // Students step out in the Philippines and explore terminal plaza
    .to(
      state,
      {
        crewSpreadMode: 0.5,
        arrivedExplore: 1,
        camX: 15.2,
        camY: 2.8,
        camZ: 8.4,
        lookX: 16.0,
        lookY: 1.6,
        lookZ: -1.4,
        duration: 1.8,
        ease: "sine.inOut"
      },
      16.5
    );

  // CHAPTER 2 (18.3 -> 24.3s): DAY 1 – INTERNATIONAL ROBOTICS COMPETITION
  tl.addLabel("scene-2", 18.3)
    .call(() => {
      onChapter?.(2);
      onBenefitStep?.(-1);
    }, null, 18.3)
    .to(
      state,
      {
        crewZoneX: 34,
        crewSpreadMode: 1,
        sunsetMix: 0,
        camX: 34.5,
        camY: 4.5,
        camZ: 10.6,
        lookX: 34,
        lookY: 2.0,
        lookZ: -1.5,
        duration: 6.0,
        ease: "sine.inOut"
      },
      18.3
    );

  // CHAPTER 3 (24.3 -> 29.3s): DAY 2 – MEETING WITH EDUCATIONAL MINISTER (PLANNED)
  tl.addLabel("scene-3", 24.3)
    .call(() => {
      onChapter?.(3);
      onBenefitStep?.(-1);
    }, null, 24.3)
    .to(
      state,
      {
        crewZoneX: 58,
        crewSpreadMode: 2,
        camX: 59.5,
        camY: 3.3,
        camZ: 8.6,
        lookX: 58,
        lookY: 1.8,
        lookZ: -1.2,
        duration: 5.0,
        ease: "power2.inOut"
      },
      24.3
    );

  // CHAPTER 4 (29.3 -> 34.3s): DAY 3 – EDUCATIONAL SCHOOL VISIT (PLANNED)
  tl.addLabel("scene-4", 29.3)
    .call(() => {
      onChapter?.(4);
      onBenefitStep?.(-1);
    }, null, 29.3)
    .to(
      state,
      {
        crewZoneX: 80,
        crewSpreadMode: 3,
        schoolEnter: 1,
        sunsetMix: 0.25,
        camX: 80.5,
        camY: 3.4,
        camZ: 8.8,
        lookX: 80,
        lookY: 1.6,
        lookZ: -0.8,
        duration: 5.0,
        ease: "sine.inOut"
      },
      29.3
    );

  // CHAPTER 5 (34.3 -> 39.3s): DAY 4 – UNIVERSITY VISIT (PLANNED)
  tl.addLabel("scene-5", 34.3)
    .call(() => {
      onChapter?.(5);
      onBenefitStep?.(-1);
    }, null, 34.3)
    .to(
      state,
      {
        crewZoneX: 102,
        crewSpreadMode: 4,
        sunsetMix: 0.1,
        camX: 101.8,
        camY: 3.6,
        camZ: 9.2,
        lookX: 102.2,
        lookY: 2.1,
        lookZ: -1.0,
        duration: 5.0,
        ease: "power2.inOut"
      },
      34.3
    );

  // CHAPTER 6 (39.3 -> 44.3s): DAY 5 – CULTURAL EXPERIENCES IN THE PHILIPPINES (SUNSET + PHOTO FLASH)
  tl.addLabel("scene-6", 39.3)
    .call(() => {
      onChapter?.(6);
      onBenefitStep?.(-1);
    }, null, 39.3)
    .to(
      state,
      {
        crewZoneX: 124,
        crewSpreadMode: 5,
        sunsetMix: 1,
        camX: 124.2,
        camY: 3.2,
        camZ: 8.8,
        lookX: 124,
        lookY: 1.9,
        lookZ: -1.2,
        duration: 3.5,
        ease: "sine.inOut"
      },
      39.3
    )
    .to(state, { flashIntensity: 1, duration: 0.25 }, 42.4)
    .to(state, { flashIntensity: 0, duration: 0.8 }, 42.65);

  // CHAPTER 7 (44.3 -> 50.8s): BENEFITS REVEAL ONE BY ONE (5 BENEFITS + CLOSING TAGLINE)
  tl.addLabel("scene-7", 44.3)
    .call(() => {
      onChapter?.(7);
      onBenefitStep?.(0);
    }, null, 44.3)
    .call(() => onBenefitStep?.(1), null, 45.5)
    .call(() => onBenefitStep?.(2), null, 46.7)
    .call(() => onBenefitStep?.(3), null, 47.9)
    .call(() => onBenefitStep?.(4), null, 49.1)
    .to(
      state,
      {
        camX: 128.5,
        camY: 5.2,
        camZ: 11.4,
        lookX: 124,
        lookY: 2.0,
        lookZ: -1.2,
        duration: 6.5,
        ease: "sine.inOut"
      },
      44.3
    );

  function syncCrew(t) {
    const mode = state.crewSpreadMode;
    const visibleInFlight = state.planeY > 2.2;
    crew.forEach((p, idx) => {
      p.group.visible = !visibleInFlight;
      if (p.suitcase) p.suitcase.visible = mode < 0.8;

      if (visibleInFlight) return;

      if (mode < 0.25) {
        // Walking at Departure Airport (-32 -> -25) toward aircraft
        const startX = -32.2 + idx * 0.9;
        const endX = -25.2 + idx * 0.4;
        const px = THREE.MathUtils.lerp(startX, endX, state.boardWalk);
        p.group.position.set(px, 0.02, -1.6 + (idx % 2) * 0.8);
        posePerson(p, {
          walk: state.boardWalk > 0.05 && state.boardWalk < 0.96 ? t * 7 + idx : 0,
          yaw: Math.PI / 2
        });
      } else if (mode < 0.8) {
        // Arriving in Philippines terminal promenade & exploring destination
        const px = THREE.MathUtils.lerp(15.2, 13.4 + idx * 1.4, state.arrivedExplore);
        const pz = -1.2 + (idx % 2) * 0.9;
        p.group.position.set(px, 0.02, pz);
        posePerson(p, {
          walk: state.arrivedExplore > 0.05 && state.arrivedExplore < 0.95 ? t * 7 + idx : 0,
          gesture: state.arrivedExplore >= 0.95 ? 0.7 : 0,
          yaw: 0
        });
      } else if (Math.round(mode) === 1) {
        // Day 1 pit tables beside competition floor
        p.group.position.set(30.0 + idx * 2.4, 0.16, 3.6);
        posePerson(p, { gesture: Math.sin(t * 2 + idx) > 0 ? 0.5 : 0, yaw: Math.PI });
      } else if (Math.round(mode) === 2) {
        // Day 2 seated facing officials across conference table
        p.group.position.set(58 + (-2.2 + idx * 1.45), 0.16, 1.45);
        posePerson(p, { sit: 1, gesture: t * 0.6 + idx, yaw: Math.PI });
      } else if (Math.round(mode) === 3) {
        // Day 3 entering school courtyard toward classroom tables
        const side = idx < 2 ? -2.6 : 2.6;
        const enterX = THREE.MathUtils.lerp(74.2 + idx * 0.6, 80 + side - 0.6 + (idx % 2) * 1.1, state.schoolEnter);
        const enterZ = THREE.MathUtils.lerp(4.4, 1.9, state.schoolEnter);
        p.group.position.set(enterX, 0.14, enterZ);
        posePerson(p, {
          walk: state.schoolEnter > 0.05 && state.schoolEnter < 0.92 ? t * 7 + idx : 0,
          gesture: state.schoolEnter >= 0.92 ? 0.45 : 0,
          yaw: Math.PI
        });
      } else if (Math.round(mode) === 4) {
        // Day 4 University Robotics Arm Lab
        p.group.position.set(102 - 2.2 + idx * 1.25, 0.16, 2.2);
        posePerson(p, { gesture: 0.3, yaw: Math.PI * 0.88 });
      } else {
        // Day 5 Group Photo standing together in sunset promenade
        p.group.position.set(124 - 1.5 + idx * 1.0, 0.16, 0.9);
        posePerson(p, { gesture: idx % 2 === 0 ? 0.7 : 0.2, yaw: 0 });
      }
    });
  }

  return {
    scene,
    camera,
    timeline: tl,
    update(t, dt) {
      // Dynamic sky & sunset lighting blend
      const nightCol = new THREE.Color(isObstacle ? 0x040b1d : 0x06071c);
      const flightCol = new THREE.Color(0x0c2d5e);
      const sunsetCol = new THREE.Color(0x2a1438);
      let activeSky = nightCol;
      if (state.sunsetMix <= 0.5) {
        activeSky = nightCol.clone().lerp(flightCol, state.sunsetMix * 2);
      } else {
        activeSky = flightCol.clone().lerp(sunsetCol, (state.sunsetMix - 0.5) * 2);
      }
      scene.background.copy(activeSky);
      scene.fog.color.copy(activeSky);
      sun.color.setHex(state.sunsetMix > 0.6 ? 0xffb35c : 0xfff5e4);

      // Update Intro Scene Bots + Day 1 Bots
      if (isObstacle && introBotA && introCurve) {
        const u = (state.introProgress + t * 0.04) % 1;
        const p = introCurve.getPointAt(u);
        const nxt = introCurve.getPointAt(Math.min(0.999, u + 0.025));
        introBotA.group.position.copy(p);
        introBotA.group.rotation.y = Math.atan2(-(nxt.z - p.z), nxt.x - p.x);
        if (introBotA.turret) introBotA.turret.rotation.y = Math.sin(t * 4.5) * 0.5;
        introObstacles.forEach((o) => {
          const near = Math.hypot(p.x - o.x, p.z - o.z) < 2.0;
          o.ring.material.color.setHex(near ? 0x00f0ff : 0xf59e0b);
        });

        const du = (t * 0.16) % 1;
        const dp = day1Curve.getPointAt(du);
        const dnxt = day1Curve.getPointAt(Math.min(0.999, du + 0.02));
        day1BotA.group.position.copy(dp);
        day1BotA.group.rotation.y = Math.atan2(-(dnxt.z - dp.z), dnxt.x - dp.x);
        if (day1BotA.turret) day1BotA.turret.rotation.y = Math.sin(t * 5) * 0.55;
      } else if (!isObstacle && introBotA && introBall) {
        const kickCycle = (t * 0.45) % 1;
        const strikeX = THREE.MathUtils.lerp(-2.5, 2.2, Math.min(1, kickCycle * 1.4));
        const shotPhase = Math.max(0, (kickCycle - 0.65) / 0.35);
        introBotA.group.position.set(strikeX, 0.16, Math.sin(kickCycle * Math.PI) * -0.5);
        if (introBotA.kicker) introBotA.kicker.rotation.z = shotPhase > 0 ? -0.4 : 0;
        introBotB.group.position.set(2.4, 0.16, Math.cos(t * 1.8) * 0.8);
        introBotB.group.rotation.y = Math.PI;
        introBall.position.set(
          shotPhase > 0 ? THREE.MathUtils.lerp(2.4, 5.7, shotPhase) : strikeX + 0.75,
          0.4 + Math.sin(shotPhase * Math.PI) * 0.6,
          Math.sin(kickCycle * Math.PI) * -0.35
        );

        // Day 1 Championship Football Action: two teammates passing & scoring past defender
        const mCycle = (t * 0.36) % 1;
        day1BotA.group.position.set(-3.4, 0.22, -0.9);
        if (day1Teammate) {
          day1Teammate.group.position.set(THREE.MathUtils.lerp(-0.4, 2.6, Math.max(0, (mCycle - 0.25) / 0.75)), 0.22, 0.8);
          if (day1Teammate.kicker) day1Teammate.kicker.rotation.z = mCycle > 0.7 ? -0.42 : 0;
        }
        day1BotB.group.position.set(2.3, 0.22, Math.sin(t * 2.5) * 1.1);
        day1BotB.group.rotation.y = Math.PI;
        if (mCycle < 0.35) {
          // Pass from BotA to Teammate
          const pU = mCycle / 0.35;
          day1Ball.position.set(THREE.MathUtils.lerp(-2.7, -0.1, pU), 0.42, THREE.MathUtils.lerp(-0.9, 0.8, pU));
        } else {
          // Dribble & goal shot past keeper
          const sU = (mCycle - 0.35) / 0.65;
          day1Ball.position.set(THREE.MathUtils.lerp(-0.1, 5.1, sU), 0.42 + Math.sin(sU * Math.PI) * 0.45, THREE.MathUtils.lerp(0.8, 0.15, sU));
        }
      }

      // Digital Globe rotation & animated India->Philippines beacon dot
      digitalGlobeGroup.rotation.y = Math.sin(t * 0.35) * 0.25;
      const gPos = globeCurve.getPointAt((t * 0.35) % 1);
      globeFlightDot.position.copy(gPos);

      // Aircraft motion, spinning turbines & retractable gear
      const dxPlane = state.planeX - prevPlaneX;
      prevPlaneX = state.planeX;
      wheelAngle -= dxPlane / 0.18;

      plane.root.position.set(state.planeX, state.planeY, 1.2);
      plane.craft.rotation.z = state.planePitch;
      plane.craft.rotation.x = state.planeRoll;
      plane.engineFans.forEach((fan) => {
        fan.rotation.x += dt * 16;
      });
      plane.gears.forEach(({ group, wheel }) => {
        group.scale.y = Math.max(0.01, state.gearDeploy);
        wheel.rotation.z = wheelAngle;
      });
      clouds.forEach((cg, idx) => {
        cg.position.z += Math.sin(t * 0.4 + idx) * 0.002;
      });

      // Audience bounce on Day 1
      spectatorRows.forEach((s) => {
        s.mesh.position.y += Math.sin(t * 5 + s.phase) * 0.0025;
      });

      // University Robotic Arm articulation on Day 4
      armUpper.rotation.y = Math.sin(t * 0.9) * 0.7;
      armFore.rotation.z = -0.35 + Math.sin(t * 1.4) * 0.25;

      // Cultural Dancers & Group Photo Flash on Day 5
      performers.forEach((pf, idx) => {
        posePerson(pf, { walk: t * 4 + idx, gesture: 0.9, yaw: Math.sin(t + idx) * 0.5 });
      });
      photoFlash.intensity = state.flashIntensity * 28;

      syncCrew(t);

      camera.position.set(state.camX, state.camY, state.camZ);
      camera.lookAt(state.lookX, state.lookY, state.lookZ);
    }
  };
}
