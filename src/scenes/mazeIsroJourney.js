import * as THREE from "three";
import gsap from "gsap";

function mat(options) {
  return new THREE.MeshStandardMaterial(options);
}

function makeCanvas(width, height, drawFn) {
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

function makeHighwayTexture() {
  const tex = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#101726";
    ctx.fillRect(0, 0, w, h);

    // Subtle asphalt speckle
    for (let i = 0; i < 2200; i++) {
      const shade = 20 + ((i * 37) % 24);
      ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 16})`;
      ctx.fillRect((i * 73) % w, (i * 139) % h, 2, 2);
    }

    // Outer white edge stripes
    ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
    ctx.fillRect(0, 18, w, 10);
    ctx.fillRect(0, h - 28, w, 10);

    // Dashed amber-white highway lane divider
    ctx.fillStyle = "#fde047";
    ctx.fillRect(36, h / 2 - 7, 175, 14);
    ctx.fillRect(292, h / 2 - 7, 175, 14);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(16, 1);
  return tex;
}

function makeIsroSignTexture() {
  return makeCanvas(1024, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#08142c");
    grad.addColorStop(1, "#0f2347");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Tricolour subtle architectural accent lines (top saffron, bottom green)
    ctx.fillStyle = "#ff9933";
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 12, w, 5);
    ctx.fillStyle = "#138808";
    ctx.fillRect(0, h - 14, w, 14);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 22, w - 20, h - 42);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 40px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText("ISRO – INDIAN SPACE RESEARCH ORGANISATION", w / 2, 84);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "600 22px 'JetBrains Mono', monospace";
    ctx.fillText("SPACE & ROBOTICS LEARNING CAMPUS · PLANNED EDUCATIONAL VISIT", w / 2, 138);
  });
}

function makeBusDestinationTexture() {
  return makeCanvas(512, 96, (ctx, w, h) => {
    ctx.fillStyle = "#040814";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#00f0ff";
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 24px 'JetBrains Mono', monospace";
    ctx.fillText("VISHAWAYANTAR - IRC COACH", w / 2, 32);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 26px 'Space Grotesk', sans-serif";
    ctx.fillText("DESTINATION: ISRO CENTRE", w / 2, 66);
  });
}

function makeIndianFlagTexture() {
  return makeCanvas(360, 240, (ctx, w, h) => {
    const bandH = h / 3;
    ctx.fillStyle = "#FF9933";
    ctx.fillRect(0, 0, w, bandH);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, bandH, w, bandH);
    ctx.fillStyle = "#138808";
    ctx.fillRect(0, bandH * 2, w, bandH);

    // Ashoka Chakra (24-spoke Navy wheel)
    const cx = w / 2;
    const cy = h / 2;
    const r = bandH * 0.4;
    ctx.strokeStyle = "#000080";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
    }
  });
}

function makeSolarTexture() {
  return makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#0c2461";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#60a5fa";
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  });
}

function makeReceptionSignTexture() {
  return makeCanvas(512, 96, (ctx, w, h) => {
    ctx.fillStyle = "#0b1936";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 28px 'Space Grotesk', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("VISITOR & SPACE DISCOVERY PAVILION", w / 2, h / 2);
  });
}

/**
 * Creates a proportioned, articulated 3D student character capable of
 * walking, climbing bus stairs, sitting inside clear bus windows, waving, and looking up.
 */
function createStudentCharacter(jacketColor, backpackColor, hairColor = 0x1e293b) {
  const root = new THREE.Group();
  const hipRoot = new THREE.Group();
  hipRoot.position.y = 0.56;
  root.add(hipRoot);

  const pantMat = mat({ color: 0x1e293b, roughness: 0.72 });
  const shoeMat = mat({ color: 0xf8fafc, roughness: 0.45 });
  const skinMat = mat({ color: 0xe6b48c, roughness: 0.52 });
  const jacketMat = mat({ color: jacketColor, roughness: 0.45, metalness: 0.08 });
  const packMat = mat({ color: backpackColor, roughness: 0.55 });

  function makeLeg(xOff) {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.48, 0.12), pantMat);
    legMesh.position.y = -0.24;
    legMesh.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.18), shoeMat);
    shoe.position.set(0, -0.5, 0.03);
    shoe.castShadow = true;
    legPivot.add(legMesh, shoe);
    hipRoot.add(legPivot);
    return legPivot;
  }

  const leftLeg = makeLeg(-0.085);
  const rightLeg = makeLeg(0.085);

  const upperBody = new THREE.Group();
  hipRoot.add(upperBody);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.19), jacketMat);
  torso.position.y = 0.22;
  torso.castShadow = true;
  upperBody.add(torso);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.11), packMat);
  backpack.position.set(0, 0.22, -0.14);
  backpack.castShadow = true;
  upperBody.add(backpack);

  function makeArm(xOff) {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 0.39, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.3, 0.095), jacketMat);
    sleeve.position.y = -0.15;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), skinMat);
    hand.position.y = -0.32;
    armPivot.add(sleeve, hand);
    upperBody.add(armPivot);
    return armPivot;
  }

  const leftArm = makeArm(-0.215);
  const rightArm = makeArm(0.215);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.46, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10), skinMat);
  neck.position.y = 0.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), skinMat);
  head.position.y = 0.14;
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    mat({ color: hairColor, roughness: 0.68 })
  );
  hair.position.set(0, 0.155, -0.01);
  headPivot.add(neck, head, hair);
  upperBody.add(headPivot);

  return {
    group: root,
    hipRoot,
    upperBody,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    headPivot,
    backpack
  };
}

function poseStudent(st, { sit = 0, walkPhase = 0, wave = 0, lookUp = 0, yaw = 0 }) {
  st.group.rotation.y = yaw;
  const walkAmt = Math.max(0, 1 - sit);

  // Legs: blend between walking stride and 90-deg seated pose
  const stride = Math.sin(walkPhase) * 0.58 * walkAmt;
  st.leftLeg.rotation.x = stride + sit * (-Math.PI / 2 + 0.08);
  st.rightLeg.rotation.x = -stride + sit * (-Math.PI / 2 + 0.08);

  // When seated, hip height lowers gently onto seat cushion; when walking, subtle bounce
  st.hipRoot.position.y = (0.56 + Math.abs(Math.sin(walkPhase)) * 0.03 * walkAmt) * (1 - sit) + 0.24 * sit;
  st.backpack.visible = sit < 0.7;

  // Arms swing naturally when walking, wave/point when seated or excited
  const armSwing = Math.sin(walkPhase) * 0.5 * walkAmt;
  st.leftArm.rotation.x = -armSwing - sit * 0.55;
  st.leftArm.rotation.z = 0.08;

  if (wave > 0.05) {
    st.rightArm.rotation.x = -0.35;
    st.rightArm.rotation.z = -(0.55 + Math.sin(wave * 7) * 0.25);
  } else {
    st.rightArm.rotation.x = armSwing - sit * 0.55;
    st.rightArm.rotation.z = -0.08;
  }

  st.headPivot.rotation.x = -lookUp * 0.42;
  st.headPivot.rotation.y = sit * Math.sin(wave * 1.4) * 0.28;
}

/**
 * Detailed Coach Bus with sculpted nose, side pillars, transparent clear glass windows,
 * warm interior cabin lighting, passenger seats, bi-fold door, headlights, indicators & brake lights.
 */
function buildDetailedCoachBus() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const goldCoat = mat({ color: 0xf59e0b, metalness: 0.32, roughness: 0.28 });
  const navyTrim = mat({ color: 0x0b1f3d, metalness: 0.58, roughness: 0.3 });
  const darkMetal = mat({ color: 0x090f1d, metalness: 0.72, roughness: 0.42 });
  const roofWhite = mat({ color: 0xe2e8f0, metalness: 0.22, roughness: 0.35 });
  const seatMat = mat({ color: 0x1d4ed8, roughness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xa5f3fc,
    transparent: true,
    opacity: 0.22,
    roughness: 0.08,
    metalness: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // Chassis base floor
  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 2.02), darkMetal);
  floorDeck.position.set(0, 0.46, 0);
  floorDeck.castShadow = true;
  floorDeck.receiveShadow = true;
  bodyGroup.add(floorDeck);

  // Sculpted lower coach sides & skirts
  const lowerLeft = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.72, 0.1), goldCoat);
  lowerLeft.position.set(-0.02, 0.88, -0.96);
  lowerLeft.castShadow = true;
  bodyGroup.add(lowerLeft);

  // Right side lower skirt split so front passenger door cutout stays cleanly open!
  const lowerRightRear = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.72, 0.1), goldCoat);
  lowerRightRear.position.set(-0.62, 0.88, 0.96);
  lowerRightRear.castShadow = true;
  bodyGroup.add(lowerRightRear);

  const rightFrontPillarLower = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.1), goldCoat);
  rightFrontPillarLower.position.set(2.52, 0.88, 0.96);
  bodyGroup.add(rightFrontPillarLower);

  // Navy lower rocker molding + glowing cyan IRC competition pinstripe
  const skirtLeft = new THREE.Mesh(new THREE.BoxGeometry(5.58, 0.24, 0.06), navyTrim);
  skirtLeft.position.set(0, 0.56, -1.01);
  bodyGroup.add(skirtLeft);

  const stripeLeft = new THREE.Mesh(
    new THREE.BoxGeometry(5.56, 0.06, 0.05),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
  );
  stripeLeft.position.set(0, 1.18, -1.0);
  bodyGroup.add(stripeLeft);

  const stripeRight = new THREE.Mesh(
    new THREE.BoxGeometry(4.25, 0.06, 0.05),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
  );
  stripeRight.position.set(-0.62, 1.18, 1.0);
  bodyGroup.add(stripeRight);

  // Rear bulkhead + Front chamfered nose & engine cowl
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.84, 2.02), goldCoat);
  rearWall.position.set(-2.72, 1.44, 0);
  rearWall.castShadow = true;
  bodyGroup.add(rearWall);

  const frontCowl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, 1.98), goldCoat);
  frontCowl.position.set(2.74, 0.88, 0);
  frontCowl.castShadow = true;
  bodyGroup.add(frontCowl);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 2.06), navyTrim);
  frontBumper.position.set(2.88, 0.54, 0);
  bodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 2.06), navyTrim);
  rearBumper.position.set(-2.82, 0.54, 0);
  bodyGroup.add(rearBumper);

  // Roof deck + curved white sun-roof + twin AC pods + LED destination header
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.56, 0.22, 2.04), roofWhite);
  roof.position.set(0, 2.34, 0);
  roof.castShadow = true;
  bodyGroup.add(roof);

  [-0.9, 1.0].forEach((px) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 1.2), navyTrim);
    pod.position.set(px, 2.5, 0);
    bodyGroup.add(pod);
  });

  const ledSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.26),
    new THREE.MeshBasicMaterial({ map: makeBusDestinationTexture() })
  );
  ledSign.rotation.y = Math.PI / 2;
  ledSign.position.set(2.79, 2.32, 0);
  bodyGroup.add(ledSign);

  // Slim window pillars (leaving large panoramic glass openings so seated students are clearly visible!)
  [-2.62, -1.3, 0.0, 1.25, 2.66].forEach((px) => {
    const pLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.04, 0.09), navyTrim);
    pLeft.position.set(px, 1.74, -0.96);
    bodyGroup.add(pLeft);

    if (px < 1.3 || px > 2.4) {
      const pRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.04, 0.09), navyTrim);
      pRight.position.set(px, 1.74, 0.96);
      bodyGroup.add(pRight);
    }
  });

  // Crystal-clear transparent windows (side left, side right behind door, front windshield)
  const glassLeft = new THREE.Mesh(new THREE.PlaneGeometry(5.15, 0.96), glassMat);
  glassLeft.position.set(0.02, 1.74, -0.96);
  bodyGroup.add(glassLeft);

  const glassRight = new THREE.Mesh(new THREE.PlaneGeometry(3.88, 0.96), glassMat);
  glassRight.position.set(-0.68, 1.74, 0.96);
  bodyGroup.add(glassRight);

  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.94), glassMat);
  windshield.rotation.y = Math.PI / 2;
  windshield.position.set(2.72, 1.72, 0);
  bodyGroup.add(windshield);

  // Interior Cabin Details: Warm overhead light + driver + 4 passenger window seats
  const cabinLight = new THREE.PointLight(0xfff1d6, 5.2, 6.2);
  cabinLight.position.set(0.2, 2.1, 0);
  bodyGroup.add(cabinLight);

  // Interior seats (2 right window seats + 2 left window seats clearly positioned behind panes)
  const seatConfigs = [
    { x: 0.65, z: 0.56 },
    { x: -0.65, z: 0.56 },
    { x: 0.65, z: -0.56 },
    { x: -0.65, z: -0.56 }
  ];
  seatConfigs.forEach(({ x, z }) => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.46), seatMat);
    cushion.position.set(x, 0.72, z);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.44), seatMat);
    back.position.set(x - 0.18, 1.0, z);
    bodyGroup.add(cushion, back);
  });

  // Driver seat + steering wheel + driver silhouette
  const driver = createStudentCharacter(0x1e3a8a, 0x0f172a, 0x0f172a);
  driver.group.position.set(2.05, 0.5, -0.48);
  poseStudent(driver, { sit: 1, yaw: Math.PI / 2 });
  bodyGroup.add(driver.group);

  // Articulated bi-fold passenger door (right side front bay: x = 1.48 .. 2.34, z = 0.96)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(1.48, 1.35, 0.96);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.66, 0.08), navyTrim);
  doorPanel.position.set(0.42, 0, 0);
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.88), glassMat);
  doorGlass.position.set(0.42, 0.34, 0.05);
  doorPivot.add(doorPanel, doorGlass);
  bodyGroup.add(doorPivot);

  // Headlights, Indicators & Brake Lights
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const headlightMeshes = [-0.66, 0.66].map((hz) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.24), headlightMat);
    hl.position.set(2.96, 0.82, hz);
    bodyGroup.add(hl);
    return hl;
  });

  const headBeam = new THREE.SpotLight(0xfef3c7, 0, 14, Math.PI / 5, 0.45, 1.4);
  headBeam.position.set(2.98, 0.9, 0);
  headBeam.target.position.set(10.5, 0.1, 0);
  bodyGroup.add(headBeam, headBeam.target);

  const indicatorMat = new THREE.MeshBasicMaterial({ color: 0x78350f });
  const indicators = [
    [2.95, 0.62, 0.82],
    [2.95, 0.62, -0.82],
    [-2.82, 0.72, 0.84],
    [-2.82, 0.72, -0.84]
  ].map(([ix, iy, iz]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.16), indicatorMat);
    m.position.set(ix, iy, iz);
    bodyGroup.add(m);
    return m;
  });

  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  [-0.68, 0.68].forEach((bz) => {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.26), brakeMat);
    br.position.set(-2.83, 0.92, bz);
    bodyGroup.add(br);
  });

  // 6 Spinning Wheels
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 24);
  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 14);
  const rimMat = mat({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 });
  [
    [1.82, 0.36, 0.94],
    [1.82, 0.36, -0.94],
    [-1.72, 0.36, 0.94],
    [-1.72, 0.36, -0.94]
  ].forEach(([wx, wy, wz]) => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, darkMetal);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    wg.add(tire, rim);
    wg.position.set(wx, wy, wz);
    root.add(wg);
    wheels.push(wg);
  });

  return {
    root,
    bodyGroup,
    doorPivot,
    headBeam,
    headlightMat,
    headlightMeshes,
    indicatorMat,
    indicators,
    brakeMat,
    wheels,
    seatConfigs
  };
}

function buildCampusEnvironment(world) {
  const campus = new THREE.Group();
  world.add(campus);

  // Paved granite campus arrival forecourt (x = 24 .. 46)
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.08, 22),
    mat({ color: 0x162238, roughness: 0.65, metalness: 0.15 })
  );
  plaza.position.set(35, 0.04, 0);
  plaza.receiveShadow = true;
  campus.add(plaza);

  // Landscaped campus lawns flanking the paved forecourt
  const lawnMat = mat({ color: 0x0b3b2e, roughness: 0.88 });
  [-8.2, 8.2].forEach((lz) => {
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(20, 0.11, 5.2), lawnMat);
    lawn.position.set(35, 0.055, lz);
    lawn.receiveShadow = true;
    campus.add(lawn);
  });

  // Prominent Entrance Gate Arch spanning the arrival portal (x = 25.8) right ahead of bus drop-off bay
  const gateGroup = new THREE.Group();
  gateGroup.position.set(25.8, 0, 0);
  campus.add(gateGroup);

  const pillarMat = mat({ color: 0xe2e8f0, metalness: 0.3, roughness: 0.32 });
  const accentMat = mat({ color: 0xf97316, emissive: 0x9a3412, emissiveIntensity: 0.25 });
  [-3.8, 3.8].forEach((pz) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.4, 0.95), pillarMat);
    pillar.position.set(0, 2.7, pz);
    pillar.castShadow = true;
    gateGroup.add(pillar);

    const band = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.42, 1.02), accentMat);
    band.position.set(0, 3.8, pz);
    gateGroup.add(band);
  });

  // Overhead Gate Fascia Beam carrying the crystal-clear ISRO Sign on both sides
  const gateBeam = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.45, 9.2),
    mat({ color: 0x0b1936, metalness: 0.55, roughness: 0.28 })
  );
  gateBeam.position.set(0, 5.15, 0);
  gateBeam.castShadow = true;
  gateGroup.add(gateBeam);

  const signTex = makeIsroSignTexture();
  [-0.58, 0.58].forEach((sx) => {
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 1.3),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signBoard.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
    signBoard.position.set(sx, 5.15, 0);
    gateGroup.add(signBoard);
  });

  // Security Gatehouse
  const booth = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 2.3, 1.5),
    mat({ color: 0xcbd5e1, roughness: 0.35 })
  );
  booth.position.set(26.0, 1.15, 5.2);
  booth.castShadow = true;
  campus.add(booth);

  // Visitor & Reception Pavilion (x = 36.5, z = -6.8)
  const reception = new THREE.Group();
  reception.position.set(36.5, 0, -6.8);
  campus.add(reception);

  const recBody = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 3.6, 4.4),
    mat({ color: 0xe2e8f0, metalness: 0.22, roughness: 0.3 })
  );
  recBody.position.y = 1.8;
  recBody.castShadow = true;
  recBody.receiveShadow = true;
  reception.add(recBody);

  const curtainGlass = new THREE.Mesh(
    new THREE.BoxGeometry(7.8, 2.2, 0.14),
    mat({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.45, metalness: 0.8, roughness: 0.15 })
  );
  curtainGlass.position.set(0, 1.65, 2.22);
  reception.add(curtainGlass);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(6.0, 0.25, 2.2),
    mat({ color: 0x0f254a, metalness: 0.6, roughness: 0.25 })
  );
  canopy.position.set(0, 3.1, 2.8);
  reception.add(canopy);

  const recSign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 0.72),
    new THREE.MeshBasicMaterial({ map: makeReceptionSignTexture() })
  );
  recSign.position.set(0, 3.45, 2.25);
  reception.add(recSign);

  // Prominent Indian Tricolour Flag on Tall Brushed Pole (x = 29.6, z = -3.4)
  const flagGroup = new THREE.Group();
  flagGroup.position.set(29.6, 0, -3.4);
  campus.add(flagGroup);

  const polePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 0.35, 16), pillarMat);
  polePedestal.position.y = 0.175;
  const flagpole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 6.2, 12),
    mat({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.18 })
  );
  flagpole.position.y = 3.2;
  flagGroup.add(polePedestal, flagpole);

  const flagGeo = new THREE.PlaneGeometry(2.4, 1.55, 20, 8);
  const flagBaseX = new Float32Array(flagGeo.attributes.position.array.length);
  flagBaseX.set(flagGeo.attributes.position.array);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({
      map: makeIndianFlagTexture(),
      side: THREE.DoubleSide,
      roughness: 0.62,
      emissive: 0x222222,
      emissiveIntensity: 0.35
    })
  );
  flagMesh.position.set(1.22, 5.42, 0);
  flagMesh.castShadow = true;
  flagGroup.add(flagMesh);

  // Towering Multi-Stage Rocket Monument + Strap-on Boosters + Launch Tower (x = 36.6, z = 2.0)
  const rocketMonument = new THREE.Group();
  rocketMonument.position.set(36.6, 0, 2.0);
  campus.add(rocketMonument);

  const padBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 3.0, 0.55, 24),
    mat({ color: 0x1e293b, roughness: 0.55 })
  );
  padBase.position.y = 0.275;
  padBase.receiveShadow = true;
  rocketMonument.add(padBase);

  const padRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.75, 0.05, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
  );
  padRing.rotation.x = Math.PI / 2;
  padRing.position.y = 0.56;
  rocketMonument.add(padRing);

  const coreStage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.48, 6.2, 20),
    mat({ color: 0xf8fafc, metalness: 0.35, roughness: 0.24 })
  );
  coreStage.position.y = 3.65;
  coreStage.castShadow = true;
  rocketMonument.add(coreStage);

  const orangeBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 0.72, 20),
    mat({ color: 0xf97316, emissive: 0x9a3412, emissiveIntensity: 0.3 })
  );
  orangeBand.position.y = 4.55;
  rocketMonument.add(orangeBand);

  const navyBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.48, 20),
    mat({ color: 0x0f172a })
  );
  navyBand.position.y = 2.4;
  rocketMonument.add(navyBand);

  const fairing = new THREE.Mesh(
    new THREE.ConeGeometry(0.43, 1.55, 20),
    mat({ color: 0xf8fafc, metalness: 0.35, roughness: 0.2 })
  );
  fairing.position.y = 7.52;
  fairing.castShadow = true;
  rocketMonument.add(fairing);

  // Two Flanking Strap-on Boosters
  [-0.72, 0.72].forEach((bz) => {
    const booster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 3.2, 16),
      mat({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.28 })
    );
    booster.position.set(0, 2.2, bz);
    booster.castShadow = true;
    const bCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.55, 16),
      mat({ color: 0xf97316 })
    );
    bCone.position.set(0, 4.08, bz);
    rocketMonument.add(booster, bCone);
  });

  // Red-white structural umbilical tower behind rocket
  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 6.8, 0.85),
    mat({ color: 0xef4444, wireframe: true })
  );
  tower.position.set(1.25, 3.85, -0.35);
  rocketMonument.add(tower);

  const rocketSpotlight = new THREE.PointLight(0xbae6fd, 18, 15);
  rocketSpotlight.position.set(32.5, 6.5, 4.5);
  campus.add(rocketSpotlight);

  // Satellite Display Exhibit (x = 32.0, z = 4.6)
  const satExhibit = new THREE.Group();
  satExhibit.position.set(32.0, 0, 4.6);
  campus.add(satExhibit);

  const satPlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.6, 0.38, 16),
    mat({ color: 0x16284c, metalness: 0.6, roughness: 0.3 })
  );
  satPlinth.position.y = 0.19;
  satExhibit.add(satPlinth);

  const satCraft = new THREE.Group();
  satCraft.position.y = 1.65;
  satCraft.rotation.z = 0.18;
  satExhibit.add(satCraft);

  const satGoldBus = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.75, 0.75),
    mat({ color: 0xfbbf24, metalness: 0.86, roughness: 0.22 })
  );
  satGoldBus.castShadow = true;
  satCraft.add(satGoldBus);

  const satDish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.08, 0.22, 16, 1, true),
    mat({ color: 0xf8fafc, side: THREE.DoubleSide, metalness: 0.5 })
  );
  satDish.position.set(0, 0.48, 0.18);
  satDish.rotation.x = Math.PI / 5;
  satCraft.add(satDish);

  const solarMat = mat({ map: makeSolarTexture(), metalness: 0.45, roughness: 0.25, side: THREE.DoubleSide });
  [-1.25, 1.25].forEach((sz) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 1.55), solarMat);
    wing.position.set(0, 0, sz);
    wing.rotation.y = Math.PI / 12;
    satCraft.add(wing);
  });

  // Robotics Demonstration Zone + Guide Figure (x = 31.2, z = -0.8)
  const demoZone = new THREE.Group();
  demoZone.position.set(31.2, 0, -0.8);
  campus.add(demoZone);

  const demoMatMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.08, 1.8),
    mat({ color: 0x0a1c3b, metalness: 0.55, roughness: 0.35 })
  );
  demoMatMesh.position.y = 0.08;
  demoZone.add(demoMatMesh);

  const demoBorder = new THREE.Mesh(
    new THREE.RingGeometry(1.0, 1.08, 32),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide })
  );
  demoBorder.rotation.x = -Math.PI / 2;
  demoBorder.position.y = 0.13;
  demoZone.add(demoBorder);

  const demoRover = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.22, 0.62),
    mat({ color: 0x00f0ff, emissive: 0x0284c7, emissiveIntensity: 0.55, metalness: 0.72 })
  );
  demoRover.position.set(0, 0.24, 0);
  demoZone.add(demoRover);

  const guide = createStudentCharacter(0xf8fafc, 0x0284c7, 0x334155);
  guide.group.scale.setScalar(1.12);
  guide.group.position.set(-1.35, 0.08, 0.45);
  poseStudent(guide, { sit: 0, wave: 0.6, yaw: Math.PI / 2 });
  demoZone.add(guide.group);

  // Landscaped Campus Trees
  const trunkMat = mat({ color: 0x451a03, roughness: 0.85 });
  const leafMat = mat({ color: 0x15803d, roughness: 0.78 });
  [
    [25.5, -7.2],
    [29.5, -8.0],
    [39.8, -7.2],
    [25.5, 7.6],
    [32.5, 8.2],
    [39.5, 7.8]
  ].forEach(([tx, tz]) => {
    const tr = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.4, 8), trunkMat);
    trunk.position.y = 0.7;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.3, 9), leafMat);
    crown.position.y = 2.3;
    crown.castShadow = true;
    tr.add(trunk, crown);
    tr.position.set(tx, 0, tz);
    campus.add(tr);
  });

  return {
    flagGeo,
    flagBaseX,
    satCraft,
    demoRover,
    guide
  };
}

/**
 * Full 5-Scene Maze Solver ISRO Educational Trip Builder
 */
export function buildMazeIsroJourney(onChapter, onBenefitStep) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040b1e);
  scene.fog = new THREE.FogExp2(0x050e24, 0.017);

  const camera = new THREE.PerspectiveCamera(48, 16 / 10, 0.1, 140);

  // Cinematic sky-gradient ambient + directional sun casting real shadows
  scene.add(new THREE.HemisphereLight(0x9bdcff, 0x0a1428, 1.35));
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
  sunLight.position.set(14, 24, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1536, 1536);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 90;
  sunLight.shadow.camera.left = -38;
  sunLight.shadow.camera.right = 38;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -24;
  scene.add(sunLight);

  const world = new THREE.Group();
  scene.add(world);

  // Subtle atmospheric dust particles
  const pCount = 220;
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = -36 + ((i * 19.3) % 86);
    pPos[i * 3 + 1] = 0.8 + ((i * 3.7) % 10);
    pPos[i * 3 + 2] = -12 + ((i * 7.1) % 24);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  world.add(
    new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.09, transparent: true, opacity: 0.5 })
    )
  );

  // Continuous terrain base
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(110, 54),
    mat({ color: 0x071124, roughness: 0.92, metalness: 0.08 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(8, 0, 0);
  ground.receiveShadow = true;
  world.add(ground);

  // Multi-lane textured asphalt highway from Boarding Curb (-36) to Campus Bay (+28)
  const highway = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 6.2),
    mat({ map: makeHighwayTexture(), roughness: 0.82, metalness: 0.12 })
  );
  highway.rotation.x = -Math.PI / 2;
  highway.position.set(-4, 0.02, 0);
  highway.receiveShadow = true;
  world.add(highway);

  // Boarding shelter platform at start (-28)
  const busStopPlatform = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 0.16, 2.6),
    mat({ color: 0x1e293b, roughness: 0.65 })
  );
  busStopPlatform.position.set(-28.2, 0.08, 3.6);
  busStopPlatform.receiveShadow = true;
  world.add(busStopPlatform);

  // Highway streetlights, trees & city/tech skyline blocks along route (-24 to +18)
  const lampPoleMat = mat({ color: 0x334155, metalness: 0.75 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const roadTreeMat = mat({ color: 0x0f5132, roughness: 0.8 });
  const roadTrunkMat = mat({ color: 0x451a03, roughness: 0.85 });
  const buildingMat = mat({ color: 0x0e1d3b, metalness: 0.5, roughness: 0.4 });

  for (let hx = -24; hx <= 18; hx += 6) {
    // Streetlamp pairs
    [-3.45, 3.45].forEach((lz) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 8), lampPoleMat);
      pole.position.set(hx, 1.8, lz);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, lz < 0 ? 0.8 : -0.8), lampGlowMat);
      arm.position.set(hx, 3.55, lz < 0 ? lz + 0.35 : lz - 0.35);
      world.add(pole, arm);
    });

    // Roadside trees + stylized horizon tech buildings
    const tree = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.2, 7), roadTrunkMat);
    tr.position.y = 0.6;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.2, 8), roadTreeMat);
    crown.position.y = 2.0;
    crown.castShadow = true;
    tree.add(tr, crown);
    tree.position.set(hx + 2.2, 0, -5.8);
    world.add(tree);

    if (hx % 12 === 0) {
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 4.5 + ((Math.abs(hx) * 3) % 4), 3.4),
        buildingMat
      );
      bldg.position.set(hx, bldg.geometry.parameters.height / 2, -11.5);
      world.add(bldg);
    }
  }

  // Detailed Bus & ISRO Campus
  const bus = buildDetailedCoachBus();
  bus.root.position.set(-28, 0, 0.45);
  world.add(bus.root);

  const campus = buildCampusEnvironment(world);

  // 4 Articulated Students
  const students = [
    { mesh: createStudentCharacter(0x00f0ff, 0x0369a1, 0x0f172a), stopOff: [-26.2, 3.2], tourPos: [33.4, 1.8, 1.47] },
    { mesh: createStudentCharacter(0xf59e0b, 0x1e293b, 0x451a03), stopOff: [-27.4, 3.5], tourPos: [33.6, 3.2, 1.98] },
    { mesh: createStudentCharacter(0x38bdf8, 0x0f172a, 0x1e293b), stopOff: [-28.6, 3.4], tourPos: [29.9, 4.4, 1.46] },
    { mesh: createStudentCharacter(0xa855f7, 0x1e1b4b, 0x0f172a), stopOff: [-29.8, 3.6], tourPos: [30.2, 1.0, 2.73] }
  ];
  students.forEach((s) => world.add(s.mesh.group));

  // Scrubbable state controlled cleanly by GSAP Timeline
  const state = {
    busX: -28,
    prevBusX: -28,
    doorOpen: 1,
    headlights: 0.15,
    indicators: 1,
    braking: 0,
    boardProg: 0, // 0..4
    exitProg: 0, // 0..4
    tourMove: 0, // 0..1
    camX: -23.5,
    camY: 2.35,
    camZ: 7.4,
    lookX: -27.2,
    lookY: 1.25,
    lookZ: 1.2
  };

  let wheelRotation = 0;

  const tl = gsap.timeline({ paused: true, repeat: -1 });

  // SCENE 1 (0 -> 6.4s): Students Boarding + Door Closing + Lights On ("Our Educational Journey Begins")
  tl.addLabel("scene-0", 0)
    .call(() => {
      onChapter?.(0);
      onBenefitStep?.(-1);
    }, null, 0)
    .to(state, {
      boardProg: 4,
      camX: -24.8,
      camY: 2.15,
      camZ: 6.1,
      lookX: -27.5,
      lookY: 1.35,
      lookZ: 0.85,
      duration: 4.5,
      ease: "power1.inOut"
    })
    .to(
      state,
      {
        doorOpen: 0,
        headlights: 1,
        indicators: 1,
        camX: -22.8,
        camY: 2.45,
        camZ: 5.4,
        lookX: -27.4,
        lookY: 1.4,
        lookZ: 0.45,
        duration: 1.7,
        ease: "power2.inOut"
      },
      4.5
    );

  // SCENE 2 (6.4 -> 14.4s): Multi-Angle Cinematic Highway Trip ("Destination: ISRO Centre")
  tl.addLabel("scene-1", 6.4)
    .call(() => {
      onChapter?.(1);
      onBenefitStep?.(-1);
    }, null, 6.4)
    .to(
      state,
      {
        busX: -12,
        indicators: 0,
        camX: -7.5,
        camY: 2.25,
        camZ: 5.4,
        lookX: -12,
        lookY: 1.45,
        lookZ: 0.45,
        duration: 2.8,
        ease: "power1.in"
      },
      6.4
    )
    // Side window pan proving students are visibly inside the moving coach
    .to(
      state,
      {
        busX: 2.5,
        camX: 2.6,
        camY: 1.82,
        camZ: 4.15,
        lookX: 2.5,
        lookY: 1.55,
        lookZ: 0.25,
        duration: 2.6,
        ease: "none"
      },
      9.2
    )
    // Dramatic forward crane perspective looking ahead down highway toward ISRO campus
    .to(
      state,
      {
        busX: 14.5,
        camX: 9.2,
        camY: 4.2,
        camZ: 6.8,
        lookX: 22.0,
        lookY: 2.8,
        lookZ: 0.2,
        duration: 2.6,
        ease: "power1.out"
      },
      11.8
    );

  // SCENE 3 (14.4 -> 18.8s): Recognizable ISRO Centre Approach & Architectural Reveal
  tl.addLabel("scene-2", 14.4)
    .call(() => {
      onChapter?.(2);
      onBenefitStep?.(-1);
    }, null, 14.4)
    .to(
      state,
      {
        busX: 16.5,
        indicators: 1,
        camX: 14.2,
        camY: 4.3,
        camZ: 10.6,
        lookX: 29.0,
        lookY: 3.4,
        lookZ: 0.2,
        duration: 4.4,
        ease: "sine.inOut"
      },
      14.4
    );

  // SCENE 4 (18.8 -> 24.2s): Brake Lights, Stop Right in Front of ISRO Gate, Door Opens, Students Alight, Pan to Sign & Rocket
  tl.addLabel("scene-3", 18.8)
    .call(() => {
      onChapter?.(3);
      onBenefitStep?.(-1);
    }, null, 18.8)
    .to(
      state,
      {
        busX: 20.6,
        braking: 1,
        camX: 16.2,
        camY: 2.35,
        camZ: 6.4,
        lookX: 23.6,
        lookY: 1.9,
        lookZ: 0.4,
        duration: 1.9,
        ease: "power3.out"
      },
      18.8
    )
    .to(
      state,
      {
        braking: 0.2,
        doorOpen: 1,
        exitProg: 4,
        camX: 25.4,
        camY: 2.35,
        camZ: 7.4,
        lookX: 22.8,
        lookY: 1.45,
        lookZ: 1.8,
        duration: 2.2,
        ease: "power1.out"
      },
      20.7
    )
    // Sweeping camera pan from stopped bus -> ISRO Sign, Tricolour Flag & Rocket Monument
    .to(
      state,
      {
        camX: 18.2,
        camY: 3.9,
        camZ: 10.8,
        lookX: 30.8,
        lookY: 3.6,
        lookZ: 0.6,
        duration: 1.3,
        ease: "sine.inOut"
      },
      22.9
    );

  // SCENE 5 (24.2 -> 30.5s): Students Exploring Rocket, Satellite & Robotics Display + One-by-One Benefits
  tl.addLabel("scene-4", 24.2)
    .call(() => {
      onChapter?.(4);
      onBenefitStep?.(0);
    }, null, 24.2)
    .to(
      state,
      {
        tourMove: 1,
        doorOpen: 0,
        indicators: 0,
        camX: 24.8,
        camY: 4.5,
        camZ: 10.2,
        lookX: 33.0,
        lookY: 2.1,
        lookZ: 1.4,
        duration: 3.0,
        ease: "power2.inOut"
      },
      24.2
    )
    .call(() => onBenefitStep?.(1), null, 25.6)
    .call(() => onBenefitStep?.(2), null, 27.0)
    .call(() => onBenefitStep?.(3), null, 28.4)
    .to(
      state,
      {
        camX: 23.0,
        camY: 5.9,
        camZ: 12.8,
        lookX: 32.8,
        lookY: 2.6,
        lookZ: 0.4,
        duration: 3.4,
        ease: "sine.inOut"
      },
      27.2
    );

  function syncStudents(t) {
    const doorX = state.busX + 1.92;
    const doorZ = 1.38;

    students.forEach((s, idx) => {
      const seat = bus.seatConfigs[idx];
      const seatWorldX = state.busX + seat.x;
      const seatWorldY = 0.54 + bus.bodyGroup.position.y;
      const seatWorldZ = seat.z;

      const b = Math.min(1, Math.max(0, state.boardProg - idx));
      const ex = Math.min(1, Math.max(0, state.exitProg - idx));
      const tr = Math.min(1, Math.max(0, state.tourMove));

      if (ex > 0.001) {
        // Scene 4 & 5: Stepping down & exploring campus stations
        const arriveStandX = state.busX + 2.4 + idx * 0.72;
        const arriveStandZ = 2.65 + (idx % 2) * 0.55;

        if (tr > 0.01) {
          // Scene 5 Tour positions facing Rocket / Satellite / Robotics Demo
          const px = THREE.MathUtils.lerp(arriveStandX, s.tourPos[0], tr);
          const pz = THREE.MathUtils.lerp(arriveStandZ, s.tourPos[1], tr);
          const walking = tr < 0.96;
          s.mesh.group.position.set(px, 0.06, pz);
          poseStudent(s.mesh, {
            sit: 0,
            walkPhase: walking ? t * 8 + idx : 0,
            lookUp: tr > 0.85 ? 0.85 : 0.25,
            wave: tr > 0.92 && idx % 2 === 0 ? t * 0.8 + idx : 0,
            yaw: s.tourPos[2]
          });
        } else {
          // Exits seat -> door steps -> campus arrival sidewalk
          const u1 = Math.min(1, ex * 2);
          const u2 = Math.max(0, (ex - 0.5) * 2);
          const px = u2 > 0 ? THREE.MathUtils.lerp(doorX, arriveStandX, u2) : THREE.MathUtils.lerp(seatWorldX, doorX, u1);
          const py = u2 > 0 ? THREE.MathUtils.lerp(0.32, 0.06, u2) : THREE.MathUtils.lerp(seatWorldY, 0.32, u1);
          const pz = u2 > 0 ? THREE.MathUtils.lerp(doorZ, arriveStandZ, u2) : THREE.MathUtils.lerp(seatWorldZ, doorZ, u1);
          s.mesh.group.position.set(px, py, pz);
          poseStudent(s.mesh, {
            sit: 1 - u1,
            walkPhase: t * 8 + idx,
            lookUp: u2 > 0.8 ? 0.9 : 0,
            yaw: u2 > 0.8 ? Math.PI / 3 : Math.PI / 2
          });
        }
      } else if (b < 0.99) {
        // Scene 1: Waiting -> walking up steps -> taking seat inside coach
        if (b < 0.02) {
          s.mesh.group.position.set(s.stopOff[0], 0.16, s.stopOff[1]);
          poseStudent(s.mesh, {
            sit: 0,
            wave: idx === 0 ? t * 0.6 : 0,
            yaw: Math.PI
          });
        } else if (b < 0.55) {
          const u = (b - 0.02) / 0.53;
          s.mesh.group.position.set(
            THREE.MathUtils.lerp(s.stopOff[0], doorX, u),
            THREE.MathUtils.lerp(0.16, 0.42, u),
            THREE.MathUtils.lerp(s.stopOff[1], doorZ, u)
          );
          poseStudent(s.mesh, {
            sit: 0,
            walkPhase: t * 8 + idx,
            yaw: Math.atan2(doorX - s.stopOff[0], doorZ - s.stopOff[1])
          });
        } else {
          const u = (b - 0.55) / 0.45;
          s.mesh.group.position.set(
            THREE.MathUtils.lerp(doorX, seatWorldX, u),
            THREE.MathUtils.lerp(0.42, seatWorldY, u),
            THREE.MathUtils.lerp(doorZ, seatWorldZ, u)
          );
          poseStudent(s.mesh, {
            sit: u,
            walkPhase: (1 - u) * (t * 8),
            yaw: Math.PI / 2
          });
        }
      } else {
        // Seated visibly inside moving bus window
        s.mesh.group.position.set(seatWorldX, seatWorldY, seatWorldZ);
        poseStudent(s.mesh, {
          sit: 1,
          wave: t * 0.45 + idx * 1.1,
          yaw: Math.PI / 2
        });
      }
    });
  }

  return {
    scene,
    camera,
    timeline: tl,
    update(t) {
      const dx = state.busX - state.prevBusX;
      state.prevBusX = state.busX;

      bus.root.position.x = state.busX;
      // Rotate wheels accurately with road travel distance
      wheelRotation -= dx / 0.36;
      bus.wheels.forEach((w) => {
        w.rotation.z = wheelRotation;
      });

      // Suspension road micro-bounce & subtle braking dive
      const movingFactor = Math.min(1, Math.abs(dx) * 8);
      bus.bodyGroup.position.y = Math.sin(t * 14) * 0.015 * movingFactor;
      bus.bodyGroup.rotation.z = -state.braking * 0.028 + Math.sin(t * 7) * 0.004 * movingFactor;

      // Door fold open/close
      bus.doorPivot.rotation.y = state.doorOpen * (Math.PI * 0.46);

      // Headlights, Brake Lights, Flashing Indicators
      bus.headBeam.intensity = state.headlights * 16;
      bus.headlightMat.color.setHex(state.headlights > 0.3 ? 0xfef9c3 : 0x475569);
      const blinkOn = state.indicators > 0.5 && Math.sin(t * 8) > 0;
      bus.indicatorMat.color.setHex(blinkOn ? 0xf59e0b : 0x451a03);
      bus.brakeMat.color.setHex(state.braking > 0.3 ? 0xef4444 : 0x7f1d1d);

      // Fluttering Indian Tricolour Flag vertex wave
      const fPos = campus.flagGeo.attributes.position.array;
      for (let i = 0; i < fPos.length; i += 3) {
        const localX = campus.flagBaseX[i] + 1.2; // 0 at pole .. 2.4 at free tip
        const waveAmp = (localX / 2.4) * 0.14;
        fPos[i + 2] = Math.sin(localX * 3.1 - t * 5.2) * waveAmp;
      }
      campus.flagGeo.attributes.position.needsUpdate = true;

      // Gentle Satellite rotation & Demo Rover motion
      campus.satCraft.rotation.y = t * 0.45;
      campus.demoRover.position.x = Math.sin(t * 1.4) * 0.58;
      campus.demoRover.position.z = Math.cos(t * 1.4) * 0.42;
      campus.demoRover.rotation.y = -t * 1.4;

      syncStudents(t);

      camera.position.set(state.camX, state.camY, state.camZ);
      camera.lookAt(state.lookX, state.lookY, state.lookZ);
    }
  };
}
