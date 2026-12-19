import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export const aircraftCatalog = {
  cessna152: {
    name: "Cessna 152",
    role: "Two-seat trainer",
    length: 7.34, wingspan: 10.16, height: 2.59, groundClearance: 0, cgHeight: 1.08,
    mass: 757, stallSpeed: 20, cruiseSpeed: 55, maxSpeed: 70,
    maxThrust: 2900, wingArea: 14.9, aspectRatio: 6.9, retractableGear: false,
    cl0: 0.36, clSlope: 4.65, clMax: 2.0, criticalAoA: 0.31, stallDropRate: 2.35,
    cd0: 0.034, pitchAcceleration: 0.78, rollAcceleration: 0.88, yawAcceleration: 0.17,
    maxSteeringAngle: 0.58, steeringAuthority: 0.22, noseWheelMaxAngle: 0.58,
    inertia: [5.1, 0.62, 4.1], propeller: true
  },
  cessna172: {
    name: "Cessna 172 Skyhawk",
    role: "Light trainer",
    length: 8.28, wingspan: 11.00, height: 2.72, groundClearance: 0, cgHeight: 1.12,
    mass: 1110, stallSpeed: 24, cruiseSpeed: 58, maxSpeed: 70,
    maxThrust: 2000, wingArea: 16.2, aspectRatio: 7.5, retractableGear: false,
    cl0: 0.42, clSlope: 4.7, clMax: 1.9, criticalAoA: 0.28,
    cd0: 0.032, pitchAcceleration: 0.72, rollAcceleration: 0.8, yawAcceleration: 0.16,
    inertia: [7.8, 0.76, 5.6], propeller: true
  },
  airbusA320: {
    name: "Airbus A320",
    role: "Twin-engine airliner",
    length: 37.57, wingspan: 35.80, height: 11.76, groundClearance: 0, cgHeight: 1.75,
    mass: 64500, stallSpeed: 63, cruiseSpeed: 225, maxSpeed: 250,
    maxThrust: 240000, wingArea: 122.6, aspectRatio: 9.4, retractableGear: true,
    cl0: 0.25, clSlope: 5.0, clMax: 2.0, criticalAoA: 0.22,
    cd0: 0.024, pitchAcceleration: 0.16, rollAcceleration: 0.12, yawAcceleration: 0.06,
    inertia: [17.25, 1.3, 18.9], propeller: false
  },
  boeing737: {
    name: "Boeing 737-800",
    role: "Twin-engine airliner",
    length: 39.47, wingspan: 35.79, height: 12.55, groundClearance: 0, cgHeight: 1.85,
    mass: 66000, stallSpeed: 64, cruiseSpeed: 225, maxSpeed: 250,
    maxThrust: 240000, wingArea: 124.6, aspectRatio: 9.4, retractableGear: true,
    cl0: 0.25, clSlope: 5.0, clMax: 2.0, criticalAoA: 0.22,
    cd0: 0.024, pitchAcceleration: 0.16, rollAcceleration: 0.12, yawAcceleration: 0.06,
    inertia: [17.8, 1.35, 19.5], propeller: false
  },
  a380: {
    name: "Airbus A380-800",
    role: "Four-engine superjumbo",
    length: 72.72, wingspan: 79.75, height: 24.09, groundClearance: 0, cgHeight: 10.8,
    mass: 575000, stallSpeed: 70, cruiseSpeed: 250, maxSpeed: 270,
    maxThrust: 1220000, wingArea: 845, aspectRatio: 7.53, retractableGear: true,
    cl0: 0.25, clSlope: 5.0, clMax: 1.9, criticalAoA: 0.22, stallDropRate: 2.8,
    cd0: 0.022, pitchAcceleration: 0.045, rollAcceleration: 0.035, yawAcceleration: 0.024,
    maxSteeringAngle: 0.45, steeringAuthority: 0.16, noseWheelMaxAngle: 0.22,
    inertia: [38.5, 7.0, 36.4], propeller: false
  },
};

const paintConfigs = {
  cessna172: { base: "#e8e9e4", stripe: "#287c9c", dark: "#25343d" },
  boeing737: { base: "#f3f3ee", stripe: "#173f70", dark: "#1e2830" },
  airbusA320: { base: "#f3f3ee", stripe: "#19527f", dark: "#1e2830" }
};

function material(color, roughness = 0.52, metalness = 0.12, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness, metalness, clearcoat: 0.28, clearcoatRoughness: 0.35, ...extra
  });
}

