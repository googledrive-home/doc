import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";
import { airbusA380Spec } from "./flight-aircraft-specs.mjs";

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
  airbusA380: airbusA380Spec,
  f16: {
    name: "F-16 Flight Test",
    role: "Single-engine supersonic jet",
    length: 15.06, wingspan: 9.96, height: 4.88, groundClearance: 0, cgHeight: 2.15,
    mass: 9200, stallSpeed: 63, cruiseSpeed: 225, maxSpeed: 340,
    maxThrust: 76000, wingArea: 27.87, aspectRatio: 3.55, retractableGear: true,
    cl0: 0.20, clSlope: 4.35, clMax: 1.72, criticalAoA: 0.29, stallDropRate: 2.1,
    cd0: 0.026, pitchAcceleration: 0.24, rollAcceleration: 0.42, yawAcceleration: 0.20,
    maxSteeringAngle: 0.42, steeringAuthority: 0.18, noseWheelMaxAngle: 0.32,
    landingGearSpringRate: 1200000, landingGearDamperRate: 210000,
    landingGearMaxCompression: 0.42, inertia: [4.98, 2.44, 7.53],
    propeller: false, engineCount: 1, contactCGZ: 0.15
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
};

const paintConfigs = {
  cessna172: { base: "#e8e9e4", stripe: "#287c9c", dark: "#25343d" },
  boeing737: { base: "#f3f3ee", stripe: "#173f70", dark: "#1e2830" },
  airbusA320: { base: "#f3f3ee", stripe: "#19527f", dark: "#1e2830" },
  f16: { base: "#87918d", stripe: "#53675f", dark: "#26343a" }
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
  } else if (type === "f16") {
    ctx.fillStyle = "#53675f";
    ctx.fillRect(0, 112, 1024, 64);
    ctx.fillRect(0, 292, 1024, 38);
    ctx.fillStyle = "#aeb8b1";
    ctx.fillRect(0, 355, 1024, 32);
    ctx.fillStyle = "#35433f";
    ctx.fillRect(0, 410, 1024, 22);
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


function makeF16() {
  const plane = new THREE.Group();
  const cfg = paintConfigs.f16;
  const body = material(cfg.base, .44, .24, { map: paintTexture("f16", cfg.stripe) });
  const wing = material("#9aa39d", .52, .18);
  const trim = material(cfg.stripe, .48, .22);
  const dark = material("#202a2e", .82, .12);
  const metal = material("#9ca8aa", .32, .72);
  const rubber = material("#151a1d", .94, .02);
  const canopy = new THREE.MeshPhysicalMaterial({
    color: 0x83b4c4, metalness: .12, roughness: .075, transparent: true,
    opacity: .42, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide
  });

  // Narrow blended fuselage with a pointed nose, chin intake and single tailpipe.
  const rings = [
    [-7.53,.08,.09,1.72],[-7.1,.25,.26,1.72],[-6.35,.43,.43,1.73],
    [-5.0,.57,.54,1.76],[-3.0,.62,.59,1.78],[-.5,.66,.63,1.79],
    [2.1,.60,.58,1.80],[4.5,.43,.42,1.82],[6.3,.24,.25,1.84],
    [7.2,.11,.13,1.85],[7.53,.035,.05,1.85]
  ];
  plane.add(new THREE.Mesh(makeFuselageGeometry(rings, 32), body));

  // Single-seat bubble canopy and framed windshield.
  const canopyMesh = new THREE.Mesh(new THREE.SphereGeometry(1,24,16), canopy);
  canopyMesh.scale.set(.53,.43,1.22);
  canopyMesh.position.set(0,2.36,2.12);
  plane.add(canopyMesh);
  addBox(plane,metal,.045,.52,.06,0,2.23,3.05);
  addBox(plane,dark,1.42,.55,1.06,0,1.03,3.72);
  addBox(plane,trim,1.18,.055,.11,0,1.32,4.04);

  // Swept delta-like wing planform and independent hinged surfaces.
  addPlanform(plane,[
    [-4.98,-1.8],[-4.55,-.45],[-1.0,3.28],[1.0,3.28],
    [4.55,-.45],[4.98,-1.8],[4.40,-2.65],[1.18,-1.28],
    [-1.18,-1.28],[-4.40,-2.65]
  ],.17,1.74,wing);
  const flaps=[],ailerons=[];
  for(const side of [-1,1]){
    const flap=new THREE.Group();
    flap.position.set(side*1.9,1.82,-1.28);
    plane.add(flap);
    addBox(flap,trim,2.15,.075,1.02,0,0,-.48);
    flaps.push(flap);

    const aileron=new THREE.Group();
    aileron.position.set(side*3.65,1.82,-1.72);
    plane.add(aileron);
    addBox(aileron,trim,1.55,.075,.86,0,0,-.4);
    ailerons.push({pivot:aileron,side});
  }

  // All-moving tailplanes, vertical fin and rudder.
  const elevator=new THREE.Group();
  elevator.position.set(0,1.92,-5.7);
  plane.add(elevator);
  addPlanform(elevator,[
    [-2.28,0],[-1.83,.62],[1.83,.62],[2.28,0],
    [2.28,-1.15],[-2.28,-1.15]
  ],.12,0,wing);
  addBox(plane,body,.18,2.42,2.18,0,3.05,-6.18);
  const rudder=new THREE.Group();
  rudder.position.set(0,4.0,-7.12);
  plane.add(rudder);
  addBox(rudder,trim,.1,1.52,.72,0,0,.1);

  // Single-engine nozzle and non-combat afterburner flame visual.
  addCylinder(plane,.48,.54,1.0,28,metal,0,1.78,-7.02,"z");
  const exhaustFan=new THREE.Group();
  exhaustFan.position.set(0,1.78,-6.98);
  plane.add(exhaustFan);
  for(let i=0;i<12;i++){
    const blade=addBox(exhaustFan,metal,.085,.62,.07,
      Math.cos(i*Math.PI/6)*.23,Math.sin(i*Math.PI/6)*.23,0);
    blade.rotation.z=i*Math.PI/6;
  }
  const afterburnerMaterial=new THREE.MeshBasicMaterial({
    color:0xff9d4d,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide
  });
  const afterburner=new THREE.Mesh(new THREE.ConeGeometry(.31,1.65,18),afterburnerMaterial);
  afterburner.rotation.x=-Math.PI/2;
  afterburner.position.set(0,1.78,-7.82);
  afterburner.visible=false;
  plane.add(afterburner);

  // Retractable tricycle landing gear; no stores or weapon systems are fitted.
  const landingGear=new THREE.Group();
  landingGear.name="F-16 retractable landing gear";
  plane.add(landingGear);
  const gearParts=[];
  const wheels=[
    addWheel(landingGear,-1.08,-1.31,-.62,.34,rubber,metal,gearParts),
    addWheel(landingGear,1.08,-1.31,-.62,.34,rubber,metal,gearParts),
    addWheel(landingGear,0,-1.26,4.35,.25,rubber,metal,gearParts)
  ];
  const noseWheels=[wheels[2]];

  // Navigation lamps and aerials only.
  for(const side of [-1,1]){
    const light=new THREE.Mesh(new THREE.SphereGeometry(.065,10,7),
      new THREE.MeshBasicMaterial({color:side<0?0xff3433:0x28e57c}));
    light.position.set(side*4.82,1.91,-1.9);
    plane.add(light);
  }
  addCylinder(plane,.018,.018,.4,6,metal,0,2.62,-5.5,"y");

  return {group:plane,propeller:null,engineFans:[exhaustFan],wheels,noseWheels,
    flaps,ailerons,elevator,rudder,gearParts,afterburner,
    gearRetractGroup:landingGear,gearRetractDistance:1.3};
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

  const isA380 = type === "airbusA380";
  const length = isA380 ? 72.72 : type === "airbusA320" ? 37.57 : 39.47;
  const halfLength = length / 2;
  const rings = isA380 ? [
    [-halfLength, .16, .18, 0],[-halfLength+2.8, 1.55, 1.55, 0],
    [-halfLength+7, 2.45, 2.35, 0],[-halfLength+16, 3.25, 3.15, 0],
    [0, 3.55, 3.65, 0],[halfLength-14, 3.3, 3.25, 0],
    [halfLength-6, 2.45, 2.45, 0],[halfLength-1.5, .65, .75, 0],
    [halfLength, .1, .15, 0]
  ] : [
    [-halfLength, .12, .14, 2.05], [-halfLength + 1.0, .78, .72, 2.05],
    [-halfLength + 3.5, 1.45, 1.35, 2.05], [-halfLength + 8, 1.75, 1.62, 2.05],
    [0, 1.86, 1.72, 2.05], [halfLength - 7.0, 1.77, 1.62, 2.05],
    [halfLength - 3.2, 1.5, 1.38, 2.05], [halfLength - .7, .58, .62, 2.05],
    [halfLength, .08, .11, 2.05]
  ];
  plane.add(new THREE.Mesh(makeFuselageGeometry(rings, 36), body));

  const wingHalf = isA380 ? 39.875 : type === "airbusA320" ? 17.25 : 17.9;
  addPlanform(plane, [
    [-wingHalf, -5.8], [-wingHalf + 2.1, -4.7], [-8.4, 5.2],
    [-5.1, 3.9], [5.1, 3.9], [8.4, 5.2],
    [wingHalf - 2.1, -4.7], [wingHalf, -5.8],
    [wingHalf, -7.1], [6.9, 1.3], [-6.9, 1.3], [-wingHalf, -7.1]
  ], isA380 ? .68 : .38, isA380 ? 3.8 : 1.55, wing);

  // Engine nacelles with inlet lips, fan blades and exhaust cones.
  const engineFans = [];
  const enginePositions = isA380
    ? [-1,1].flatMap(side=>[9.5,24.0].map(offset=>({side,x:side*offset})))
    : [-1,1].map(side=>({side,x:side*6.0}));
  for (const {side,x} of enginePositions) {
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
  const tailHalf = isA380 ? 15.5 : 7.3;
  addPlanform(plane, [[-tailHalf,-halfLength+3.2],[-tailHalf+0.3,-halfLength+1.5],[tailHalf-0.3,-halfLength+1.5],[tailHalf,-halfLength+3.2],[tailHalf,-halfLength+4.8],[-tailHalf,-halfLength+4.8]], .22, isA380 ? 5.2 : 2.45, wing);
  addBox(plane, body, .2, isA380 ? 8.0 : 4.0, isA380 ? 7.8 : 4.3, 0, isA380 ? 6.2 : 3.1, -halfLength + 2.45);
  const rudder = new THREE.Group();
  rudder.position.set(0, isA380 ? 8.8 : 4.2, -halfLength + .8);
  plane.add(rudder);
  addBox(rudder, trim, .07, 2.6, 1.55, 0, 0, 0);
  const elevator = new THREE.Group();
  elevator.position.set(0, isA380 ? 5.2 : 2.45, -halfLength + 2.1);
  plane.add(elevator);
  addBox(elevator, trim, isA380 ? 26 : 12.5, .08, isA380 ? 2.2 : 1.0, 0, 0, -.2);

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
  const noseWheelRadius=isA380?1.05:.43;
  const noseWheels = [
    addWheel(plane, isA380?-.7:-.34, isA380?-3.3:-1.0, halfLength - (isA380?5.5:2.5), noseWheelRadius, rubber, metal, gearParts),
    addWheel(plane, isA380?.7:.34, isA380?-3.3:-1.0, halfLength - (isA380?5.5:2.5), noseWheelRadius, rubber, metal, gearParts)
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
    const winglet = addBox(plane, trim, .15, isA380 ? 1.8 : 1.1, 1.2, side * (wingHalf-.6), isA380 ? 4.1 : 1.85, -5.0);
    winglet.rotation.z = -side * .16;
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff3433 : 0x28e57c }));
    navLight.position.set(side * (wingHalf-.25), isA380 ? 4.0 : 1.83, -5.2);
    plane.add(navLight);
  }
  addRivets(plane, wingHalf*2, isA380 ? 2.8 : 1.55, -4.8, isA380 ? 42 : 28);

  return { group: plane, propeller: null, engineFans, wheels, noseWheels, flaps, ailerons, elevator, rudder, gearParts };
}

export function createAircraft(type = "cessna172") {
  const key = aircraftCatalog[type] ? type : "cessna172";
  let parts;
  if (key === "cessna172" || key === "cessna152") parts = makeCessna();
  else if (key === "f16") parts = makeF16();
  else if (key === "boeing737" || key === "airbusA320" || key === "airbusA380") parts = makeAirliner(key);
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
        parts.gearRetractGroup.position.y=(1-parts.gearBlend)*(parts.gearRetractDistance||1.25);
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