function addBox(parent, materialValue, width, height, depth, x, y, z, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), materialValue);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radiusTop, radiusBottom, length, radialSegments, materialValue, x, y, z, axis = "z") {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radialSegments), materialValue);
  mesh.position.set(x, y, z);
  if (axis === "z") mesh.rotation.x = Math.PI / 2;
  else if (axis === "x") mesh.rotation.z = Math.PI / 2;
  parent.add(mesh);
  return mesh;
}

function paintTexture(type, stripeColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const config = paintConfigs[type] || paintConfigs.boeing737;
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, "#c9ced0");
  gradient.addColorStop(0.28, config.base);
  gradient.addColorStop(0.7, "#dfe2df");
  gradient.addColorStop(1, "#8c999c");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 512);

  // A fine, subtle painted-metal grain, baked once into the map.
  let seed = type === "cessna172" ? 17 : type === "boeing737" ? 38 : 91;
  for (let i = 0; i < 26000; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const px = seed % 1024;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const py = seed % 512;
    ctx.fillStyle = (seed & 1) ? "#ffffff0b" : "#15202708";
    ctx.fillRect(px, py, 1, 1);
  }

  ctx.fillStyle = stripeColor;
  if (type === "cessna172") {
    ctx.fillRect(0, 345, 1024, 24);
    ctx.fillRect(0, 366, 1024, 7);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 340, 1024, 4);
  } else if (type === "boeing737") {
    ctx.fillRect(0, 356, 1024, 47);
    ctx.fillStyle = "#b4c2cf";
    ctx.fillRect(0, 349, 1024, 5);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 407, 1024, 5);
  } else {
    ctx.fillRect(0, 382, 1024, 44);
    ctx.fillStyle = "#aab7ad";
    ctx.fillRect(0, 377, 1024, 5);
  }

  // Recessed inspection-panel seams.
  ctx.strokeStyle = "#34434c35";
  ctx.lineWidth = 1.3;
  for (let x = 56; x < 1024; x += 82) {
    ctx.beginPath(); ctx.moveTo(x, 58); ctx.lineTo(x, 470); ctx.stroke();
  }
  for (let y = 82; y < 490; y += 74) {
    ctx.beginPath(); ctx.moveTo(18, y); ctx.lineTo(1006, y); ctx.stroke();
  }
  ctx.fillStyle = "#303b42";
  ctx.font = "bold 23px Arial";
  ctx.fillText(type === "boeing737" ? "SKYLINE AIR" : type === "f16" ? "FLIGHT TEST" : "SKYHAWK", 65, 296);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function makeFuselageGeometry(rings, segments = 28) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const zMin = rings[0][0];
  const zMax = rings[rings.length - 1][0];
  for (let r = 0; r < rings.length; r++) {
    const [z, rx, ry, cy = 0] = rings[r];
    for (let i = 0; i <= segments; i++) {
      const angle = i / segments * Math.PI * 2;
      positions.push(Math.cos(angle) * rx, cy + Math.sin(angle) * ry, z);
      uvs.push(i / segments, (z - zMin) / Math.max(0.001, zMax - zMin));
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < segments; i++) {
      const a = r * (segments + 1) + i;
      const b = a + 1;
      const c = b + segments + 1;
      const d = a + segments + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addPlanform(parent, points, thickness, y, materialValue) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelSegments: 2,
    steps: 1, bevelSize: 0.025, bevelThickness: 0.025, curveSegments: 2
  });
  geometry.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, materialValue);
  mesh.position.y = y + thickness / 2;
  parent.add(mesh);
  return mesh;
}

function addWheel(plane, x, y, z, radius, rubber, hub, gearParts) {
  const gear = new THREE.Group();
  gear.position.set(x, y, z);
  gear.userData.contactRadius = radius;
  plane.add(gear);

  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, Math.max(0.12, radius * 0.42), 18), rubber);
  tyre.rotation.z = Math.PI / 2;
  gear.add(tyre);

  const hubDisc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, Math.max(0.14, radius * 0.45), 14), hub);
  hubDisc.rotation.z = Math.PI / 2;
  gear.add(hubDisc);

  for (let i = 0; i < 8; i++) {
    const angle = i / 8 * Math.PI * 2;
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.035, 6, 5), rubber);
    bolt.position.set(0, Math.cos(angle) * radius * 0.25, Math.sin(angle) * radius * 0.25);
    gear.add(bolt);
  }

  const strutLength = Math.max(radius * 2.7, 0.65);
  const strut = addCylinder(plane, 0.055, 0.075, strutLength, 8, hub, x * 0.55, y + strutLength * 0.45, z, "y");
  const brace = addCylinder(plane, 0.025, 0.025, strutLength * 0.72, 7, hub, x * 0.78, y + strutLength * 0.34, z + radius * 0.24, "y");
  gearParts.push(strut, brace);
  return gear;
}

function addRivets(plane, wingspan, wingY, zStart, count = 24) {
  const rivetMaterial = new THREE.MeshStandardMaterial({ color: 0x8c989a, metalness: 0.55, roughness: 0.5 });
  const geometry = new THREE.SphereGeometry(0.025, 5, 4);
  const dots = new THREE.InstancedMesh(geometry, rivetMaterial, count * 2);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const x = side * (0.7 + i / count * (wingspan * 0.44));
      dummy.position.set(x, wingY + 0.16, zStart + Math.sin(i * 0.4) * 0.07);
      dummy.scale.setScalar(0.65);
      dummy.updateMatrix();
      dots.setMatrixAt(index++, dummy.matrix);
    }
  }
  dots.count = index;
  plane.add(dots);
}

function makeCessna() {
  const plane = new THREE.Group();
  const cfg = paintConfigs.cessna172;
  const body = material(cfg.base, 0.42, 0.18, { map: paintTexture("cessna172", cfg.stripe) });
  const wing = material("#e3e6e1", 0.48, 0.14);
  const trim = material(cfg.stripe, 0.45, 0.25);
  const dark = material("#202a31", 0.78, 0.18);
  const rubber = material("#14191c", 0.92, 0.02);
  const metal = material("#a8b1b2", 0.33, 0.68);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x84b6c8, metalness: 0.18, roughness: 0.09, transparent: true,
    opacity: 0.42, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide
  });

  const rings = [
    [-4.18, .12, .12, 1.00], [-3.85, .25, .22, 1.01], [-3.2, .36, .30, 1.03],
    [-2.2, .46, .40, 1.04], [-1.1, .53, .48, 1.05], [.2, .57, .51, 1.06],
    [1.25, .57, .50, 1.08], [2.3, .53, .44, 1.08], [3.2, .44, .36, 1.06],
    [4.05, .26, .25, 1.04], [4.35, .08, .1, 1.03]
  ];
  const fuselage = new THREE.Mesh(makeFuselageGeometry(rings, 28), body);
  plane.add(fuselage);

  // High wing with tapered tips, ailerons, flaps and full-length hinge details.
  addPlanform(plane, [
    [-5.55, -1.05], [-5.35, .45], [-1.25, .8], [1.25, .8],
    [5.35, .45], [5.55, -1.05], [1.2, -.8], [-1.2, -.8]
  ], .16, 2.05, wing);
  addPlanform(plane, [
    [-1.72, -4.04], [-1.54, -3.2], [-.45, -2.94],
    [.45, -2.94], [1.54, -3.2], [1.72, -4.04],
    [.42, -3.74], [-.42, -3.74]
  ], .12, 1.55, wing);

  // Vertical tail and separate movable rudder / elevator / ailerons.
  addBox(plane, wing, .16, 1.14, .92, 0, 1.76, -3.77);
  const rudder = new THREE.Group();
  rudder.position.set(0, 2.13, -4.05);
  plane.add(rudder);
  addBox(rudder, trim, .055, .78, .56, 0, 0, .02);
  const elevator = new THREE.Group();
  elevator.position.set(0, 1.6, -3.72);
  plane.add(elevator);
  addBox(elevator, trim, 2.72, .07, .38, 0, 0, -.03);

  const ailerons = [];
  for (const side of [-1, 1]) {
    const aileron = new THREE.Group();
    aileron.position.set(side * 4.35, 2.13, -0.79);
    plane.add(aileron);
    addBox(aileron, trim, 1.9, .065, .34, 0, 0, -.02);
    ailerons.push({ pivot: aileron, side });
  }
  const flaps = [];
  for (const side of [-1, 1]) {
    const flap = new THREE.Group();
    flap.position.set(side * 2.2, 2.12, -.82);
    plane.add(flap);
    addBox(flap, wing, 1.7, .07, .38, 0, 0, -.04);
    flaps.push(flap);
  }

  // Cabin greenhouse, windshield frame, side glazing, seats and instrument panel.
  const cabin = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), glass);
  cabin.position.set(0, 1.72, 1.12);
  cabin.scale.set(.56, .52, 1.48);
  plane.add(cabin);
  addBox(plane, metal, .045, .82, .055, 0, 1.78, 2.45);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(.045, .48, .72), glass);
      window.position.set(side * .52, 1.71, .95 - i * .92);
      plane.add(window);
      addBox(plane, trim, .055, .055, .8, side * .53, 2.0, .95 - i * .92);
    }
    const wingStrut = addCylinder(plane, .045, .045, 1.55, 8, metal, side * 2.35, 1.4, -.1, "y");
    wingStrut.rotation.z = side * .65;
  }
  addBox(plane, dark, .88, .16, .18, 0, 1.13, 1.98);
  for (let i = 0; i < 4; i++) {
    const seat = addBox(plane, dark, .34, .58, .42, (i % 2 ? .22 : -.22), 1.28, .62 - Math.floor(i / 2) * .85);
    seat.rotation.x = -.12;
  }
  addBox(plane, dark, .94, .28, .13, 0, 1.33, 2.12);
  for (let i = 0; i < 6; i++) {
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .035, 16), metal);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(-.37 + i * .145, 1.36, 2.19);
    plane.add(gauge);
    const face = new THREE.Mesh(new THREE.CircleGeometry(.057, 16), material("#101b22", .35));
    face.position.set(-.37 + i * .145, 1.36, 2.215);
    plane.add(face);
  }

  // Engine cowling, spinner and animated two-blade propeller.
  addCylinder(plane, .48, .54, .78, 24, body, 0, 1.05, 4.15);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(.46, .48, 20), trim);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.set(0, 1.05, 4.78);
  plane.add(spinner);
  const propeller = new THREE.Group();
  propeller.position.set(0, 1.05, 4.98);
  plane.add(propeller);
  addBox(propeller, dark, .15, 2.08, .065, 0, 0, 0, [0, 0, .18]);
  addBox(propeller, dark, .15, 2.08, .065, 0, 0, 0, [0, 0, Math.PI + .18]);
  addCylinder(propeller, .12, .12, .22, 18, metal, 0, 0, 0);

  const gearParts = [];
  const wheels = [
    addWheel(plane, -.82, .05, -.65, .28, rubber, metal, gearParts),
    addWheel(plane, .82, .05, -.65, .28, rubber, metal, gearParts),
    addWheel(plane, 0, 0, 3.55, .23, rubber, metal, gearParts)
  ];

  // Wingtip navigation lights, door handle, antennas and inspection panels.
  for (const side of [-1, 1]) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 7),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff3333 : 0x33dd77 }));
    light.position.set(side * 5.46, 2.18, -.08);
    plane.add(light);
  }
  addCylinder(plane, .018, .018, .52, 6, metal, 0, 2.53, -1.8, "y");
  addRivets(plane, 11, 2.05, -.55, 18);

  return { group: plane, propeller, engineFans: [], wheels, noseWheel: wheels[2], flaps, ailerons, elevator, rudder, gearParts };
}

function makeAirliner(type = "boeing737") {
  const plane = new THREE.Group();
  const cfg = paintConfigs.boeing737;
  const body = material(cfg.base, .4, .2, { map: paintTexture(type, cfg.stripe) });
  const wing = material("#dfe3e2", .46, .18);
  const trim = material(cfg.stripe, .42, .24);
  const dark = material("#1c2830", .76, .18);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x8cbaca, metalness: .18, roughness: .08, transparent: true,
    opacity: .36, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide
  });
  const metal = material("#aeb9bb", .3, .7);
  const rubber = material("#101519", .92);

  const length = type === "airbusA320" ? 37.57 : 39.47;
  const halfLength = length / 2;
  const rings = [
    [-halfLength, .12, .14, 2.05], [-halfLength + 1.0, .78, .72, 2.05],
    [-halfLength + 3.5, 1.45, 1.35, 2.05], [-halfLength + 8, 1.75, 1.62, 2.05],
    [0, 1.86, 1.72, 2.05], [halfLength - 7.0, 1.77, 1.62, 2.05],
    [halfLength - 3.2, 1.5, 1.38, 2.05], [halfLength - .7, .58, .62, 2.05],
    [halfLength, .08, .11, 2.05]
  ];
  plane.add(new THREE.Mesh(makeFuselageGeometry(rings, 36), body));

  const wingHalf = type === "airbusA320" ? 17.25 : 17.9;
  addPlanform(plane, [
    [-wingHalf, -5.8], [-wingHalf + 2.1, -4.7], [-8.4, 5.2],
    [-5.1, 3.9], [5.1, 3.9], [8.4, 5.2],
    [wingHalf - 2.1, -4.7], [wingHalf, -5.8],
    [wingHalf, -7.1], [6.9, 1.3], [-6.9, 1.3], [-wingHalf, -7.1]
  ], .38, 1.55, wing);

  // Engine nacelles with inlet lips, fan blades and exhaust cones.
  const engineFans = [];
  for (const side of [-1, 1]) {
    const x = side * 6.0;
    addCylinder(plane, 1.18, 1.12, 5.8, 28, trim, x, .46, -.35);
    const intake = new THREE.Mesh(new THREE.TorusGeometry(1.05, .13, 10, 28), metal);
    intake.position.set(x, .46, 2.45);
    plane.add(intake);
    const spinner = new THREE.Mesh(new THREE.SphereGeometry(.22, 14, 10), metal);
    spinner.position.set(x, .46, 2.53);
    plane.add(spinner);
    const fan = new THREE.Group();
    fan.position.set(x, .46, 2.58);
    plane.add(fan);
    for (let i = 0; i < 12; i++) {
      const blade = addBox(fan, metal, .17, .12, .88, Math.cos(i * Math.PI / 6) * .43, Math.sin(i * Math.PI / 6) * .43, 0);
      blade.rotation.z = i * Math.PI / 6;
    }
    engineFans.push(fan);
    addCylinder(plane, .92, .86, .55, 24, dark, x, .46, -3.2);
    addBox(plane, body, 1.0, .46, 2.6, x, 1.4, -.2);
  }

  // Tailplane, fin, rudder and elevator.
  addPlanform(plane, [[-7.3,-halfLength+3.2],[-7.0,-halfLength+1.5],[7.0,-halfLength+1.5],[7.3,-halfLength+3.2],[7.3,-halfLength+4.8],[-7.3,-halfLength+4.8]], .22, 2.45, wing);
  addBox(plane, body, .2, 4.0, 4.3, 0, 3.1, -halfLength + 2.45);
  const rudder = new THREE.Group();
  rudder.position.set(0, 4.2, -halfLength + .8);
  plane.add(rudder);
  addBox(rudder, trim, .07, 2.6, 1.55, 0, 0, 0);
  const elevator = new THREE.Group();
  elevator.position.set(0, 2.45, -halfLength + 2.1);
  plane.add(elevator);
  addBox(elevator, trim, 12.5, .08, 1.0, 0, 0, -.2);

  // Passenger windows are instanced to keep draw calls low.
  const windowGeometry = new THREE.BoxGeometry(.07, .36, .68);
  const windowMaterial = glass;
  for (const side of [-1, 1]) {
    const windows = new THREE.InstancedMesh(windowGeometry, windowMaterial, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const z = halfLength - 5.2 - i * 1.17;
      dummy.position.set(side * 1.83, 2.55, z);
      dummy.updateMatrix();
      windows.setMatrixAt(i, dummy.matrix);
    }
    plane.add(windows);
  }
  const cockpitGlass = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), glass);
  cockpitGlass.scale.set(1.15, .8, 1.65);
  cockpitGlass.position.set(0, 2.85, halfLength - 2.6);
  plane.add(cockpitGlass);

  // Main gear bogies and nose gear with paired wheels.
  const gearParts = [];
  const wheels = [];
  for (const side of [-1, 1]) {
    const strut = addCylinder(plane, .12, .14, 2.5, 10, metal, side * 4.4, -.1, -1.9, "y");
    gearParts.push(strut);
    for (let i = 0; i < 4; i++) {
      wheels.push(addWheel(plane, side * 4.4 + (i % 2 ? .25 : -.25), -1.15, -2.0 - Math.floor(i / 2) * .72, .54, rubber, metal, gearParts));
    }
  }
  const noseStrut = addCylinder(plane, .1, .12, 2.1, 10, metal, 0, .2, halfLength - 2.6, "y");
  gearParts.push(noseStrut);
  const noseWheels = [
    addWheel(plane, -.34, -1.0, halfLength - 2.5, .43, rubber, metal, gearParts),
    addWheel(plane, .34, -1.0, halfLength - 2.5, .43, rubber, metal, gearParts)
  ];
  wheels.push(...noseWheels);

  // Flaps and outboard ailerons as independent animated surfaces.
  const flaps = [];
  const ailerons = [];
  for (const side of [-1, 1]) {
    const flap = new THREE.Group();
    flap.position.set(side * 10.8, 1.75, -4.8);
    plane.add(flap);
    addBox(flap, wing, 5.0, .09, 1.4, 0, 0, -.45);
    flaps.push(flap);

    const aileron = new THREE.Group();
    aileron.position.set(side * 15.2, 1.75, -5.15);
    plane.add(aileron);
    addBox(aileron, trim, 2.2, .08, 1.25, 0, 0, -.35);
    ailerons.push({ pivot: aileron, side });
  }

  // Winglet tips, nav/anti-collision lamps, static wicks and access markings.
  for (const side of [-1, 1]) {
    const winglet = addBox(plane, trim, .15, 1.1, 1.2, side * 17.3, 1.85, -5.0);
    winglet.rotation.z = -side * .16;
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff3434 : 0x28e57c }));
    navLight.position.set(side * 17.55, 1.83, -5.2);
    plane.add(navLight);
  }
  addRivets(plane, 35.8, 1.55, -4.8, 28);

  return { group: plane, propeller: null, engineFans, wheels, noseWheels, flaps, ailerons, elevator, rudder, gearParts };
}


function makeA380() {
  const plane = new THREE.Group();
  const body = material("#e9edf0", .38, .22);
  const upperDeck = material("#f2f3f0", .4, .18);
  const wing = material("#dce2e4", .46, .2);
  const trim = material("#174b70", .4, .28);
  const engineCase = material("#9ba8ae", .34, .62);
  const dark = material("#202b31", .76, .16);
  const rubber = material("#111719", .94, .02);
  const metal = material("#b9c2c5", .28, .72);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x83b6ce, metalness: .2, roughness: .09, transparent: true,
    opacity: .48, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide
  });

  // Two continuous passenger decks and the full-length wide-body fuselage.
  const fuselageRings = [
    [-36.36,.12,.16,12.5],[-34.5,.78,1.05,12.5],[-31,1.8,2.25,12.5],
    [-25,2.65,2.9,12.5],[-16,3.15,3.12,12.5],[0,3.28,3.2,12.5],
    [15,3.2,3.1,12.5],[25,2.75,2.88,12.5],[32,2.0,2.1,12.5],
    [35.3,.85,.95,12.5],[36.36,.1,.12,12.5]
  ];
  plane.add(new THREE.Mesh(makeFuselageGeometry(fuselageRings,40),body));
  const upperDeckRings = [
    [-23,.08,.12,14.7],[-21,.9,.65,14.7],[-17,1.55,1.05,14.7],
    [-7,1.72,1.18,14.7],[8,1.7,1.16,14.7],[20,1.25,.88,14.7],
    [25,.08,.1,14.7]
  ];
  plane.add(new THREE.Mesh(makeFuselageGeometry(upperDeckRings,32),upperDeck));

  // Swept 79.75 m wing with separate flap and aileron control surfaces.
  addPlanform(plane,[
    [-39.875,-8.8],[-38.4,1.1],[-12,10],[12,10],[38.4,1.1],
    [39.875,-8.8],[39.6,-10.2],[11,-4.6],[-11,-4.6],[-39.6,-10.2]
  ],.64,9.25,wing);
  const flaps=[],ailerons=[];
  for(const side of [-1,1]){
    const flap=new THREE.Group();
    flap.position.set(side*17.5,9.45,-4.3);
    plane.add(flap);
    addBox(flap,trim,13.2,.12,1.8,0,0,-.45);
    flaps.push(flap);
    const aileron=new THREE.Group();
    aileron.position.set(side*32.5,9.48,-7.2);
    plane.add(aileron);
    addBox(aileron,trim,5.4,.12,1.25,0,0,-.25);
    ailerons.push({pivot:aileron,side});
    const winglet=addBox(plane,trim,.3,2,2,side*39.2,10.4,-8.2);
    winglet.rotation.z=-side*.12;
    const navLight=new THREE.Mesh(new THREE.SphereGeometry(.16,12,8),
      new THREE.MeshBasicMaterial({color:side<0?0xff3434:0x32e77f}));
    navLight.position.set(side*39.75,10.2,-8.4);
    plane.add(navLight);
  }

  // Four independently animated high-bypass turbofan assemblies.
  const engineFans=[];
  for(const side of [-1,1]){
    for(const span of [12.8,26.2]){
      const x=side*span,y=6.95,z=1.45;
      addCylinder(plane,1.72,1.62,8.5,32,engineCase,x,y,z);
      const inlet=new THREE.Mesh(new THREE.TorusGeometry(1.48,.15,12,36),metal);
      inlet.position.set(x,y,z+4.1);
      plane.add(inlet);
      const fan=new THREE.Group();
      fan.position.set(x,y,z+4.12);
      for(let blade=0;blade<18;blade++){
        const angle=blade*Math.PI/9;
        const item=addBox(fan,metal,.22,.13,1.25,
          Math.cos(angle)*.63,Math.sin(angle)*.63,0);
        item.rotation.z=angle;
      }
      addCylinder(fan,.31,.31,.42,20,dark,0,0,0);
      plane.add(fan);
      engineFans.push(fan);
      addCylinder(plane,1.15,1.08,1,28,dark,x,y,z-4.1);
    }
  }

  // Tailplane, vertical fin, rudder and elevators.
  addPlanform(plane,[[-15.7,-31.6],[-14.8,-27],[14.8,-27],[15.7,-31.6],
    [15.7,-34],[-15.7,-34]],.42,14.3,wing);
  addBox(plane,body,.72,9.6,10,0,18.3,-30.5);
  const rudder=new THREE.Group();
  rudder.position.set(0,19.4,-34.4);
  plane.add(rudder);
  addBox(rudder,trim,.12,6.2,2.5,0,0,0);
  const elevator=new THREE.Group();
  elevator.position.set(0,14.4,-29.2);
  plane.add(elevator);
  addBox(elevator,trim,24,.14,1.7,0,0,-.25);

  // Distinctive cockpit glazing and four instanced passenger-window rows.
  const cockpit=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),glass);
  cockpit.scale.set(1.55,1.15,2.15);
  cockpit.position.set(0,14.1,33.1);
  plane.add(cockpit);
  const windowGeometry=new THREE.BoxGeometry(.1,.18,.42);
  for(const side of [-1,1]){
    for(const deckY of [12.45,14.85]){
      const windows=new THREE.InstancedMesh(windowGeometry,glass,46);
      const dummy=new THREE.Object3D();
      for(let i=0;i<46;i++){
        dummy.position.set(side*3.08,deckY,-27+i*1.12);
        dummy.rotation.y=side*Math.PI/2;
        dummy.updateMatrix();
        windows.setMatrixAt(i,dummy.matrix);
      }
      windows.instanceMatrix.needsUpdate=true;
      plane.add(windows);
    }
  }
  addBox(plane,trim,5.8,.055,.1,0,15.8,23.5);

  // Twenty main wheels and a twin-wheel nose gear share a retractable assembly.
  const landingGear=new THREE.Group();
  plane.add(landingGear);
  const wheels=[];
  function addA380Wheel(x,y,z,radius){
    const wheel=new THREE.Group();
    wheel.position.set(x,y,z);
    wheel.userData.contactRadius=radius;
    const tyre=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,radius*.38,16),rubber);
    tyre.rotation.z=Math.PI/2;
    wheel.add(tyre);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(radius*.43,radius*.43,radius*.42,14),metal);
    hub.rotation.z=Math.PI/2;
    wheel.add(hub);
    landingGear.add(wheel);
    wheels.push(wheel);
  }
  for(const side of [-1,1]){
    const bodyX=side*5.2,bodyZ=-7.5;
    addCylinder(landingGear,.16,.22,5.2,10,metal,bodyX,3,bodyZ,"y");
    for(const row of [-1,0,1])for(const axleSide of [-1,1]){
      addA380Wheel(bodyX+axleSide*.62,.98,bodyZ+row*1.35,.58);
    }
    const wingX=side*16.4,wingZ=-8.8;
    addCylinder(landingGear,.14,.2,4.8,10,metal,wingX,2.8,wingZ,"y");
    for(const row of [-1,1])for(const axleSide of [-1,1]){
      addA380Wheel(wingX+axleSide*.58,.98,wingZ+row*.9,.58);
    }
  }
  addCylinder(landingGear,.13,.17,7.4,10,metal,0,4.2,29.1,"y");
  for(const side of [-1,1])addA380Wheel(side*.38,.8,29.1,.4);

  // Upper and lower anti-collision beacons plus a dorsal aerial.
  for(const y of [12.2,17.5]){
    const beacon=new THREE.Mesh(new THREE.SphereGeometry(.22,12,8),
      new THREE.MeshBasicMaterial({color:0xff3434}));
    beacon.position.set(0,y,0);
    plane.add(beacon);
  }
  addCylinder(plane,.035,.035,1.2,8,metal,0,17.5,-13,"y");
  return {
    group:plane,propeller:null,engineFans,wheels,flaps,ailerons,elevator,rudder,
    gearParts:[],gearRetractGroup:landingGear,gearRetractDistance:6.4
  };
}

export function createAircraft(type = "cessna172") {
  const key = aircraftCatalog[type] ? type : "cessna172";
  let parts;
  if (key === "cessna172" || key === "cessna152") parts = makeCessna();
  else if (key === "boeing737" || key === "airbusA320") parts = makeAirliner(key);
  else if (key === "a380") parts = makeA380();
  else parts = makeAirliner("boeing737");

  parts.group.name = key;
  parts.group.scale.setScalar(1);
  parts.spec = aircraftCatalog[key] || aircraftCatalog.boeing737;
  parts.type = key;
  parts.gearBlend = 1;
  parts.gearHomeY = (parts.wheels || []).map(wheel => wheel.position.y);
  parts.contactPoints = (parts.wheels || []).map(wheel => ({
    x: wheel.position.x, y: wheel.position.y, z: wheel.position.z, radius: wheel.userData.contactRadius || .1
  }));
  parts.contactPoints.sort((a,b) => a.z - b.z);
  parts.update = (delta, state = {}) => {
    const dt = Math.max(0, Math.min(.06, delta || 0));
    const enginePower = state.engineRunning === false ? 0 : (state.enginePower || 0);
    if (parts.propeller && enginePower > .015) parts.propeller.rotation.z += dt * (10 + enginePower * 90);
    if (parts.engineFans && enginePower > .015) {
      for (const fan of parts.engineFans) fan.rotation.z += dt * (18 + enginePower * 72);
    }
    if (parts.spec.retractableGear) {
      const gearTarget = state.gearDown === false ? 0 : 1;
      parts.gearBlend += (gearTarget - parts.gearBlend) * (1 - Math.exp(-dt * 2.4));
      if(parts.gearRetractGroup){
        parts.gearRetractGroup.position.y=(1-parts.gearBlend)*(parts.gearRetractDistance||4.5);
      }else{
        (parts.wheels || []).forEach((wheel,index) => {
          const homeY = parts.gearHomeY[index] ?? wheel.position.y;
          wheel.position.y = homeY + (1 - parts.gearBlend) * 1.25;
        });
      }
    }
    if (parts.afterburner) {
      const active = Boolean(state.afterburner && state.enginePower > .35);
      parts.afterburner.visible = active;
      parts.afterburner.material.opacity = active ? .72 + Math.sin((state.time || 0) * 34) * .12 : 0;
      parts.afterburner.scale.set(1, active ? 0.8 + Math.min(1, state.enginePower) * .55 : .01, 1);
    }
    const surfaces = state.surfaces || {};
    for (const item of parts.ailerons || []) item.pivot.rotation.z = -item.side * (surfaces.roll || 0) * .34;
    for (const flap of parts.flaps || []) flap.rotation.x = -(surfaces.flaps || 0) * .38;
    if (parts.elevator) parts.elevator.rotation.x = -(surfaces.pitch || 0) * .28;
    if (parts.rudder) parts.rudder.rotation.y = (surfaces.yaw || 0) * .22;
    if (state.wheelsRotation) for (const wheel of parts.wheels || []) wheel.rotation.x = state.wheelsRotation;
    const noseWheels = parts.noseWheels || (parts.noseWheel ? [parts.noseWheel] : []);
    const steeringAngle = clamp(surfaces.steering || 0, -1, 1) * (parts.spec.noseWheelMaxAngle || 0.5);
    for (const wheel of noseWheels) wheel.rotation.y = steeringAngle;
    if (Array.isArray(state.gearCompression) && !parts.spec.retractableGear) {
      (parts.wheels || []).forEach((wheel,index) => {
        const baseline = Array.isArray(state.gearStaticCompression)
          ? (Number(state.gearStaticCompression[index]) || 0)
          : (Number(state.gearStaticCompression) || 0);
        wheel.position.y = (parts.gearHomeY[index] ?? wheel.position.y)
          + (Number(state.gearCompression[index]) || 0) - baseline;
      });
    }
  };
  return parts;
}

// Independent full 3D fallback used when the optional supplied Cessna asset is unavailable.
export function createBackupCessna152() {
  return createAircraft("cessna152");
}
