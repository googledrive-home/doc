import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";
import { createCameraDampingState, dampCameraPose } from "./games/open-world/camera-rig.mjs";
import { sampleRunwayElevation } from "./games/open-world/flight-ground.mjs";
import {
  addFlightRecorderEvent,
  buildFlightNavigationSolution,
  buildFlightRecorderCsv,
  buildFlightRecorderTrackGeoJson,
  createFlightRecorder,
  createSimAtcMessage,
  createSimulationTrafficFleet,
  createSimulationTrafficGeoJson,
  deriveFlightPhase,
  greatCircleDistanceKm,
  recordFlightTelemetry,
  stepSimulationTrafficFleet
} from "./flight-sim-air-ops.mjs";
import {
  buildAircraftChecklist,
  calculateRunwayApproachGuidance,
  createFlightSessionSnapshot,
  readFlightSessionSlot,
  writeFlightSessionSlot
} from "./flight-sim-avionics.mjs";

const $ = id => document.getElementById(id);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const radians = degrees => degrees * Math.PI / 180;
const AIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv";
const RUNWAYS_URL = "https://davidmegginson.github.io/ourairports-data/runways.csv";
const AIRPORTS_OFFLINE_FALLBACK = [
  ["KSEA","Seattle Tacoma International","SEA","47.449","-122.309","large_airport","US","Seattle"],
  ["EGLL","London Heathrow","LHR","51.470","-0.454","large_airport","GB","London"],
  ["LFPG","Paris Charles de Gaulle","CDG","49.010","2.548","large_airport","FR","Paris"],
  ["RJTT","Tokyo Haneda","HND","35.553","139.781","large_airport","JP","Tokyo"],
  ["OMDB","Dubai International","DXB","25.253","55.366","large_airport","AE","Dubai"],
  ["YSSY","Sydney Kingsford Smith","SYD","-33.946","151.177","large_airport","AU","Sydney"],
  ["KPAE","Paine Field","PAE","47.906","-122.282","medium_airport","US","Everett"],
  ["EGPD","Aberdeen International","ABZ","57.202","-2.197","medium_airport","GB","Aberdeen"],
  ["EGPF","Glasgow Airport","GLA","55.872","-4.433","medium_airport","GB","Glasgow"],
  ["LFPO","Paris Orly","ORY","48.723","2.379","medium_airport","FR","Paris"],
  ["RJOO","Osaka Itami","ITM","34.785","135.438","medium_airport","JP","Osaka"],
  ["YSCB","Canberra Airport","CBR","-35.306","149.195","medium_airport","AU","Canberra"],
  ["EGPN","Dundee Airport","DND","56.452","-3.025","small_airport","GB","Dundee"],
  ["EGPE","Inverness Airport","INV","57.542","-4.048","small_airport","GB","Inverness"],
  ["EGQL","Leuchars Station","ADX","","","small_airport","GB","Leuchars"]
].filter(row=>row[3]!==""&&row[4]!=="").map(([ident,name,iata_code,latitude_deg,longitude_deg,type,iso_country,municipality])=>({
  ident,name,iata_code,latitude_deg,longitude_deg,type,iso_country,municipality,elevation_ft:""
}));

function firstFiniteNumber(...values) {
  for (const value of values) {
    if (value == null || String(value).trim() === "") continue;
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return NaN;
}

function parseCsv(source) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      row.push(field); field = "";
      if (row.some(value => value.length)) rows.push(row);
      row = [];
      if (ch === "\r" && source[i + 1] === "\n") i++;
    } else field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift().map(value => value.replace(/^\uFEFF/, ""));
  return rows.map(values => Object.fromEntries(headers.map((key, index) => [key, values[index] || ""])));
}

function buildInstrument(parent, x, y, z, label, min, max) {
  const root = new THREE.Group();
  root.position.set(x, y, z - .20);
  parent.add(root);
  const metal = new THREE.MeshStandardMaterial({ color: 0x87969b, metalness: .78, roughness: .28 });
  const dial = new THREE.MeshStandardMaterial({ color: 0xf0eee3, roughness: .82 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111a1e, roughness: .5 });
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(.105, .105, .025, 32), metal);
  bezel.rotation.x = -Math.PI / 2;
  root.add(bezel);
  const face = new THREE.Mesh(new THREE.CircleGeometry(.092, 32), dial);
  face.position.z = -.014;
  face.rotation.y = Math.PI;
  root.add(face);
  const ticks = new THREE.Group();
  for (let i = 0; i <= 10; i++) {
    const angle = -Math.PI * .78 + i / 10 * Math.PI * 1.56;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(.004, i % 5 === 0 ? .020 : .012, .004), dark);
    tick.position.set(Math.sin(angle) * .073, Math.cos(angle) * .073, -.020);
    tick.rotation.z = -angle;
    ticks.add(tick);
  }
  root.add(ticks);
  const needlePivot = new THREE.Group();
  needlePivot.position.z = -.027;
  const needle = new THREE.Mesh(new THREE.BoxGeometry(.007, .066, .006), new THREE.MeshStandardMaterial({ color: 0xb33b2d, roughness: .42 }));
  needle.position.y = .031;
  needlePivot.add(needle);
  root.add(needlePivot);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(.009, 12, 8), metal);
  hub.position.z = -.035;
  root.add(hub);
  const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(.14, .024), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  labelMesh.position.set(0, -.078, -.022);
  labelMesh.rotation.y = Math.PI;
  labelMesh.scale.x = 1;
  root.add(labelMesh);
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 256; labelCanvas.height = 48;
  const ctx = labelCanvas.getContext("2d");
  ctx.fillStyle = "#d7deda"; ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = "#172126"; ctx.font = "bold 25px Arial";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, 128, 24);
  const texture = new THREE.CanvasTexture(labelCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  labelMesh.material.map = texture;
  labelMesh.material.needsUpdate = true;
  return { root, needle: needlePivot, min, max, label };
}

function addBox(parent, width, height, depth, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.name = name || "";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function make3DCockpit(group) {
  const cockpit = new THREE.Group();
  cockpit.name = "Cessna 152 · interactive 3D cockpit";
  group.add(cockpit);

  const panel = new THREE.MeshStandardMaterial({ color: 0x3a454a, roughness: .76, metalness: .16 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xb7c1c0, roughness: .42, metalness: .48 });
  const black = new THREE.MeshStandardMaterial({ color: 0x101619, roughness: .68 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x292b29, roughness: .91 });
  const headliner = new THREE.MeshStandardMaterial({ color: 0x9aa6a9, roughness: .92 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xa9d7e5, roughness: .08, metalness: .05, transparent: true,
    opacity: .12, transmission: .55, thickness: .018, side: THREE.DoubleSide,
    depthWrite: false, clearcoat: .8
  });
  const switchMetal = new THREE.MeshStandardMaterial({ color: 0xb4c0c1, metalness: .82, roughness: .24 });
  cockpit.add(new THREE.HemisphereLight(0xe8f5ff, 0x64717a, 1.7));
  const cabinFill = new THREE.PointLight(0xd9efff, 2.8, 9, 2);
  cabinFill.position.set(0, 1.85, .3);
  cockpit.add(cabinFill);
  const interactables = [];
  const instruments = [];

  // A true interior shell: floor, roof, structural sides, firewall and rear bulkhead.
  addBox(cockpit, 1.12, .085, 3.62, 0, .57, .30, leather, "Cockpit floor");
  addBox(cockpit, 1.12, .05, 2.55, 0, 2.15, .38, headliner, "Cabin roof");
  addBox(cockpit, .08, .62, 3.30, -.56, .88, .27, panel, "Left lower cabin wall");
  addBox(cockpit, .08, .62, 3.30, .56, .88, .27, panel, "Right lower cabin wall");
  addBox(cockpit, .075, .14, 2.95, -.56, 2.01, .32, trim, "Left roof rail");
  addBox(cockpit, .075, .14, 2.95, .56, 2.01, .32, trim, "Right roof rail");
  addBox(cockpit, 1.10, 1.42, .075, 0, 1.32, -1.39, panel, "Rear cabin bulkhead");
  // The instrument fascia is the forward bulkhead; leaving the windshield unobstructed gives a proper pilot sightline.
  addBox(cockpit, .035, .05, 2.88, 0, 2.10, .32, trim, "Roof centre bow");
  // Window-opening frames and two hinged cabin doors, with distinct glazing.
  const doorPivots = [];
  for (const side of [-1, 1]) {
    const doorPivot = new THREE.Group();
    doorPivot.name = (side < 0 ? "Left" : "Right") + " cabin door hinge";
    doorPivot.position.set(side * .55, .62, 1.34);
    cockpit.add(doorPivot);
    addBox(doorPivot, .055, .48, .92, side * .025, .28, -.48, leather, "Door lower panel");
    addBox(doorPivot, .055, .055, 1.00, side * .025, .98, -.48, trim, "Door upper frame");
    addBox(doorPivot, .055, .97, .06, side * .025, .62, -.96, trim, "Door rear post");
    addBox(doorPivot, .055, .97, .06, side * .025, .62, 0, trim, "Door hinge post");
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(.82, .39), glass);
    pane.position.set(side * .056, .75, -.48);
    pane.rotation.y = side * Math.PI / 2;
    doorPivot.add(pane);
    const seal = new THREE.Mesh(new THREE.BoxGeometry(.018, .40, .84), trim);
    seal.position.set(side * .065, .75, -.48);
    doorPivot.add(seal);
    const handle = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), switchMetal);
    handle.position.set(side * .09, .51, -.83);
    handle.userData.action = "doorOpen";
    doorPivot.add(handle);
    interactables.push(handle);
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .22, 10), switchMetal);
    hinge.position.set(0, .75, -.035);
    doorPivot.add(hinge);
    doorPivots.push({ pivot: doorPivot, side });
  }

  // Glare shield, instrument fascia and lower centre console.
  addBox(cockpit, 1.24, .055, .13, 0, 1.52, 2.02, panel, "Glare shield");
  addBox(cockpit, 1.20, .58, .13, 0, 1.23, 2.06, panel, "Instrument panel");
  addBox(cockpit, .36, .36, .38, .23, .91, 1.67, panel, "Centre console");
  addBox(cockpit, .04, .55, .035, -.59, 1.77, 2.33, trim, "Left windshield post");
  addBox(cockpit, .04, .55, .035, .59, 1.77, 2.33, trim, "Right windshield post");
  addBox(cockpit, .045, .55, .04, 0, 1.77, 2.34, trim, "Windshield centre post");
  addBox(cockpit, 1.15, .045, .045, 0, 2.06, 2.30, trim, "Windshield upper frame");
  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(.50, .48), glass);
    pane.position.set(side * .29, 1.79, 2.34);
    pane.rotation.x = -.10;
    cockpit.add(pane);
    const sidePane = new THREE.Mesh(new THREE.PlaneGeometry(.72, .42), glass);
    sidePane.position.set(side * .565, 1.75, 1.05);
    sidePane.rotation.y = side * Math.PI / 2;
    cockpit.add(sidePane);
    addBox(cockpit, .035, .45, .035, side * .57, 1.74, .55, trim, "Side window frame");
    addBox(cockpit, .035, .45, .035, side * .57, 1.74, 1.52, trim, "Door frame");
    addBox(cockpit, .06, .58, .52, side * .27, 1.02, .14, leather, "Pilot seat");
    addBox(cockpit, .36, .07, .48, side * .27, .72, -.06, leather, "Seat cushion");
  }

  const gaugeSpecs = [
    [-.43, 1.37, "ASI", 0, 160],
    [-.25, 1.37, "ALT", 0, 10000],
    [-.07, 1.37, "VSI", -2000, 2000],
    [.11, 1.37, "HDG", 0, 360],
    [.29, 1.37, "RPM", 0, 3000],
    [.47, 1.37, "FUEL", 0, 100],
    [-.32, 1.08, "AOA", -10, 30],
    [-.10, 1.08, "GS", 0, 160],
    [.12, 1.08, "TURN", -6, 6],
    [.34, 1.08, "PITCH", -30, 30]
  ];
  for (const spec of gaugeSpecs) instruments.push(buildInstrument(cockpit, spec[0], spec[1], 2.145, spec[2], spec[3], spec[4]));

  // Yoke column and a proper 3D wheel with two grips.
  const yoke = new THREE.Group();
  yoke.name = "Pilot control yoke";
  yoke.position.set(0, 1.08, 1.48);
  cockpit.add(yoke);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, .42, 12), trim);
  column.position.y = -.20;
  yoke.add(column);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(.255, .035, 10, 36), black);
  yoke.add(wheel);
  const spoke = addBox(yoke, .045, .45, .055, 0, 0, 0, trim, "Yoke spoke");
  const gripL = addBox(yoke, .11, .07, .11, -.235, .03, 0, black, "Yoke left grip");
  const gripR = addBox(yoke, .11, .07, .11, .235, .03, 0, black, "Yoke right grip");
  for (const item of [wheel, spoke, gripL, gripR]) { item.userData.action = "yoke"; interactables.push(item); }

  // Engine levers are true 3D pivots and remain tied to simulation state.
  function makeLever(x, label, action) {
    const pivot = new THREE.Group();
    pivot.position.set(x, .95, 1.63);
    cockpit.add(pivot);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.018, .024, .23, 10), trim);
    stem.position.y = .11;
    pivot.add(stem);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.055, 14, 10), new THREE.MeshStandardMaterial({
      color: action === "throttle" ? 0x17191a : 0x30343a, roughness: .42
    }));
    knob.position.y = .23;
    knob.userData.action = action;
    pivot.add(knob);
    interactables.push(knob);
    return pivot;
  }
  const throttleLever = makeLever(.20, "THROTTLE", "throttle");
  const mixtureLever = makeLever(.34, "MIXTURE", "mixture");
  const flapLever = makeLever(-.28, "FLAPS", "flaps");

  // Clickable toggle switches with labels etched onto the fascia.
  const switchNames = [
    ["batteryOn", -.43, 1.02], ["masterOn", -.26, 1.02], ["magnetos", -.09, 1.02],
    ["fuelValve", .08, 1.02], ["carbHeat", .25, 1.02], ["navLights", .42, 1.02]
  ];
  for (const [action, x, y] of switchNames) {
    const base = addBox(cockpit, .095, .06, .08, x, y, 1.94, black, "Switch base · " + action);
    const lever = addBox(cockpit, .025, .10, .035, x, y + .075, 1.92, switchMetal, "Switch · " + action);
    base.userData.action = action; lever.userData.action = action;
    interactables.push(base, lever);
  }

  const buttonSpecs = [
    ["starter", -.32, .82], ["parkingBrake", -.12, .82], ["landingLights", .08, .82],
    ["beaconLights", .28, .82], ["strobeLights", .43, .82], ["doorOpen", .43, .62]
  ];
  for (const [action, x, y] of buttonSpecs) {
    const button = new THREE.Mesh(new THREE.CylinderGeometry(.047, .052, .045, 16),
      new THREE.MeshStandardMaterial({ color: action === "starter" ? 0x9e3e31 : 0x4a575d, metalness: .4, roughness: .42 }));
    button.rotation.x = -Math.PI / 2;
    button.position.set(x, y, 1.93);
    button.userData.action = action;
    cockpit.add(button);
    interactables.push(button);
  }

  // Separate toe-brake/rudder pedals pivot in the footwell.
  const pedals = [];
  for (const side of [-1, 1]) {
    const pedalPivot = new THREE.Group();
    pedalPivot.position.set(side * .22, .60, 2.08);
    cockpit.add(pedalPivot);
    const pedal = addBox(pedalPivot, .18, .06, .08, 0, 0, .08, black, "Rudder pedal");
    pedal.rotation.x = -.18;
    pedals.push({ pivot: pedalPivot, side });
  }
  return { group: cockpit, instruments, yoke, pedals, doorPivots, throttleLever, mixtureLever, flapLever, interactables };
}

export function installFlightSimEnhancements(map, maplibregl, simulator) {
  const state = simulator.state;
  const diagnosticsEnabled = new URLSearchParams(window.location.search).get("test") === "1";
  const defaults = {
    cameraMode: "chase", chaseZoom: 20.5, cameraFov: 70, lookSensitivity: .12,
    cameraLookX: 0, cameraLookY: 0, cameraLookZ: -2,
    lookLimit: 68, flightAssist: true, stallAssist: true,
    windSpeed: 0, windDirection: 270, turbulence: 0, cloudCover: clamp(Number($("cloudRange")?.value ?? 35), 0, 100),
    cloudType: "mixed", cloudBaseM: 1800, cloudTopM: 5600,
    precipitationType: "none", precipitationIntensity: 0.45,
    temperatureC: 15, humidityPct: 50,
    visibility: 70, stormActivity: 0,
    worldTimeMode: "realtime", worldTimestamp: new Date().toISOString().slice(0, 16),
    worldTimeScale: 30, worldPaused: false,
    cityBuildings: true,
    uiScale: 100
  };
  let settings = { ...defaults };
  let lastAppliedWorldTimeSettings = { mode: null, timeScale: null, paused: null, manualTimestamp: null };
  try {
    const stored = JSON.parse(localStorage.getItem("flightSimAdvancedSettings") || "null");
    if (stored && typeof stored === "object") settings = { ...defaults, ...stored };
  } catch (_) {}
  settings.cameraMode = ["chase","close","far","leftWing","rightWing","tail","nose","overhead","orbit","free","cockpit"].includes(settings.cameraMode) ? settings.cameraMode : "chase";
  // Move users from the old orbit-by-default view to a true chase camera.
  // Preserve an explicitly selected cockpit; orbit remains available manually.
  try {
    const migrationKey="flightSimFixedDistanceChaseV2";
    if(localStorage.getItem(migrationKey)!=="1"){
      if(settings.cameraMode==="orbit"||settings.cameraMode==="overhead")settings.cameraMode="chase";
      localStorage.setItem(migrationKey,"1");
    }
  } catch (_) {
    if(settings.cameraMode==="orbit"||settings.cameraMode==="overhead")settings.cameraMode="chase";
  }

  let overlay, renderer, camera, activeGroup = null, cockpitRig = null, animationFrame = 0;
  let disposed = false, lookDragging = false, dragAction = null, dragStart = null;
  let orbitYaw = .58, orbitPitch = .20, orbitDistance = 13;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tmpPosition = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const smoothedLookTarget = new THREE.Vector3();
  const cameraDamping = createCameraDampingState();
  let cameraDampingTime = performance.now();
  let lastRenderedCameraMode = null;
  const airportPanel = document.createElement("aside");
  const settingsPanel = document.createElement("aside");
  let selectedAirport = null, selectedDeparture = null, selectedDestination = null, runwayIndex = new Map(), airportSearchIndex = null, airportIndexPromise = null, runwayDataReady = Promise.resolve(false);
  let miniMap = simulator.getMiniMap?.() || null;
  let routeLayerReady = false;
  let noticeTimer = 0;

  function notify(message) {
    const node = $("flightStatusMessage");
    if (node) node.textContent = message;
  }
  const flightRecorder = createFlightRecorder({ maxSamples: 3600, maxEvents: 120 });
  let flightRecorderActive = true;
  let replayPinnedToLive = true;
  let recorderTrackVisible = false;
  let recorderTrackUpdatedAt = 0;
  let lastTrafficOverlayUpdateAt = -Infinity;
  let airOpsInterval = 0;
  let lastAirOpsTick = 0;
  let lastAirOpsOnGround = null;
  let lastAirOpsPhase = null;
  let trafficFleet = [];
  let trafficAnchor = null;
  let activeApproachRunway = null;
  const radioMessages = [];
  const opsStyle = document.createElement("style");
  opsStyle.textContent = `
    #flightOpsPanel[hidden]{display:none!important}
    #flightOpsPanel{position:fixed;z-index:1450;right:12px;top:58px;width:min(370px,calc(100vw - 24px));max-height:calc(100vh - 74px);overflow:auto;padding:13px;border:1px solid rgba(127,190,207,.38);border-radius:13px;background:rgba(7,19,29,.97);color:#e9f4f7;box-shadow:0 18px 48px rgba(0,0,0,.42);font:12px/1.45 system-ui,sans-serif}
    #flightOpsPanel .ops-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;color:#9ce8f5;font-size:11px;font-weight:900;letter-spacing:.14em}
    #flightOpsPanel .ops-close,#flightOpsPanel button{border:1px solid rgba(143,190,204,.3);border-radius:7px;background:#142b39;color:#edf8fa;padding:6px 9px;font:inherit;cursor:pointer}
    #flightOpsPanel .ops-section{padding:9px 0;border-top:1px solid rgba(150,190,203,.16)}
    #flightOpsPanel .ops-label{display:block;margin-bottom:4px;color:#86aab8;font-size:9px;font-weight:900;letter-spacing:.12em}
    #flightOpsPanel .ops-value{color:#f2f7f8;font-weight:650}
    #flightOpsPanel .ops-radio{display:grid;gap:5px;margin:0;padding:0;list-style:none}
    #flightOpsPanel .ops-radio li{padding:6px 8px;border-left:2px solid #70cfe1;background:rgba(68,119,139,.12);color:#d7e7ec}
    #flightOpsPanel .ops-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    #flightOpsPanel .ops-actions button{flex:1 1 42%}
    #flightOpsPanel input[type=range]{width:100%;accent-color:#70cfe1}
    #flightOpsPanel .ops-muted{color:#91aab3;font-size:10px}
    @media(max-width:620px){#flightOpsPanel{right:8px;top:52px;width:calc(100vw - 16px);max-height:calc(100vh - 62px)}}
  `;
  document.head.appendChild(opsStyle);
  const opsTab = document.createElement("button");
  opsTab.type = "button";
  opsTab.id = "flightOpsTab";
  opsTab.className = "top-btn";
  opsTab.textContent = "OPS";
  opsTab.setAttribute("aria-controls", "flightOpsPanel");
  opsTab.setAttribute("aria-expanded", "false");
  $("flightTab")?.insertAdjacentElement("afterend", opsTab);

  const opsPanel = document.createElement("aside");
  opsPanel.id = "flightOpsPanel";
  opsPanel.hidden = true;
  opsPanel.setAttribute("aria-label", "Simulated air traffic, navigation and flight recorder");
  opsPanel.innerHTML = `
    <div class="ops-head"><span>SIM OPERATIONS</span><button class="ops-close" id="flightOpsClose" type="button">CLOSE</button></div>
    <div class="ops-section"><span class="ops-label">NEARBY AIR TRAFFIC</span><div class="ops-value" id="flightOpsTraffic">Loading simulated traffic…</div><div class="ops-muted">Generated local traffic · not live ADS-B data</div></div>
    <div class="ops-section"><span class="ops-label">DIRECT ROUTE GUIDANCE</span><div class="ops-value" id="flightOpsNavigation">Choose departure and destination airports in RADAR.</div><div class="ops-muted">Bearing and distance are computed from the selected airport pair.</div></div>
    <div class="ops-section"><span class="ops-label">SIMULATED ATC RADIO</span><ul class="ops-radio" id="flightOpsRadio" aria-live="polite"><li>SIM ATC · Local traffic advisory ready.</li></ul><div class="ops-muted">This is a game simulation, not a live controller or operational clearance.</div></div>
    <div class="ops-section"><span class="ops-label">FLIGHT RECORDER</span><div class="ops-value" id="flightOpsRecorderStatus">RECORDING · 0 samples</div>
      <input id="flightOpsReplay" type="range" min="0" max="0" value="0" step="1" disabled aria-label="Review recorded flight sample">
      <div class="ops-muted" id="flightOpsReplayDetails">No recorded samples yet.</div>
      <div class="ops-actions"><button id="flightOpsRecordToggle" type="button">PAUSE RECORDING</button><button id="flightOpsExport" type="button">DOWNLOAD CSV</button><button id="flightOpsTrack" type="button">SHOW TRACK</button><button id="flightOpsClear" type="button">CLEAR LOG</button></div>
    </div>
    <div class="ops-section"><span class="ops-label">AUTOPILOT · SIMULATION ONLY</span>
      <div class="ops-value" id="flightOpsAutopilotStatus">OFF · manual flight controls</div>
      <div class="ops-actions"><button id="flightOpsApMaster" type="button">ENGAGE AP</button><button id="flightOpsApHeading" type="button">HEADING HOLD OFF</button><button id="flightOpsApAltitude" type="button">ALTITUDE HOLD OFF</button></div>
      <div class="ops-muted" id="flightOpsApTargets">Heading and altitude targets will capture the current aircraft values when enabled. Throttle, gear and landing remain manual.</div>
    </div>
    <div class="ops-section"><span class="ops-label">AIRCRAFT CHECKLIST</span>
      <div class="ops-value" id="flightOpsChecklistSummary">Checking aircraft systems…</div>
      <ul class="ops-radio" id="flightOpsChecklist" aria-live="polite"></ul>
    </div>
    <div class="ops-section"><span class="ops-label">RUNWAY APPROACH · VISUAL GUIDANCE</span>
      <label class="ops-muted" for="flightOpsRunway">Selected airport runway</label>
      <select id="flightOpsRunway" style="width:100%;margin:4px 0 8px;padding:6px;border-radius:6px;background:#142b39;color:#edf8fa;border:1px solid rgba(143,190,204,.3)"><option value="">Select an airport in RADAR</option></select>
      <div class="ops-value" id="flightOpsApproach">Select an airport and runway in RADAR.</div>
      <div class="ops-muted">3° path estimate and simulated PAPI indication; not an instrument approach or terrain-clearance system.</div>
    </div>
    <div class="ops-section"><span class="ops-label">QUICK FLIGHT SLOTS · THIS BROWSER</span>
      <label class="ops-muted" for="flightOpsSaveSlot">Slot</label>
      <select id="flightOpsSaveSlot" style="width:100%;margin:4px 0 8px;padding:6px;border-radius:6px;background:#142b39;color:#edf8fa;border:1px solid rgba(143,190,204,.3)">
        <option value="1">Slot 1</option><option value="2">Slot 2</option><option value="3">Slot 3</option>
      </select>
      <div class="ops-value" id="flightOpsSaveStatus">Three local quick-start slots available.</div>
      <div class="ops-actions"><button id="flightOpsSave" type="button">SAVE SLOT</button><button id="flightOpsLoad" type="button">LOAD SLOT</button></div>
      <div class="ops-muted">Loading restores the aircraft type, location and basic setup, then parks the aircraft at local terrain elevation.</div>
    </div>
  `;
  document.body.appendChild(opsPanel);

  function ensureTrafficLayers(targetMap) {
    if (!targetMap || !targetMap.isStyleLoaded?.()) return false;
    if (!targetMap.getSource("flight-sim-traffic")) {
      targetMap.addSource("flight-sim-traffic", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] }
      });
    }
    if (!targetMap.getLayer("flight-sim-traffic-dots")) {
      targetMap.addLayer({
        id: "flight-sim-traffic-dots",
        type: "circle",
        source: "flight-sim-traffic",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2.2, 9, 4.1, 15, 5],
          "circle-color": "#6bd9ee",
          "circle-stroke-color": "#06202b",
          "circle-stroke-width": 1.2,
          "circle-opacity": .94
        }
      });
    }
    if (!targetMap.getLayer("flight-sim-traffic-labels")) {
      targetMap.addLayer({
        id: "flight-sim-traffic-labels",
        type: "symbol",
        source: "flight-sim-traffic",
        minzoom: 5,
        layout: {
          "text-field": ["get", "callsign"],
          "text-size": 9,
          "text-offset": [0, 1.05],
          "text-anchor": "top",
          "text-allow-overlap": false,
          "text-ignore-placement": false
        },
        paint: {
          "text-color": "#e2fbff",
          "text-halo-color": "#071722",
          "text-halo-width": 1.2
        }
      });
    }
    return true;
  }

  function updateTrafficOverlays(force = false) {
    const now = performance.now();
    // Aircraft motion is stepped at 1 Hz, but the GeoJSON is very small and
    // only needs to be handed to MapLibre every two seconds. This reduces
    // source churn on low-powered devices.
    if (!force && now - lastTrafficOverlayUpdateAt < 2000) return;
    lastTrafficOverlayUpdateAt = now;
    const data = createSimulationTrafficGeoJson(trafficFleet);
    miniMap = simulator.getMiniMap?.() || miniMap;
    // Keep moving traffic on the existing Radar map only. Repeated GeoJSON
    // updates on the main world map compete with its terrain/camera render
    // cycle on low-powered devices; Radar is already a separate lazy map.
    const targets = [];
    // Let the radar finish its asynchronous airport-register setup before
    // adding the optional traffic overlay there.
    const radarAirportLayersReady = Boolean(
      miniMap?.getLayer?.("flight-mini-airport-large-labels") &&
      miniMap?.getLayer?.("flight-mini-airport-medium-labels") &&
      miniMap?.getLayer?.("flight-mini-airport-small-labels")
    );
    if (miniMap && !$("miniMapPanel")?.hidden && radarAirportLayersReady) targets.push(miniMap);
    for (const targetMap of targets) {
      try {
        if (ensureTrafficLayers(targetMap)) {
          targetMap.getSource("flight-sim-traffic")?.setData(data);
        }
      } catch (_) {}
    }
  }

  function ensureRecorderTrackLayer() {
    if (!map.isStyleLoaded?.()) return;
    if (!map.getSource("flight-recorder-track")) {
      map.addSource("flight-recorder-track", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] }
      });
    }
    if (!map.getLayer("flight-recorder-track-line")) {
      map.addLayer({
        id: "flight-recorder-track-line",
        type: "line",
        source: "flight-recorder-track",
        paint: {
          "line-color": "#f3ce83",
          "line-width": 2.4,
          "line-opacity": .9
        }
      });
    }
  }

  function updateRecorderTrack() {
    try {
      ensureRecorderTrackLayer();
      const data = recorderTrackVisible
        ? buildFlightRecorderTrackGeoJson(flightRecorder, 1800)
        : { type: "FeatureCollection", features: [] };
      map.getSource("flight-recorder-track")?.setData(data);
    } catch (_) {}
    recorderTrackUpdatedAt = Date.now();
    const button = $("flightOpsTrack");
    if (button) button.textContent = recorderTrackVisible ? "HIDE TRACK" : "SHOW TRACK";
  }

  function renderRadioFeed() {
    const root = $("flightOpsRadio");
    if (!root) return;
    root.replaceChildren();
    const messages = radioMessages.length ? radioMessages : ["SIM ATC · Local traffic advisory ready."];
    for (const message of messages.slice(0, 5)) {
      const item = document.createElement("li");
      item.textContent = message;
      root.appendChild(item);
    }
  }

  function renderRecorderReplay() {
    const slider = $("flightOpsReplay");
    const details = $("flightOpsReplayDetails");
    if (!slider || !details) return;
    const samples = flightRecorder.samples;
    slider.max = String(Math.max(0, samples.length - 1));
    slider.disabled = samples.length === 0;
    if (replayPinnedToLive && samples.length) slider.value = String(samples.length - 1);
    const index = clamp(Math.round(Number(slider.value) || 0), 0, Math.max(0, samples.length - 1));
    const sample = samples[index];
    if (!sample) {
      details.textContent = "No recorded samples yet.";
      return;
    }
    const time = new Date(sample.timestamp).toLocaleTimeString();
    details.textContent = time + " · ALT " + Math.round(sample.altitudeM) + " m · IAS " +
      Math.round(sample.airspeedKt) + " kt · HDG " + Math.round(sample.headingDeg) +
      "° · V/S " + sample.verticalSpeedMps.toFixed(1) + " m/s · FUEL " +
      Math.round(sample.fuelPct) + "% · " + sample.phase;
  }

  function updateAutopilotPanel() {
    const ap = state.autopilot || (state.autopilot = {
      enabled:false,headingHold:false,altitudeHold:false,
      headingTargetDeg:(Number(state.heading)||0)*180/Math.PI,altitudeTargetM:Number(state.altitude)||0
    });
    const status = $("flightOpsAutopilotStatus");
    const master = $("flightOpsApMaster");
    const heading = $("flightOpsApHeading");
    const altitude = $("flightOpsApAltitude");
    const targets = $("flightOpsApTargets");
    const active = ap.enabled && !state.onGround && (ap.headingHold || ap.altitudeHold);
    if (status) status.textContent = active ? "ENGAGED · " + [ap.headingHold?"HDG":"",ap.altitudeHold?"ALT":""].filter(Boolean).join(" + ")
      : ap.enabled && state.onGround ? "ARMED · engages once airborne" : "OFF · manual flight controls";
    if (master) master.textContent = ap.enabled ? "DISENGAGE AP" : "ENGAGE AP";
    if (heading) heading.textContent = "HEADING HOLD " + (ap.headingHold ? "ON" : "OFF");
    if (altitude) altitude.textContent = "ALTITUDE HOLD " + (ap.altitudeHold ? "ON" : "OFF");
    if (targets) targets.textContent = "BUG " + Math.round(Number(ap.headingTargetDeg)||0) + "° · ALT " +
      Math.round(Number(ap.altitudeTargetM)||0) + " m · Throttle, gear and landing remain manual.";
  }

  function updateAircraftChecklist() {
    const root = $("flightOpsChecklist");
    const summary = $("flightOpsChecklistSummary");
    if (!root || !summary) return;
    const items = buildAircraftChecklist(state);
    const complete = items.filter(item => item.checked).length;
    summary.textContent = complete + "/" + items.length + " system checks currently satisfied";
    root.replaceChildren();
    for (const entry of items) {
      const item = document.createElement("li");
      item.textContent = (entry.checked ? "✓ " : "○ ") + entry.label +
        (entry.required && !entry.checked ? " · CHECK" : "");
      item.style.borderLeftColor = entry.checked ? "#65d6a5" : entry.required ? "#f3c775" : "#7193a2";
      root.appendChild(item);
    }
  }

  function refreshApproachRunways() {
    const select = $("flightOpsRunway");
    if (!select) return;
    const rows = selectedAirport ? (runwayIndex.get(selectedAirport.ident) || [])
      .filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lon) && item.lengthFt > 0) : [];
    const currentValue = select.value;
    select.replaceChildren();
    if (!rows.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = selectedAirport ? "No mapped runway data for " + selectedAirport.ident : "Select an airport in RADAR";
      select.appendChild(option);
      activeApproachRunway = null;
      return;
    }
    rows.sort((a,b)=>b.lengthFt-a.lengthFt);
    for (const runway of rows) {
      const option = document.createElement("option");
      option.value = String(rows.indexOf(runway));
      option.textContent = (runway.ident || "Runway") + " · " + Math.round(runway.lengthFt).toLocaleString() +
        " ft · " + (runway.surface || "surface unknown");
      select.appendChild(option);
    }
    const chosen = Math.max(0, Math.min(rows.length-1, Number(currentValue)||0));
    select.value = String(chosen);
    activeApproachRunway = rows[chosen];
  }

  function updateApproachGuidance() {
    const node = $("flightOpsApproach");
    if (!node) return;
    if (!activeApproachRunway) {
      node.textContent = selectedAirport ? "No mapped runway available for approach guidance." : "Select an airport and runway in RADAR.";
      return;
    }
    const solution = calculateRunwayApproachGuidance(
      { latitude:state.latitude, longitude:state.longitude },
      activeApproachRunway,
      state.altitude
    );
    if (!solution) { node.textContent = "Runway approach guidance unavailable."; return; }
    const distance = Math.max(0,solution.distanceToThresholdNm);
    node.textContent = solution.status + " · " + distance.toFixed(1) + " NM" +
      " · XTE " + (solution.crossTrackNm>=0?"+":"") + solution.crossTrackNm.toFixed(2) + " NM" +
      " · " + solution.papi + " · Δ " +
      (solution.altitudeErrorFt>=0?"+":"") + Math.round(solution.altitudeErrorFt) + " ft";
  }

  function updateQuickSlotStatus() {
    const node = $("flightOpsSaveStatus");
    const select = $("flightOpsSaveSlot");
    if (!node || !select) return;
    const snapshot = readFlightSessionSlot(localStorage, Number(select.value));
    node.textContent = snapshot
      ? "SLOT " + select.value + " · " + snapshot.aircraftType.toUpperCase() + " · " +
        snapshot.airportIdent + " · saved " + new Date(snapshot.savedAt).toLocaleString()
      : "SLOT " + select.value + " · empty";
  }

  async function restoreQuickSlot() {
    const slot = Number($("flightOpsSaveSlot")?.value || 1);
    const snapshot = readFlightSessionSlot(localStorage, slot);
    if (!snapshot) { notify("That flight slot is empty or invalid."); return; }
    if (snapshot.aircraftType !== state.aircraftType) {
      await simulator.selectAircraft?.(snapshot.aircraftType);
    }
    const lat = snapshot.position.latitude;
    const lon = snapshot.position.longitude;
    let ground = Number(state.groundAltitude)||0;
    try {
      const sample = map.queryTerrainElevation([lon,lat],{exaggerated:true});
      if (Number.isFinite(sample)) ground = sample;
    } catch (_) {}
    state.latitude = lat;
    state.longitude = lon;
    state.groundAltitude = ground;
    state.altitude = ground;
    state.cgAltitude = ground + (Number(state.cgHeight)||1.08);
    state.agl = Math.max(0,state.cgAltitude-ground);
    state.heading = Number(snapshot.position.headingDeg)*Math.PI/180;
    state.fuelRemaining = snapshot.systems.fuelRemaining;
    state.gearDown = true;
    state.flaps = 0;
    state.parkingBrake = true;
    state.engineRunning = false;
    state.enginePower = 0;
    state.throttle = 0;
    state.throttleTarget = 0;
    state.onGround = true;
    state.east = 0; state.up = 0; state.north = 0;
    state.pitch = 0; state.bank = 0;
    state.pitchRate = 0; state.bankRate = 0; state.yawRate = 0;
    state.autopilot = {enabled:false,headingHold:false,altitudeHold:false,
      headingTargetDeg:snapshot.position.headingDeg,altitudeTargetM:ground+500};
    state.navLights = snapshot.systems.navLights;
    state.beaconLights = snapshot.systems.beaconLights;
    state.strobeLights = snapshot.systems.strobeLights;
    state.landingLights = snapshot.systems.landingLights;
    map.easeTo({center:[lon,lat],zoom:Math.max(15.5,settings.chaseZoom),bearing:snapshot.position.headingDeg,pitch:58,duration:650});
    state.parts?.group?.rotation.set(0,state.heading,0);
    simulator.updateCamera?.();
    map.triggerRepaint();
    notify("Flight slot " + slot + " loaded · aircraft parked at saved location.");
    updateQuickSlotStatus();
  }

  function updateFlightNavigation() {
    const node = $("flightOpsNavigation");
    if (!node) return;
    const solution = buildFlightNavigationSolution({
      current: { latitude: state.latitude, longitude: state.longitude },
      departure: selectedDeparture,
      destination: selectedDestination,
      groundSpeedKnots: Math.max(0, Number(state.groundSpeed) || 0) * 1.943844492
    });
    if (!solution) {
      node.textContent = "Choose departure and destination airports in RADAR.";
      return;
    }
    const xte = solution.crossTrackNm;
    const eta = Number.isFinite(solution.etaMinutes)
      ? " · ETA " + Math.round(solution.etaMinutes) + " min"
      : "";
    node.textContent = "TO " + selectedDestination.ident +
      " · " + solution.remainingNm.toFixed(1) + " NM" +
      " · BRG " + Math.round(solution.bearingToDestinationDeg) + "°" +
      " · XTE " + (xte >= 0 ? "+" : "") + xte.toFixed(1) + " NM" + eta;
  }

  function updateAirOps() {
    if (disposed) return;
    const now = Date.now();
    if (document.hidden) {
      lastAirOpsTick = now;
      return;
    }
    const dt = lastAirOpsTick ? clamp((now - lastAirOpsTick) / 1000, 0, 2) : 1;
    lastAirOpsTick = now;
    const playerPosition = { latitude: state.latitude, longitude: state.longitude };
    const anchorDistance = trafficAnchor ? greatCircleDistanceKm(trafficAnchor, playerPosition) : Infinity;
    if (!trafficFleet.length || anchorDistance > 42) {
      trafficAnchor = { ...playerPosition };
      const seed = Math.abs(Math.round(state.latitude * 10000)) + Math.abs(Math.round(state.longitude * 1000));
      trafficFleet = createSimulationTrafficFleet({
        latitude: state.latitude,
        longitude: state.longitude,
        groundAltitudeM: state.groundAltitude,
        count: 4,
        seed
      });
    }
    stepSimulationTrafficFleet(trafficFleet, dt);
    updateTrafficOverlays();

    const onGround = state.onGround !== false;
    const groundSpeed = Math.max(0, Number(state.groundSpeed) || 0);
    const phase = deriveFlightPhase(state);
    let event = null;
    if (lastAirOpsOnGround === null) event = onGround ? (phase === "TAXI" ? "TAXI" : "PARKED") : "AIRBORNE";
    else if (lastAirOpsOnGround && !onGround) event = "TAKEOFF";
    else if (!lastAirOpsOnGround && onGround) event = "LANDING";
    else if (onGround && groundSpeed > 1.25 && lastAirOpsPhase !== "TAXI") event = "TAXI";
    else if (onGround && groundSpeed <= 1.25 && lastAirOpsPhase === "TAXI") event = "STOPPED";
    lastAirOpsOnGround = onGround;
    lastAirOpsPhase = phase;
    if (event) {
      const airportIdent = selectedAirport?.ident || selectedDeparture?.ident || "LOCAL";
      const message = createSimAtcMessage(event, airportIdent);
      radioMessages.unshift(message);
      if (radioMessages.length > 5) radioMessages.length = 5;
      addFlightRecorderEvent(flightRecorder, message, now);
      renderRadioFeed();
    }

    if (flightRecorderActive) recordFlightTelemetry(flightRecorder, state, now);
    const trafficNode = $("flightOpsTraffic");
    if (trafficNode) trafficNode.textContent = trafficFleet.length +
      " nearby aircraft · local generated traffic";
    const recorderNode = $("flightOpsRecorderStatus");
    if (recorderNode) recorderNode.textContent =
      (flightRecorderActive ? "RECORDING" : "PAUSED") + " · " +
      flightRecorder.samples.length.toLocaleString() + " samples · " +
      flightRecorder.events.length + " events";
    const toggle = $("flightOpsRecordToggle");
    if (toggle) toggle.textContent = flightRecorderActive ? "PAUSE RECORDING" : "RESUME RECORDING";
    updateFlightNavigation();
    renderRecorderReplay();
    updateAutopilotPanel();
    updateAircraftChecklist();
    if (selectedAirport && !activeApproachRunway) refreshApproachRunways();
    updateApproachGuidance();
    updateQuickSlotStatus();
    if (recorderTrackVisible && now - recorderTrackUpdatedAt >= 5000) updateRecorderTrack();
  }

  function setupAirOpsPanel() {
    opsTab.addEventListener("click", () => {
      opsPanel.hidden = !opsPanel.hidden;
      opsTab.setAttribute("aria-expanded", String(!opsPanel.hidden));
      if (!opsPanel.hidden) updateAirOps();
    });
    $("flightOpsClose")?.addEventListener("click", () => {
      opsPanel.hidden = true;
      opsTab.setAttribute("aria-expanded", "false");
    });
    $("flightOpsRecordToggle")?.addEventListener("click", () => {
      flightRecorderActive = !flightRecorderActive;
      if (flightRecorderActive) notify("Flight recorder resumed · telemetry is sampled once per second.");
      else notify("Flight recorder paused · existing samples are kept for review or export.");
      updateAirOps();
    });
    $("flightOpsExport")?.addEventListener("click", () => {
      if (!flightRecorder.samples.length) {
        notify("No flight recorder samples are available yet.");
        return;
      }
      const blob = new Blob([buildFlightRecorderCsv(flightRecorder)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "flight-sim-recorder-" + new Date().toISOString().replace(/[:.]/g, "-") + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      notify("Flight recorder CSV exported.");
    });
    $("flightOpsTrack")?.addEventListener("click", () => {
      recorderTrackVisible = !recorderTrackVisible;
      updateRecorderTrack();
      notify(recorderTrackVisible ? "Recorded route displayed on the world map." : "Recorded route hidden.");
    });
    $("flightOpsClear")?.addEventListener("click", () => {
      flightRecorder.samples.length = 0;
      flightRecorder.events.length = 0;
      flightRecorder.lastSampleAt = -Infinity;
      replayPinnedToLive = true;
      updateRecorderTrack();
      renderRadioFeed();
      renderRecorderReplay();
      notify("Flight recorder cleared.");
    });
    $("flightOpsReplay")?.addEventListener("input", () => {
      replayPinnedToLive = false;
      renderRecorderReplay();
    });
    $("flightOpsApMaster")?.addEventListener("click", () => {
      const ap = state.autopilot;
      ap.enabled = !ap.enabled;
      if (ap.enabled) {
        if (!ap.headingHold && !ap.altitudeHold) ap.headingHold = true;
        ap.headingTargetDeg = (Number(state.heading)*180/Math.PI+360)%360;
        ap.altitudeTargetM = Number(state.altitude)||0;
      }
      updateAutopilotPanel();
      notify(ap.enabled ? (state.onGround ? "Autopilot armed · heading/altitude hold engages after take-off." : "Autopilot engaged.")
        : "Autopilot disengaged · manual controls active.");
    });
    $("flightOpsApHeading")?.addEventListener("click", () => {
      const ap = state.autopilot;
      ap.headingHold = !ap.headingHold;
      if (ap.headingHold) {
        ap.enabled = true;
        ap.headingTargetDeg = (Number(state.heading)*180/Math.PI+360)%360;
      }
      updateAutopilotPanel();
    });
    $("flightOpsApAltitude")?.addEventListener("click", () => {
      const ap = state.autopilot;
      ap.altitudeHold = !ap.altitudeHold;
      if (ap.altitudeHold) {
        ap.enabled = true;
        ap.altitudeTargetM = Number(state.altitude)||0;
      }
      updateAutopilotPanel();
    });
    $("flightOpsRunway")?.addEventListener("change", () => {
      const rows = selectedAirport ? (runwayIndex.get(selectedAirport.ident)||[])
        .filter(item=>Number.isFinite(item.lat)&&Number.isFinite(item.lon)&&item.lengthFt>0).sort((a,b)=>b.lengthFt-a.lengthFt) : [];
      activeApproachRunway = rows[Number($("flightOpsRunway").value)] || null;
      updateApproachGuidance();
    });
    $("flightOpsSaveSlot")?.addEventListener("change", updateQuickSlotStatus);
    $("flightOpsSave")?.addEventListener("click", () => {
      const slot = Number($("flightOpsSaveSlot")?.value || 1);
      const snapshot = createFlightSessionSnapshot(state,{
        airportIdent:selectedAirport?.ident||selectedDeparture?.ident||"LOCAL",
        timestamp:Date.now()
      });
      const saved = writeFlightSessionSlot(localStorage,slot,snapshot);
      notify(saved ? "Flight setup saved to local slot " + slot + "." : "Could not save this flight slot.");
      updateQuickSlotStatus();
    });
    $("flightOpsLoad")?.addEventListener("click", () => {
      restoreQuickSlot().catch(error => notify("Could not load flight slot: " + error.message));
    });
    $("flightOpsClear")?.addEventListener("click", () => {
      flightRecorder.samples.length = 0;
      flightRecorder.events.length = 0;
      flightRecorder.lastSampleAt = -Infinity;
      replayPinnedToLive = true;
      updateRecorderTrack();
      renderRadioFeed();
      renderRecorderReplay();
      notify("Flight recorder cleared.");
    });
    map.on("style.load", onAirOpsStyleLoad);
    if (!airOpsInterval) airOpsInterval = window.setInterval(updateAirOps, 1000);
    updateAirOps();
  }

  function onAirOpsStyleLoad() {
    if (disposed) return;
    if (recorderTrackVisible) ensureRecorderTrackLayer();
    updateTrafficOverlays(true);
    if (recorderTrackVisible) updateRecorderTrack();
  }

  function saveSettings() {
    try { localStorage.setItem("flightSimAdvancedSettings", JSON.stringify(settings)); } catch (_) {}
  }
  function applyWeather() {
    const direction = Number(settings.windDirection) || 0;
    const speedKnots = Math.max(0, Number(settings.windSpeed) || 0);
    const speedMps = speedKnots * .514444;
    const profile = [
      { altitudeM: 0, speedMps, directionDeg: direction },
      { altitudeM: 3000, speedMps: speedMps * 1.12, directionDeg: direction + 8 },
      { altitudeM: 6000, speedMps: speedMps * 1.24, directionDeg: direction + 18 }
    ];
    simulator.environment?.updateAtmosphere({
      temperatureC: clamp(Number(settings.temperatureC ?? 15), -40, 40),
      humidityPct: clamp(Number(settings.humidityPct ?? 50), 0, 100)
    });
    const environment = simulator.environment?.updateWeather({
      windSpeedKnots: speedKnots,
      windDirectionDeg: direction,
      windAltitudeProfile: profile,
      turbulence: Math.max(0, Number(settings.turbulence) || 0),
      cloudCoveragePct: clamp(Number(settings.cloudCover) || 0, 0, 100),
      cloudType: settings.cloudType,
      cloudBaseM: clamp(Number(settings.cloudBaseM) || 1800, 120, 20000),
      cloudTopM: clamp(Number(settings.cloudTopM) || 5600, 300, 30000),
      visibilityKm: Math.max(.05, Number(settings.visibility) || 70),
      precipitation: settings.precipitationType,
      weatherIntensity: clamp(Number(settings.precipitationIntensity) || 0, 0, 1),
      stormActivityPct: clamp(Number(settings.stormActivity) || 0, 0, 100)
    });
    if (environment) {
      // The shared environment is authoritative; keep the legacy force-model
      // inputs in sync so existing aircraft physics remain compatible.
      state.wind = { ...environment.windVector };
      state.turbulence = environment.turbulence;
      state.environment = environment;
    } else {
      const radiansDirection = radians(direction);
      state.wind = { x: Math.sin(radiansDirection) * speedMps, y: 0, z: Math.cos(radiansDirection) * speedMps };
      state.turbulence = Math.max(0, Number(settings.turbulence) || 0);
    }
    const quality = document.querySelector('input[name="quality"]:checked')?.value || "saver";
    simulator.setWeatherOptions?.({
      quality,
      cloudsEnabled: $("cloudToggle")?.checked !== false,
      precipitationEnabled: true
    });
    const clouds = clamp(Number(settings.cloudCover) || 0, 0, 100);
    try {
      if (map.setFog) map.setFog({
        color: clouds > 70 ? "#aabac2" : "#c4d8e2",
        "horizon-blend": .12 + clouds / 100 * .26,
        range: [1, Math.max(2, Number(settings.visibility) / 7)]
      });
    } catch (_) {}
    map.triggerRepaint();
  }
  function applyWorldTime() {
    const mode = settings.worldTimeMode === "manual" ? "manual" : "realtime";
    const paused = Boolean(settings.worldPaused);
    const timeScale = clamp(Number(settings.worldTimeScale) || 1, 0, 120);
    let manualTimestamp = null;
    if (mode === "manual") {
      const value = String(settings.worldTimestamp || "").trim();
      const parsed = Date.parse(value.length === 16 ? value + ":00Z" : value);
      if (Number.isFinite(parsed)) manualTimestamp = parsed;
    }
    const modeChanged = mode !== lastAppliedWorldTimeSettings.mode;
    const scaleChanged = timeScale !== lastAppliedWorldTimeSettings.timeScale;
    const pauseChanged = paused !== lastAppliedWorldTimeSettings.paused;
    const dateChanged = mode === "manual" && manualTimestamp !== lastAppliedWorldTimeSettings.manualTimestamp;
    if (!modeChanged && !scaleChanged && !pauseChanged && !dateChanged) return;
    const patch = { mode, paused, timeScale };
    if (mode === "manual" && (modeChanged || dateChanged) && manualTimestamp != null) {
      patch.timestamp = manualTimestamp;
    }
    simulator.setWorldTime?.(patch);
    lastAppliedWorldTimeSettings = { mode, timeScale, paused, manualTimestamp };
  }

  function applySettings() {
    state.cameraZoom = clamp(Number(settings.chaseZoom) || defaults.chaseZoom, 8.5, map.getMaxZoom());
    state.cameraLookX=clamp(Number(settings.cameraLookX)||0,-180,180);
    state.cameraLookY=clamp(Number(settings.cameraLookY)||0,-65,20);
    state.cameraLookZ=clamp(Number(settings.cameraLookZ??-2),-10,3);
    state.flightAssist = Boolean(settings.flightAssist);
    state.stallAssist = Boolean(settings.stallAssist);
    state.lookSensitivity = clamp(Number(settings.lookSensitivity) || .12, .03, .6);
    state.lookLimit = clamp(Number(settings.lookLimit) || 68, 20, 88);
    document.documentElement.style.setProperty("--sim-ui-scale", String(clamp(Number(settings.uiScale) || 100, 80, 130) / 100));
    applyWeather();
    applyWorldTime();
    simulator.setSceneryOptions?.({buildingsEnabled:Boolean(settings.cityBuildings)});
    if (camera) camera.fov = clamp(Number(settings.cameraFov) || 70, 48, 100);
    if (camera) camera.updateProjectionMatrix();
    if (renderer) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    setCameraMode(settings.cameraMode, false);
  }

  function addPanelStyles() {
    if ($("flightEnhancementStyles")) return;
    const style = document.createElement("style");
    style.id = "flightEnhancementStyles";
    style.textContent = [
      ".flight-3d-view{position:absolute;inset:0;z-index:4;display:none;width:100%;height:100%;touch-action:none;pointer-events:none}",
      ".flight-3d-view.active{display:block;pointer-events:auto}",
      ".cockpit-active .cockpit-view{display:none!important}",
      ".enhancement-panel{position:fixed;z-index:14;top:64px;right:13px;width:min(380px,calc(100vw - 26px));max-height:calc(100dvh - 86px);overflow:auto;padding:13px;border:1px solid #526b79;border-radius:3px;background:#0b1721f7;box-shadow:0 12px 30px #0009;color:#eef7ff;font:10px Inter,system-ui,sans-serif}",
      ".enhancement-panel[hidden]{display:none!important}.enhancement-panel h2{margin:0;font-size:13px;letter-spacing:.08em}.enhancement-panel p{color:#9eb5c8;line-height:1.45}",
      ".enhancement-tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin:10px 0}.enhancement-tabs button,.enhancement-action{border:1px solid #9acfe536;border-radius:7px;background:#142e3e;color:#dff5ff;padding:8px 5px;font-size:8px;font-weight:900;cursor:pointer}",
      ".enhancement-tabs button.active{border-color:#64def8;background:#164052;color:#fff}.enhancement-field{display:grid;grid-template-columns:1fr auto;gap:5px;align-items:center;margin:11px 0}.enhancement-field label{color:#d4e4ed;font-weight:800}.enhancement-field output{color:#64def8;font:800 9px ui-monospace,monospace}.enhancement-field input,.enhancement-field select{grid-column:1/3;width:100%;accent-color:#64def8}",
      ".enhancement-field select{height:32px;border:1px solid #9acfe536;border-radius:7px;background:#04121d;color:#eef7ff;padding:0 8px}.enhancement-actions{display:flex;gap:6px;margin-top:12px}.enhancement-actions button{flex:1}",
      ".airport-selection-panel{position:fixed;z-index:20;left:14px;right:auto;top:72px;width:min(360px,calc(100vw - 28px));padding:12px;border:1px solid #526b79;border-radius:3px;background:#0b1721f7;box-shadow:0 12px 30px #0009;color:#eef7ff;font:10px Inter,system-ui,sans-serif}",
      ".airport-selection-panel[hidden]{display:none!important}.airport-selection-panel strong{display:block;font-size:12px}.airport-selection-panel .muted{margin:6px 0;color:#9eb5c8;line-height:1.45}.airport-selection-panel .actions{display:flex;gap:5px;margin-top:10px}.airport-selection-panel button{flex:1;padding:8px 5px;border:1px solid #9acfe536;border-radius:7px;background:#153548;color:#e8f7ff;font-size:8px;font-weight:900;cursor:pointer}",
      ".mini-map-panel.expanded{right:2vw;bottom:2vh;width:96vw;max-width:none;height:86vh;z-index:12}.mini-map-panel.expanded .mini-map-world{height:calc(86vh - 100px)}",
      ".cockpit-windscreen{border-radius:2px 2px 0 0!important}",
      ".radar-active #flightHud{display:none!important}",
      ".airport-selection-panel button{border-radius:2px!important;background:#172b36;border-color:#516a78}",
      ".mini-map-panel.expanded{border-radius:2px!important}",
      "@media(max-width:650px){.enhancement-panel{top:52px;right:7px;width:min(340px,calc(100vw - 14px));max-height:calc(100dvh - 62px)}.airport-selection-panel{top:52px;right:7px;width:min(320px,calc(100vw - 14px))}.mini-map-panel.expanded{right:1vw;bottom:1vh;width:98vw;height:88vh}.mini-map-panel.expanded .mini-map-world{height:calc(88vh - 100px)}}"
    ].join("");
    document.head.appendChild(style);
  }

  function stopCockpitRenderLoop(){
    if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;}
  }

  function disposeCockpitRenderer(){
    stopCockpitRenderLoop();
    if(renderer){
      window.removeEventListener("resize",resizeOverlay);
      renderer.dispose();
      renderer=null;
    }
    overlay?.remove();
    overlay=null;
    camera=null;
    state.externalCameraRenderer=false;
  }

  function startCockpitRenderLoop(){
    if(!disposed&&!animationFrame&&renderer&&state.cameraMode==="cockpit"){
      animationFrame=requestAnimationFrame(renderLoop);
    }
  }

  function setCameraMode(mode,persist=true){
    const valid=["chase","close","far","leftWing","rightWing","tail","nose","overhead","orbit","free","cockpit"];
    state.cameraMode=valid.includes(mode)?mode:"chase";
    simulator.updateCamera?.();
    if(state.cameraMode==="cockpit"&&!renderer)createOverlay();
    if(state.cameraMode==="cockpit"&&!renderer){
      state.cameraMode="chase";
      notify("The 3D cockpit renderer is unavailable on this device; using the world-integrated chase camera.");
    }
    settings.cameraMode=state.cameraMode;
    if(persist)saveSettings();
    const select=$("cameraSelect");
    if(select)select.value=state.cameraMode;
    const cockpitActive=state.cameraMode==="cockpit";
    document.body.classList.toggle("cockpit-active",cockpitActive);
    if($("cockpitToggle"))$("cockpitToggle").classList.toggle("active",cockpitActive);
    if($("cockpitView"))$("cockpitView").hidden=true;
    state.externalCameraRenderer=cockpitActive;
    if(overlay){
      overlay.classList.toggle("active",cockpitActive);
      overlay.style.pointerEvents=cockpitActive?"auto":"none";
    }
    if(cockpitActive){
      notify("3D cockpit view · drag to look around; click the physical switches, yoke and engine levers.");
      startCockpitRenderLoop();
    }else{
      disposeCockpitRenderer();
      if(state.cameraMode==="chase")notify("Chase camera · aircraft remains integrated with the satellite world.");
      else if(state.cameraMode==="orbit")notify("World orbit camera · drag to circle the aircraft without changing its heading or ground position.");
      else notify(state.cameraMode.replace(/[A-Z]/g,letter=>" "+letter).toUpperCase()+" camera active.");
    }
    map.triggerRepaint();
  }

  function buildSettingsPanel() {
    settingsPanel.id = "flightAdvancedPanel";
    settingsPanel.className = "enhancement-panel";
    settingsPanel.hidden = true;
    settingsPanel.setAttribute("aria-label", "Advanced flight simulator settings");
    settingsPanel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2>SIMULATOR SETTINGS</h2><button class="enhancement-action" id="closeAdvancedSettings" type="button">CLOSE</button></div><div class="enhancement-tabs" role="tablist"><button data-tab="flight" class="active" type="button">FLIGHT</button><button data-tab="camera" type="button">CAMERA</button><button data-tab="weather" type="button">WEATHER</button><button data-tab="world" type="button">WORLD</button><button data-tab="display" type="button">DISPLAY</button></div><div id="advancedSettingsContent"></div><div class="enhancement-actions"><button class="enhancement-action" id="resetAdvancedSettings" type="button">RESET DEFAULTS</button><button class="enhancement-action" id="saveAdvancedSettings" type="button">SAVE SETTINGS</button></div>';
    document.body.appendChild(settingsPanel);
    $("openSettings")?.addEventListener("click", () => { settingsPanel.hidden = !settingsPanel.hidden; airportPanel.hidden = true; });
    $("closeAdvancedSettings").addEventListener("click", () => { settingsPanel.hidden = true; });
    $("resetAdvancedSettings").addEventListener("click", () => {
      settings = { ...defaults };
      saveSettings();
      renderSettingsTab("flight");
      applySettings();
      notify("Advanced settings reset to defaults.");
    });
    $("saveAdvancedSettings").addEventListener("click", () => { saveSettings(); notify("Advanced simulator preferences saved."); });
    settingsPanel.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
      settingsPanel.querySelectorAll("[data-tab]").forEach(tab => tab.classList.toggle("active", tab === button));
      renderSettingsTab(button.dataset.tab);
    }));
    renderSettingsTab("flight");
  }

  function field(parent, label, key, min, max, step, suffix, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "enhancement-field";
    const title = document.createElement("label");
    title.textContent = label;
    const output = document.createElement("output");
    const input = document.createElement("input");
    input.type = "range"; input.min = String(min); input.max = String(max); input.step = String(step);
    input.value = String(settings[key]);
    const format = value => step < 1 ? Number(value).toFixed(2) + (suffix || "") : Math.round(Number(value)) + (suffix || "");
    output.textContent = format(input.value);
    input.addEventListener("input", () => {
      settings[key] = Number(input.value);
      output.textContent = format(input.value);
      if (onChange) onChange(settings[key]);
      applySettings();
      saveSettings();
    });
    wrap.append(title, output, input);
    parent.appendChild(wrap);
  }

  function toggleField(parent, label, key) {
    const wrap = document.createElement("label");
    wrap.className = "enhancement-field";
    const title = document.createElement("span");
    title.textContent = label;
    const input = document.createElement("input");
    input.type = "checkbox"; input.checked = Boolean(settings[key]);
    input.addEventListener("change", () => { settings[key] = input.checked; applySettings(); saveSettings(); });
    wrap.append(title, input);
    parent.appendChild(wrap);
  }

  function selectField(parent, label, key, choices) {
    const wrap = document.createElement("div");
    wrap.className = "enhancement-field";
    const title = document.createElement("label");
    title.textContent = label;
    const input = document.createElement("select");
    for (const [value, text] of choices) {
      const option = document.createElement("option");
      option.value = value; option.textContent = text; input.appendChild(option);
    }
    input.value = String(settings[key]);
    input.addEventListener("change", () => { settings[key] = input.value; applySettings(); saveSettings(); });
    wrap.append(title, input);
    parent.appendChild(wrap);
  }

  function renderSettingsTab(tab) {
    const root = $("advancedSettingsContent");
    if (!root) return;
    root.replaceChildren();
    if (tab === "flight") {
      toggleField(root, "Flight assistance (reduced control sensitivity)", "flightAssist");
      toggleField(root, "Stall recovery assistance", "stallAssist");
      const note = document.createElement("p");
      note.textContent = "Assistance changes the live control response and stall recovery behaviour. Turn both off for the unassisted flight model.";
      root.appendChild(note);
    } else if (tab === "camera") {
      selectField(root, "Default camera", "cameraMode", [
        ["chase","Chase · map-integrated"],["close","Close chase"],["far","Far chase"],
        ["leftWing","Left wing"],["rightWing","Right wing"],["tail","Tail"],["nose","Nose"],
        ["overhead","Overhead"],["orbit","Orbit"],["free","Free orbit"],["cockpit","3D cockpit"]
      ]);
      field(root, "World follow zoom", "chaseZoom", 15.5, map.getMaxZoom(), .1, "×");
      field(root, "3D camera field of view", "cameraFov", 48, 100, 1, "°");
      field(root, "Look sensitivity", "lookSensitivity", .03, .6, .01, "");
      field(root, "Maximum look angle", "lookLimit", 20, 88, 1, "°");
    } else if (tab === "weather") {
      field(root, "Wind speed at surface", "windSpeed", 0, 40, 1, " kt");
      field(root, "Wind direction", "windDirection", 0, 359, 1, "°");
      field(root, "Turbulence", "turbulence", 0, 1, .05, "");
      field(root, "Cloud coverage", "cloudCover", 0, 100, 1, "%");
      selectField(root, "Cloud formation", "cloudType", [
        ["mixed","Mixed formations"],["cirrus","Cirrus"],["cumulus","Cumulus"],
        ["stratocumulus","Stratocumulus"],["stratus","Stratus"],
        ["altostratus","Altostratus"],["cumulonimbus","Towering cumulonimbus"]
      ]);
      field(root, "Cloud base", "cloudBaseM", 300, 6000, 100, " m");
      field(root, "Cloud top", "cloudTopM", 800, 14000, 100, " m");
      selectField(root, "Precipitation", "precipitationType", [
        ["none","None"],["auto","Auto · temperature-based"],["rain","Rain"],["snow","Snow"],["mixed","Rain and snow"]
      ]);
      field(root, "Precipitation intensity", "precipitationIntensity", 0, 1, .05, "");
      field(root, "Air temperature", "temperatureC", -30, 40, 1, " °C");
      field(root, "Relative humidity", "humidityPct", 0, 100, 1, "%");
      field(root, "Visibility", "visibility", 1, 100, 1, " km");
      field(root, "Thunderstorm activity", "stormActivity", 0, 100, 1, "%");
      const note = document.createElement("p");
      note.textContent = "Wind shear and storm cells are simulated, not live forecasts. Storm proximity adds local gusts and turbulence to the aircraft flight model; lightning and thunder are generated locally.";
      root.appendChild(note);
    } else if (tab === "world") {
      selectField(root, "World clock", "worldTimeMode", [
        ["realtime", "Current real-world UTC"],
        ["manual", "Manual simulation time"]
      ]);
      const dateWrap = document.createElement("div");
      dateWrap.className = "enhancement-field";
      const dateLabel = document.createElement("label");
      dateLabel.textContent = "Manual date/time (UTC)";
      const dateInput = document.createElement("input");
      dateInput.type = "datetime-local";
      dateInput.value = String(settings.worldTimestamp || new Date().toISOString().slice(0,16));
      dateInput.addEventListener("change", () => {
        if (dateInput.value) {
          settings.worldTimestamp = dateInput.value;
          settings.worldTimeMode = "manual";
          applySettings();
          saveSettings();
          renderSettingsTab("world");
        }
      });
      dateWrap.append(dateLabel, dateInput);
      root.appendChild(dateWrap);
      field(root, "Time acceleration", "worldTimeScale", 1, 120, 1, "×");
      toggleField(root, "Pause manual simulation time", "worldPaused");
      const clock = simulator.getEnvironment?.() || simulator.environment?.getCurrentEnvironment?.();
      const readout = document.createElement("p");
      readout.id = "worldClockReadout";
      readout.textContent = clock
        ? "UTC " + clock.worldDate + " " + clock.utcTime + " · Local mean solar " + clock.localTime + " · " + clock.season
        : "The geographic clock follows UTC, longitude and season. Local time is local mean solar time, not a civil time-zone lookup.";
      root.appendChild(readout);
      const note = document.createElement("p");
      note.textContent = "Manual times are entered as UTC. Accelerated and paused modes affect the simulation clock; the current real-world UTC mode follows the device clock.";
      root.appendChild(note);
    } else {
      field(root, "Interface scale", "uiScale", 80, 130, 5, "%");
      toggleField(root, "Nearby 3D city buildings", "cityBuildings");
      const note = document.createElement("p");
      note.textContent = "Building footprints and heights come from nearby OpenStreetMap data. Saver mode limits the number of buildings; the map loads only a local chunk around the aircraft.";
      root.appendChild(note);
    }
  }

  function refreshAirportSelection(){
    const airport=selectedAirport;
    const el=$("airportSelectionDetails");
    if(!airport||!el)return;
    const elevation=Number.isFinite(airport.elevationFt)
      ?Math.round(airport.elevationFt).toLocaleString()+" ft":"elevation unavailable";
    el.replaceChildren();
    const title=document.createElement("strong");
    title.textContent=airport.name+" · "+airport.ident;
    const details=document.createElement("div");
    details.className="muted";
    details.textContent=[airport.municipality,airport.country,elevation,airport.type.replaceAll("_"," ")].filter(Boolean).join(" · ");
    const runways=(runwayIndex.get(airport.ident)||[]).filter(item=>item.lengthFt>0).sort((a,b)=>b.lengthFt-a.lengthFt);
    const runwayInfo=document.createElement("div");
    runwayInfo.className="muted";
    runwayInfo.textContent=runways.length
      ?"Runways: "+runways.slice(0,4).map(item=>item.ident+" · "+Math.round(item.lengthFt).toLocaleString()+" ft · "+item.surface).join(" | ")+(runways.length>4?" · +"+(runways.length-4)+" more":"")
      :"Runway details load when available; airport reference point can still be used.";
    el.append(title,details,runwayInfo);
    airportPanel.hidden=false;
    settingsPanel.hidden=true;
    updateAirportSummary();
  }

  function setSelectedAirportAsRoute(){
    if(!selectedAirport)return;
    if(!selectedDeparture || selectedDeparture.ident===selectedAirport.ident){
      selectedDeparture=selectedAirport;
      selectedDestination=null;
      drawRoute();
      notify("Route origin set to "+selectedAirport.ident+". Select another airport to complete the route.");
      return;
    }
    selectedDestination=selectedAirport;
    drawRoute();
    const route=distanceAndBearing(selectedDeparture,selectedDestination);
    if(miniMap){
      const bounds=new maplibregl.LngLatBounds(
        [selectedDeparture.longitude,selectedDeparture.latitude],
        [selectedDestination.longitude,selectedDestination.latitude]
      );
      miniMap.fitBounds(bounds,{padding:70,maxZoom:7,duration:450});
    }
    notify("Route set: "+selectedDeparture.ident+" → "+selectedDestination.ident+" · "+Math.round(route.km).toLocaleString()+" km.");
  }

  async function teleportToSelectedAirport(){
    if(!selectedAirport)return;
    const airport=selectedAirport;
    await runwayDataReady;
    selectedDeparture=null;
    selectedDestination=null;
    drawRoute();
    spawnAtAirport(airport);
    airportPanel.hidden=true;
    notify("Teleported to "+airport.name+" · "+airport.ident+". Aircraft positioned at the airport.");
  }

  function createAirportPanel(){
    airportPanel.id="flightAirportSelection";
    airportPanel.className="airport-selection-panel";
    airportPanel.hidden=true;
    airportPanel.innerHTML='<div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><span style="color:#68d8ee;font-size:9px;font-weight:900;letter-spacing:.14em">SELECTED AIRPORT</span><button id="closeAirportSelection" type="button">CLOSE</button></div><div id="airportSelectionDetails" class="muted">Select an airport on Radar.</div><div class="actions"><button id="setAirportRoute" type="button">SET ROUTE</button><button id="teleportSelectedAirport" type="button">TELEPORT HERE</button></div><div id="airportRouteSummary" class="muted"></div>';
    document.body.appendChild(airportPanel);
    $("closeAirportSelection").addEventListener("click",()=>{airportPanel.hidden=true;});
    $("setAirportRoute").addEventListener("click",setSelectedAirportAsRoute);
    $("teleportSelectedAirport").addEventListener("click",teleportToSelectedAirport);
  }

  function airportName(feature) {
    const p = feature.properties || {};
    return {
      name: p.n || "Unknown airport",
      ident: p.c || p.i || "—",
      iata: p.i || "",
      country: p.co || "—",
      municipality: p.m || "",
      elevationFt: p.e == null || String(p.e).trim() === "" ? NaN : Number(p.e),
      latitude: Number(feature.geometry.coordinates[1]),
      longitude: Number(feature.geometry.coordinates[0]),
      type: p.t || "airport"
    };
  }

  async function loadRunwayRegister() {
    try {
      const response = await fetch(RUNWAYS_URL, { cache: "force-cache" });
      if (!response.ok) throw new Error("Runway data request failed.");
      const rows = parseCsv(await response.text());
      for (const row of rows) {
        const key = row.airport_ident || "";
        if (!key) continue;
        const length = Number(row.length_ft) || 0;
        const headingText = String(row.le_heading_deg || "").trim();
        let heading = headingText ? Number(headingText) : NaN;
        const lat = Number(row.lat_le_deg || row.le_latitude_deg);
        const lon = Number(row.lon_le_deg || row.le_longitude_deg);
        const highLat = Number(row.he_latitude_deg || row.lat_he_deg);
        const highLon = Number(row.he_longitude_deg || row.lon_he_deg);
        if (!Number.isFinite(heading) && [lat,lon,highLat,highLon].every(Number.isFinite)) {
          const meanLat = radians((lat + highLat) * .5);
          const deltaEast = (highLon - lon) * Math.cos(meanLat);
          const deltaNorth = highLat - lat;
          heading = (Math.atan2(deltaEast, deltaNorth) * 180 / Math.PI + 360) % 360;
        }
        if (!runwayIndex.has(key)) runwayIndex.set(key, []);
        runwayIndex.get(key).push({
          lengthFt: length, heading: Number.isFinite(heading) ? heading : 0,
          headingKnown: Number.isFinite(heading),
          lat: Number.isFinite(lat) ? lat : NaN, lon: Number.isFinite(lon) ? lon : NaN,
          surface: row.surface || "unknown", ident: [row.le_ident, row.he_ident].filter(Boolean).join(" / "),
          widthFt: Number(row.width_ft) || 0,
          elevationFt: firstFiniteNumber(row.le_elevation_ft, row.elevation_ft, row.elevation_ft_msl),
          farElevationFt: firstFiniteNumber(row.he_elevation_ft)
        });
      }
    } catch (error) {
      console.warn("Runway register unavailable; airport starts will use published airport coordinates.", error);
    }
  }

  function spawnAtAirport(airport) {
    const runways = (runwayIndex.get(airport.ident) || []).filter(item => item.lengthFt >= 1000 && item.headingKnown && Number.isFinite(item.lat) && Number.isFinite(item.lon));
    const runway = runways.sort((a, b) => b.lengthFt - a.lengthFt)[0];
    let lat = airport.latitude, lon = airport.longitude, heading = state.heading;
    let description = "No suitable mapped runway was found; positioned at the airport reference point.";
    if (runway) {
      const h = radians(runway.heading);
      const offset = 100;
      lat = runway.lat + Math.cos(h) * offset / 111320;
      lon = runway.lon + Math.sin(h) * offset / (111320 * Math.max(.12, Math.cos(radians(runway.lat))));
      heading = h;
      description = runway.ident + " · " + Math.round(runway.lengthFt).toLocaleString() + " ft · " + runway.surface;
    }
    state.latitude = clamp(lat, -85, 85);
    state.longitude = ((lon + 180) % 360 + 360) % 360 - 180;
    let altitude = Number.isFinite(airport.elevationFt) ? airport.elevationFt * .3048 : NaN;
    if (!Number.isFinite(altitude)) {
      try {
        const terrainHeight = map.queryTerrainElevation([state.longitude, state.latitude], { exaggerated: true });
        if (Number.isFinite(terrainHeight)) altitude = terrainHeight;
      } catch (_) {}
    }
    if (!Number.isFinite(altitude)) {
      altitude = Number(state.groundAltitude) || 0;
      description += " · elevation unavailable; retained current ground elevation as a safe fallback";
    }
    const runwayElevationFt = runway && Number.isFinite(runway.elevationFt) ? runway.elevationFt : airport.elevationFt;
    const elevationM = Number.isFinite(runwayElevationFt) ? runwayElevationFt * .3048 : altitude;
    state.runwaySurface = runway ? {
      latitude: runway.lat, longitude: runway.lon, heading: radians(runway.heading),
      lengthMetres: runway.lengthFt * .3048, widthMetres: Math.max(18, runway.widthFt || 100) * .3048,
      farElevationM: Number.isFinite(runway.farElevationFt) ? runway.farElevationFt * .3048 : elevationM,
      elevationM
    } : null;
    const spawnRunwayHeight=runway
      ?sampleRunwayElevation(state.runwaySurface,Math.sin(radians(runway.heading))*100,Math.cos(radians(runway.heading))*100)
      :NaN;
    state.groundAltitude=Number.isFinite(spawnRunwayHeight)?spawnRunwayHeight:elevationM;
    state.altitude=state.groundAltitude;
    state.wheelGroundAltitudes=[];
    state.lastTerrainSample=-Infinity;
    state.cgAltitude=state.altitude+(Number(state.cgHeight)||1.08);
    state.agl = Math.max(0, state.cgAltitude - state.groundAltitude);
    state.heading = heading;
    state.east = 0; state.up = 0; state.north = 0;
    state.pitch = 0; state.bank = 0;
    state.pitchRate = 0; state.bankRate = 0; state.yawRate = 0;
    state.throttle = 0; state.throttleTarget = 0; state.enginePower = 0;
    state.engineRunning = false; state.parkingBrake = true; state.onGround = true;
    state.verticalSpeed = 0; state.airspeed = 0;
    map.easeTo({ center: [state.longitude, state.latitude], zoom: Math.max(15.5, settings.chaseZoom), bearing: heading * 180 / Math.PI, pitch: 58, duration: 800 });
    state.parts?.group?.rotation.set(0, state.heading, 0);
    map.triggerRepaint();
    notify("Departure set: " + airport.name + " · " + description + ". Aircraft reset stationary on the ground.");
    updateAirportSummary();
  }

  function distanceAndBearing(a, b) {
    const rad = Math.PI / 180;
    const lat1 = a.latitude * rad, lat2 = b.latitude * rad;
    const dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
    const hav = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    const distance = 6371 * 2 * Math.atan2(Math.sqrt(hav), Math.sqrt(1 - hav));
    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    return { km: distance, bearing: (Math.atan2(y, x) / rad + 360) % 360 };
  }

  function updateAirportSummary() {
    const node = $("airportRouteSummary");
    if (!node) return;
    if (!selectedDeparture) { node.textContent = "Choose a departure and destination airport on the map."; return; }
    if (!selectedDestination) { node.textContent = "Departure: " + selectedDeparture.name + ". Select a destination."; return; }
    const result = distanceAndBearing(selectedDeparture, selectedDestination);
    node.textContent = "Route: " + selectedDeparture.ident + " → " + selectedDestination.ident +
      " · " + Math.round(result.km).toLocaleString() + " km · bearing " + Math.round(result.bearing) + "°.";
  }

  function drawRoute() {
    if (!map.isStyleLoaded()) return;
    if (!map.getSource("flight-plan-route")) {
      map.addSource("flight-plan-route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "flight-plan-line", type: "line", source: "flight-plan-route",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": "#ffcf78", "line-width": 2.5, "line-dasharray": [2, 2], "line-opacity": .95 }
      });
      map.addLayer({
        id: "flight-plan-airports", type: "circle", source: "flight-plan-route",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 6,
          "circle-color": ["match", ["get", "role"], "departure", "#6ce6a5", "destination", "#ffd27c", "#ffffff"],
          "circle-stroke-color": "#071722", "circle-stroke-width": 2
        }
      });
    }
    routeLayerReady = true;
    const features = [];
    if (selectedDeparture && selectedDestination) {
      features.push({
        type: "Feature", properties: { role: "route" },
        geometry: { type: "LineString", coordinates: [
          [selectedDeparture.longitude, selectedDeparture.latitude],
          [selectedDestination.longitude, selectedDestination.latitude]
        ] }
      });
    }
    if (selectedDeparture) features.push({
      type: "Feature", properties: { role: "departure" },
      geometry: { type: "Point", coordinates: [selectedDeparture.longitude, selectedDeparture.latitude] }
    });
    if (selectedDestination) features.push({
      type: "Feature", properties: { role: "destination" },
      geometry: { type: "Point", coordinates: [selectedDestination.longitude, selectedDestination.latitude] }
    });
    const routeData = { type: "FeatureCollection", features };
    map.getSource("flight-plan-route")?.setData(routeData);
    if (miniMap?.isStyleLoaded() && !$("miniMapPanel")?.hidden) {
      if (!miniMap.getSource("flight-plan-route-mini")) {
        miniMap.addSource("flight-plan-route-mini", { type: "geojson", data: routeData });
        miniMap.addLayer({
          id: "flight-plan-route-mini-line", type: "line", source: "flight-plan-route-mini",
          filter: ["==", ["geometry-type"], "LineString"],
          paint: { "line-color": "#ffcf78", "line-width": 2.6, "line-dasharray": [2, 2], "line-opacity": .96 }
        });
        miniMap.addLayer({
          id: "flight-plan-route-mini-points", type: "circle", source: "flight-plan-route-mini",
          filter: ["==", ["geometry-type"], "Point"],
          paint: { "circle-radius": 5, "circle-color": ["match", ["get", "role"], "departure", "#6ce6a5", "destination", "#ffd27c", "#ffffff"], "circle-stroke-color": "#071722", "circle-stroke-width": 1.8 }
        });
      } else miniMap.getSource("flight-plan-route-mini")?.setData(routeData);
    }
    updateAirportSummary();
  }

  function selectAirport(airport){
    selectedAirport=airport;
    activeApproachRunway=null;
    refreshAirportSelection();
    refreshApproachRunways();
    if(miniMap){
      miniMap.easeTo({center:[airport.longitude,airport.latitude],zoom:Math.max(6.5,miniMap.getZoom()),duration:420});
    }
  }

  function onMapAirportClick(event,targetMap=map,layerNames=["airport-large-points","airport-medium-points","airport-small-points"]){
    if(!targetMap?.isStyleLoaded())return;
    const layers=layerNames.filter(id=>targetMap.getLayer(id));
    if(!layers.length)return;
    const features=targetMap.queryRenderedFeatures(event.point,{layers});
    if(!features.length)return;
    selectAirport(airportName(features[0]));
  }

  async function loadAirportIndex() {
    if (airportSearchIndex) return airportSearchIndex;
    if (!airportIndexPromise) {
      airportIndexPromise = (async () => {
        try {
          const response = await fetch(AIRPORTS_URL, { cache: "force-cache", signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw new Error("Airport register unavailable ("+response.status+").");
          const rows=parseCsv(await response.text()).filter(row =>
            ["large_airport", "medium_airport", "small_airport"].includes(row.type)
          );
          if(rows.length){
            airportSearchIndex=rows;
            return airportSearchIndex;
          }
          throw new Error("Airport register returned no usable airfields.");
        } catch(error) {
          // Keep radar/search usable when the upstream CSV host is offline,
          // blocked by CORS, or unavailable in a restricted browser session.
          console.warn("Using the built-in airport index fallback.",error);
          airportSearchIndex=AIRPORTS_OFFLINE_FALLBACK;
          return airportSearchIndex;
        }
      })();
    }
    return airportIndexPromise;
  }

  function installMiniMapAirports(){
    const radarMap=miniMap;
    if(!radarMap)return;
    let installing=false;
    const addLayers=async()=>{
      if(radarMap!==miniMap||!radarMap.getContainer()?.isConnected)return;
      if(!radarMap.isStyleLoaded()){
        radarMap.once("idle",addLayers);
        radarMap.once("style.load",addLayers);
        return;
      }
      const layerIds=[
        "flight-mini-airport-large","flight-mini-airport-medium","flight-mini-airport-small",
        "flight-mini-airport-large-labels","flight-mini-airport-medium-labels","flight-mini-airport-small-labels"
      ];
      if(layerIds.every(id=>radarMap.getLayer(id))||installing)return;
      installing=true;
      try{
        const rows=await loadAirportIndex();
        if(radarMap!==miniMap||!radarMap.getContainer()?.isConnected)return;
        // setProjection() can reload style data while the airport CSV is being
        // fetched. Wait for the next idle/style.load event before adding layers.
        if(!radarMap.isStyleLoaded()){
          installing=false;
          radarMap.once("idle",addLayers);
          radarMap.once("style.load",addLayers);
          return;
        }
        const features=[];
        for(const row of rows){
          const lat=Number(row.latitude_deg),lon=Number(row.longitude_deg);
          if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85.0511||Math.abs(lon)>180)continue;
          features.push({
            type:"Feature",
            properties:{n:row.name||"",c:row.ident||"",i:row.iata_code||"",e:row.elevation_ft||"",co:row.iso_country||"",m:row.municipality||"",t:row.type||"small_airport"},
            geometry:{type:"Point",coordinates:[lon,lat]}
          });
        }
        if(!radarMap.getSource("flight-mini-airports")){
          radarMap.addSource("flight-mini-airports",{type:"geojson",data:{type:"FeatureCollection",features}});
        }
        const specs=[
          {type:"large_airport",id:"flight-mini-airport-large",label:"flight-mini-airport-large-labels",zoom:1.5,color:"#f2c875",radius:4},
          {type:"medium_airport",id:"flight-mini-airport-medium",label:"flight-mini-airport-medium-labels",zoom:4.2,color:"#72d4e8",radius:3.3},
          {type:"small_airport",id:"flight-mini-airport-small",label:"flight-mini-airport-small-labels",zoom:7.2,color:"#c6d3da",radius:2.7}
        ];
        for(const spec of specs){
          if(!radarMap.getLayer(spec.id)){
            radarMap.addLayer({
              id:spec.id,type:"circle",source:"flight-mini-airports",minzoom:spec.zoom,
              filter:["==",["get","t"],spec.type],
              paint:{"circle-radius":["interpolate",["linear"],["zoom"],spec.zoom,spec.radius*.75,spec.zoom+4,spec.radius*1.25],
                "circle-color":spec.color,"circle-stroke-color":"#07131b","circle-stroke-width":1.15,"circle-opacity":.98}
            });
          }
          if(!radarMap.getLayer(spec.label)){
            const labelLayer={
              id:spec.label,type:"symbol",source:"flight-mini-airports",minzoom:spec.zoom,
              filter:["==",["get","t"],spec.type],
              layout:{
                "text-field":["concat",["get","n"]," · ",["get","c"]],
                "text-size":["interpolate",["linear"],["zoom"],spec.zoom,8,spec.zoom+3,10,spec.zoom+6,12],
                "text-anchor":"top","text-offset":[0,1],"text-max-width":13,
                "text-allow-overlap":false,"text-ignore-placement":false,
                "symbol-sort-key":["match",["get","t"],"large_airport",0,"medium_airport",1,2]
              },
              paint:{"text-color":"#e8f0f4","text-halo-color":"#07131b","text-halo-width":1.25,"text-opacity":.96}
            };
            // Avoid a font-stack mismatch with externally hosted glyphs on
            // the small radar style; MapLibre's default glyph font is enough.
            radarMap.addLayer(labelLayer);
          }
        }
        const selectableLayers=[...specs.map(spec=>spec.id),...specs.map(spec=>spec.label)];
        radarMap.on("click",event=>onMapAirportClick(event,radarMap,selectableLayers));
        for(const id of selectableLayers){
          radarMap.on("mouseenter",id,()=>{radarMap.getCanvas().style.cursor="pointer";});
          radarMap.on("mouseleave",id,()=>{radarMap.getCanvas().style.cursor="";});
        }
        drawRoute();
        const results=$("airportRadarResults");
        if(results)results.textContent="Airport labels loaded. Zoom in to reveal smaller airfields; select any marker or name for route/teleport actions.";
      }catch(error){
        console.warn("World radar airport labels could not be loaded.",error);
        const results=$("airportRadarResults");
        if(results)results.textContent="Airport labels unavailable: "+(error?.message||"data request failed");
        notify("Airport labels are temporarily unavailable. Try the airport search again.");
      }finally{
        installing=false;
      }
    };
    if(radarMap.isStyleLoaded())void addLayers();
    else{
      radarMap.once("load",addLayers);
      radarMap.once("idle",addLayers);
      radarMap.once("style.load",addLayers);
    }
  }

  function installMapInteractions() {
    map.on("click", onMapAirportClick);
    map.on("load", () => {
      try { if (map.getLayer("flight-plan-line")) routeLayerReady = true; } catch (_) {}
    });
    installMiniMapAirports();
  }

  function createOverlay() {
    overlay = document.createElement("canvas");
    overlay.className = "flight-3d-view";
    overlay.setAttribute("aria-label", "Interactive 3D aircraft camera");
    map.getContainer().appendChild(overlay);
    try {
      renderer = new THREE.WebGLRenderer({ canvas: overlay, alpha: true, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
      state.externalCameraRenderer = true;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, .85));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      camera = new THREE.PerspectiveCamera(settings.cameraFov, window.innerWidth / window.innerHeight, .04, 16000);
      overlay.addEventListener("webglcontextlost", event => {
        event.preventDefault();
        state.externalCameraRenderer = false;
        renderer?.dispose();
        renderer = null;
        overlay?.classList.remove("active");
        state.cameraMode = "chase";
        notify("The 3D camera context was lost; returned to the map-integrated aircraft view.");
      });
      window.addEventListener("resize", resizeOverlay);
      overlay.addEventListener("pointerdown", onPointerDown);
      overlay.addEventListener("pointermove", onPointerMove);
      overlay.addEventListener("pointerup", onPointerUp);
      overlay.addEventListener("pointercancel", onPointerUp);
      overlay.addEventListener("wheel", onOverlayWheel, { passive: false });
      overlay.addEventListener("contextmenu", event => event.preventDefault());
    } catch (error) {
      console.warn("Dedicated aircraft camera unavailable; falling back to MapLibre 3D aircraft rendering.", error);
      state.externalCameraRenderer = false;
      renderer?.dispose();
      renderer = null;
      overlay.remove();
      overlay = null;
      notify("Using the map-integrated 3D aircraft view on this device.");
    }
  }

  function resizeOverlay() {
    if (!renderer || !camera) return;
    const width = Math.max(1, window.innerWidth), height = Math.max(1, window.innerHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function ensureCockpit() {
    const group = state.parts?.group;
    if (!group || group === activeGroup) return;
    if (cockpitRig?.group) activeGroup?.remove(cockpitRig.group);
    activeGroup = group;
    cockpitRig = state.aircraftType === "cessna152" ? make3DCockpit(group) : null;
    if (diagnosticsEnabled) state.cockpitRigReady = Boolean(cockpitRig?.group);
    if (state.cameraMode === "cockpit" && !cockpitRig) setCameraMode("chase");
  }

  function localToWorld(group, x, y, z) {
    return group.localToWorld(new THREE.Vector3(x, y, z));
  }

  let mapOrbitDrag = null;
  function installMapOrbitControls() {
    const canvas=map.getCanvas();
    canvas.addEventListener("pointerdown",event=>{
      if(!["orbit","free"].includes(state.cameraMode)||event.button!==0)return;
      mapOrbitDrag={
        pointerId:event.pointerId,x:event.clientX,y:event.clientY,
        bearing:Number(state.cameraOrbitBearing)||0,
        pitch:clamp(Number(state.cameraOrbitPitch)||60,5,82)
      };
      canvas.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });
    canvas.addEventListener("pointermove",event=>{
      if(!mapOrbitDrag||event.pointerId!==mapOrbitDrag.pointerId)return;
      const dx=event.clientX-mapOrbitDrag.x;
      const dy=event.clientY-mapOrbitDrag.y;
      state.cameraOrbitBearing=((mapOrbitDrag.bearing+dx*.42)%360+360)%360;
      state.cameraOrbitPitch=clamp(mapOrbitDrag.pitch-dy*.16,5,82);
    });
    const release=event=>{
      if(mapOrbitDrag&&(!event||event.pointerId===mapOrbitDrag.pointerId))mapOrbitDrag=null;
    };
    canvas.addEventListener("pointerup",release);
    canvas.addEventListener("pointercancel",release);
    canvas.addEventListener("lostpointercapture",release);
    canvas.addEventListener("wheel",event=>{
      if(!["orbit","free"].includes(state.cameraMode))return;
      event.preventDefault();
      state.cameraZoom=clamp(state.cameraZoom+(event.deltaY>0?-.35:.35),15.5,map.getMaxZoom());
    },{passive:false});
  }

  function updateCameraForMode(group) {
    const mode = state.cameraMode;
    if (mode === "orbit") return;
    if (mode !== lastRenderedCameraMode) {
      // Initialise a new camera mode at its own eye point instead of blending
      // from the prior mode; damping then applies to motion within this mode.
      cameraDamping.initialized = false;
      cameraDampingTime = performance.now();
      lastRenderedCameraMode = mode;
    }
    const fov = clamp(Number(settings.cameraFov) || 70, 48, 100);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    let position = [0, 3, -12], target = [0, 1, 0], up = [0, 1, 0];
    if (mode === "cockpit") {
      const yaw = radians(clamp((Number(state.cameraLookYaw)||0)+(Number(state.cameraLookX)||0),-180,180));
      const pitch = radians(clamp((Number(state.cameraLookPitch)||0)+(Number(state.cameraLookY)||0),-75,65));
      const eyeZ=1.05+(Number(state.cameraLookZ)||0)*.18;
      const lookDistance=5;
      position = [0, 1.54, eyeZ];
      target = [
        Math.sin(yaw) * Math.cos(pitch) * lookDistance,
        1.54 + Math.sin(pitch) * lookDistance,
        eyeZ + Math.cos(yaw) * Math.cos(pitch) * lookDistance
      ];
    } else if (mode === "close") { position = [0, 2.4, -9]; target = [0, 1.15, 0]; }
    else if (mode === "far") { position = [0, 5.2, -22]; target = [0, 1.0, 0]; }
    else if (mode === "leftWing") { position = [-5.1, 1.7, -.6]; target = [0, 1.25, 0]; }
    else if (mode === "rightWing") { position = [5.1, 1.7, -.6]; target = [0, 1.25, 0]; }
    else if (mode === "tail") { position = [0, 1.65, -6.7]; target = [0, 1.1, 0]; }
    else if (mode === "nose") { position = [0, 1.2, 5.7]; target = [0, 1.1, 0]; }
    else if (mode === "overhead") { position = [0, 14, .1]; target = [0, .1, 0]; up = [0, 0, -1]; }
    else if (mode === "orbit" || mode === "free") {
      const yaw = orbitYaw, pitch = clamp(orbitPitch, -.55, 1.05), distance = clamp(orbitDistance, 7, 45);
      position = [Math.sin(yaw) * Math.cos(pitch) * distance, 1.4 + Math.sin(pitch) * distance, -Math.cos(yaw) * Math.cos(pitch) * distance];
      target = [0, .9, 0];
    }
    tmpPosition.copy(localToWorld(group, position[0], position[1], position[2]));
    tmpTarget.copy(localToWorld(group, target[0], target[1], target[2]));
    state.renderedCameraMode = mode;
    state.cameraWorldPosition = { x: tmpPosition.x, y: tmpPosition.y, z: tmpPosition.z };
    state.cameraWorldTarget = { x: tmpTarget.x, y: tmpTarget.y, z: tmpTarget.z };
    const now = performance.now();
    const deltaSeconds = Math.max(0, Math.min(.1, (now - cameraDampingTime) / 1000));
    cameraDampingTime = now;
    const pose = dampCameraPose(
      cameraDamping,
      { x: tmpPosition.x, y: tmpPosition.y, z: tmpPosition.z },
      { x: tmpTarget.x, y: tmpTarget.y, z: tmpTarget.z },
      deltaSeconds,
      { positionTimeConstant: .16, targetTimeConstant: .11 }
    );
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    smoothedLookTarget.set(pose.target.x, pose.target.y, pose.target.z);
    tmpUp.set(up[0], up[1], up[2]).applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion())).normalize();
    camera.up.copy(tmpUp);
    camera.lookAt(smoothedLookTarget);
    camera.updateMatrixWorld(true);
  }

  function setPointerRay(event) {
    const rect = overlay.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  function findAction(object) {
    let node = object;
    while (node) {
      if (node.userData && node.userData.action) return node.userData.action;
      node = node.parent;
    }
    return null;
  }

  function hitAction(event) {
    if (!cockpitRig) return null;
    setPointerRay(event);
    const hits = raycaster.intersectObjects(cockpitRig.interactables, true);
    return hits.length ? findAction(hits[0].object) : null;
  }

  function toggleEngineFromCockpit() {
    state.batteryOn = true; state.masterOn = true; state.fuelValve = true; state.magnetos = 2;
    state.engineRunning = true; state.starter = false;
    notify("Starter engaged · Cessna engine running.");
  }

  function actOnCockpitControl(action) {
    if (action === "starter") toggleEngineFromCockpit();
    else if (action === "magnetos") state.magnetos = state.magnetos ? 0 : 2;
    else if (action === "parkingBrake") state.parkingBrake = !state.parkingBrake;
    else if (action === "flaps") state.flaps = state.flaps >= .5 ? 0 : 1;
    else if (action === "throttle") state.throttleTarget = clamp(state.throttleTarget + .08, 0, 1);
    else if (action === "mixture") state.mixture = clamp(state.mixture + .08, 0, 1);
    else if (action === "doorOpen") state.doorOpen = !state.doorOpen;
    else if (action in state && typeof state[action] === "boolean") state[action] = !state[action];
    const engineReady = state.batteryOn && state.masterOn && state.fuelValve && state.magnetos > 0;
    if (!engineReady) { state.engineRunning = false; state.enginePower = 0; }
    if ($("cockpitThrottle") && document.activeElement !== $("cockpitThrottle")) $("cockpitThrottle").value = String(Math.round(state.throttle * 100));
    if ($("mixtureSlider")) $("mixtureSlider").value = String(Math.round(state.mixture * 100));
    notify("Cockpit control updated: " + action.replace(/[A-Z]/g, letter => " " + letter).toUpperCase() + ".");
  }

  function onPointerDown(event) {
    if (state.cameraMode === "cockpit") {
      dragAction = hitAction(event);
      lookDragging = !dragAction;
    } else {
      dragAction = null;
      lookDragging = state.cameraMode === "orbit" || state.cameraMode === "free";
    }
    dragStart = {
      x: event.clientX, y: event.clientY,
      yaw: state.cameraLookYaw || 0, pitch: state.cameraLookPitch || 0,
      orbitYaw, orbitPitch, throttle: state.throttleTarget, mixture: state.mixture,
      yokeRoll: state.yokeRoll, yokePitch: state.yokePitch
    };
    overlay.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event) {
    if (!dragStart) return;
    const dx = event.clientX - dragStart.x, dy = event.clientY - dragStart.y;
    const sensitivity = Number(settings.lookSensitivity) || .12;
    if (dragAction === "throttle") {
      state.throttleTarget = clamp(dragStart.throttle - dy / 150, 0, 1);
      state.throttle = state.throttleTarget;
    } else if (dragAction === "mixture") {
      state.mixture = clamp(dragStart.mixture - dy / 150, 0, 1);
    } else if (dragAction === "yoke") {
      state.yokeRoll = clamp(dragStart.yokeRoll + dx / 120, -1, 1);
      state.yokePitch = clamp(dragStart.yokePitch - dy / 120, -1, 1);
    } else if (lookDragging && state.cameraMode === "cockpit") {
      state.cameraLookYaw = clamp(dragStart.yaw + dx * sensitivity, -Number(settings.lookLimit), Number(settings.lookLimit));
      state.cameraLookPitch = clamp(dragStart.pitch - dy * sensitivity * .65, -Number(settings.lookLimit) * .65, Number(settings.lookLimit) * .65);
    } else if (lookDragging) {
      orbitYaw = dragStart.orbitYaw + dx * .006;
      orbitPitch = clamp(dragStart.orbitPitch - dy * .006, -.55, 1.05);
    }
  }

  function onPointerUp(event) {
    if (!dragStart) return;
    const moved = Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y);
    if (dragAction && moved < 7) actOnCockpitControl(dragAction);
    // A yoke is a spring-centred control. Do not leave a permanent elevator
    // or aileron command latched after the player releases the pointer.
    if (dragAction === "yoke") {
      state.yokeRoll = 0;
      state.yokePitch = 0;
    }
    dragStart = null; dragAction = null; lookDragging = false;
  }

  function onOverlayWheel(event) {
    if (state.cameraMode !== "orbit" && state.cameraMode !== "free" && state.cameraMode !== "cockpit") return;
    event.preventDefault();
    if (state.cameraMode === "cockpit") {
      settings.cameraFov = clamp(Number(settings.cameraFov) + (event.deltaY > 0 ? -2 : 2), 48, 100);
      camera.fov = settings.cameraFov; camera.updateProjectionMatrix(); saveSettings();
    } else {
      orbitDistance = clamp(orbitDistance + event.deltaY * .018, 7, 45);
    }
  }

  function updateCockpit() {
    if (!cockpitRig || !state.parts?.group) return;
    cockpitRig.yoke.rotation.z = -(state.rollInput || 0) * .48;
    cockpitRig.yoke.rotation.x = (state.pitchInput || 0) * .24;
    for (const item of cockpitRig.pedals || []) item.pivot.rotation.x = (state.yawInput || 0) * item.side * .22;
    for (const item of cockpitRig.doorPivots || []) item.pivot.rotation.y = state.doorOpen ? -item.side * .92 : 0;
    cockpitRig.throttleLever.rotation.z = (state.throttleTarget - .5) * .8;
    cockpitRig.mixtureLever.rotation.z = (state.mixture - .5) * .8;
    cockpitRig.flapLever.rotation.z = (state.flaps - .5) * .7;
    const agl = Math.max(0, state.altitude - state.groundAltitude);
    const values = [
      state.airspeed * 1.943844,
      (state.cgAltitude || state.altitude) * 3.28084,
      state.verticalSpeed * 196.85,
      (state.heading * 180 / Math.PI + 360) % 360,
      state.rpm,
      state.fuelRemaining == null ? 100 : state.fuelRemaining,
      state.angleOfAttack * 180 / Math.PI,
      (state.groundSpeed || 0) * 1.943844,
      (state.yawRate || 0) * 180 / Math.PI,
      state.pitch * 180 / Math.PI
    ];
    cockpitRig.instruments.forEach((item, index) => {
      const fraction = clamp((values[index] - item.min) / Math.max(1, item.max - item.min), 0, 1);
      item.needle.rotation.z = -(Math.PI * .78) + fraction * Math.PI * 1.56;
    });
  }

  function renderLoop(){
    animationFrame=0;
    if(disposed||state.cameraMode!=="cockpit"||!renderer||!state.scene||!state.parts?.group)return;
    animationFrame=requestAnimationFrame(renderLoop);
    // Keep the DOM cockpit state in sync with the active 3D renderer. This is
    // also the single place that guarantees the cockpit overlay is visible
    // whenever its render loop is actually producing frames.
    document.body.classList.add("cockpit-active");
    overlay?.classList.add("active");
    ensureCockpit();
    if(state.cameraMode!=="cockpit"||!renderer||!state.parts?.group)return;
    if(diagnosticsEnabled)state.cockpitRendererReady=Boolean(renderer&&camera);
    const group=state.parts.group;
    if(!state.externalCameraRenderer||!cockpitRig)return;
    overlay?.classList.add("active");
    updateCameraForMode(group);
    updateCockpit();
    const originalVisibility=group.children.map(child=>[child,child.visible]);
    group.visible=true;
    for(const child of group.children)child.visible=child===cockpitRig.group;
    renderer.clear();
    renderer.render(state.scene,camera);
    if(diagnosticsEnabled){
      state.cockpitRenderCount=(state.cockpitRenderCount||0)+1;
      state.cockpitRigReady=Boolean(cockpitRig?.group);
    }
    for(const [child,visible] of originalVisibility)child.visible=visible;
    group.visible=false;
  }

  function setupMapExpansion() {
    const head = $("miniMapPanel")?.querySelector(".mini-map-actions");
    if (!head || $("expandMiniMap")) return;
    const button = document.createElement("button");
    button.id = "expandMiniMap"; button.type = "button"; button.textContent = "EXPAND";
    button.title = "Expand the world map";
    button.addEventListener("click", () => {
      const panel = $("miniMapPanel");
      if (!panel) return;
      panel.classList.toggle("expanded");
      button.textContent = panel.classList.contains("expanded") ? "RESTORE" : "EXPAND";
      requestAnimationFrame(() => {
        const mapNode = $("miniMapWorld");
        if (mapNode) mapNode.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new Event("resize"));
      });
    });
    head.insertBefore(button, head.firstChild);
  }

  function setupAirportSearch(){
    const search=$("airportRadarSearch");
    const root=$("airportRadarResults");
    if(!search||!root||search.dataset.bound==="1")return;
    search.dataset.bound="1";
    let debounce=0;
    const renderMatches=async()=>{
      const query=search.value.trim().toLowerCase();
      if(query.length<2){root.textContent="Type at least two characters to search airports worldwide.";return;}
      root.textContent="Searching airport register…";
      try{
        const rows=await loadAirportIndex();
        const matches=rows.filter(row=>[row.name,row.ident,row.iata_code,row.municipality,row.iso_country].join(" ").toLowerCase().includes(query)).slice(0,12);
        root.replaceChildren();
        if(!matches.length){root.textContent="No matching airports found.";return;}
        for(const row of matches){
          const button=document.createElement("button");
          button.type="button";button.className="radar-result";
          const preview=document.createElement("span");preview.className="radar-result-preview";preview.textContent="✈";
          const copy=document.createElement("span");copy.className="radar-result-copy";
          const title=document.createElement("strong");title.textContent=row.name||"Unknown airport";
          const detail=document.createElement("small");detail.textContent=[row.municipality,row.iso_country,row.type?.replaceAll("_"," ")].filter(Boolean).join(" · ");
          copy.append(title,detail);
          const code=document.createElement("span");code.className="radar-result-code";code.textContent=row.ident||row.iata_code||"—";
          button.append(preview,copy,code);
          button.addEventListener("click",()=>{
            selectAirport({name:row.name||"Unknown airport",ident:row.ident||row.iata_code||"—",iata:row.iata_code||"",
              country:row.iso_country||"",municipality:row.municipality||"",
              elevationFt:row.elevation_ft==null||String(row.elevation_ft).trim()===""?NaN:Number(row.elevation_ft),
              latitude:Number(row.latitude_deg),longitude:Number(row.longitude_deg),type:row.type||"airport"});
          });
          root.appendChild(button);
        }
      }catch(error){root.textContent="Airport search unavailable. Check the connection and try again.";}
    };
    search.addEventListener("input",()=>{
      clearTimeout(debounce);
      debounce=setTimeout(renderMatches,180);
    });
    search.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();renderMatches();}});
  }

  window.addEventListener("flight-radar-ready",event=>{
    miniMap=event.detail||simulator.getMiniMap?.()||null;
    installMiniMapAirports();
    drawRoute();
  });
  window.addEventListener("flight-radar-closed",()=>{
    // The runtime keeps its lazily-created map alive but hidden for fast reopen.
    miniMap=simulator.getMiniMap?.()||miniMap;
  });
  addPanelStyles();
  buildSettingsPanel();
  createAirportPanel();
  setupMapExpansion();
  setupAirportSearch();
  installMapInteractions();
  installMapOrbitControls();
  setupAirOpsPanel();
  runwayDataReady = loadRunwayRegister();
  applySettings();

  const existingCameraSelect = $("cameraSelect");
  existingCameraSelect?.addEventListener("change", event => setCameraMode(event.target.value));

  const cameraAxisDefinitions=[
    {key:"cameraLookX",input:"cameraLookX",output:"cameraLookXValue",min:-180,max:180,step:1,unit:"°",digits:0},
    {key:"cameraLookY",input:"cameraLookY",output:"cameraLookYValue",min:-65,max:20,step:1,unit:"°",digits:0},
    {key:"cameraLookZ",input:"cameraLookZ",output:"cameraLookZValue",min:-10,max:3,step:.5,unit:"",digits:1}
  ];
  function syncCameraAxisControls(){
    for(const axis of cameraAxisDefinitions){
      const input=$(axis.input),output=$(axis.output);
      if(!input)continue;
      const value=clamp(Number(state[axis.key]??0),axis.min,axis.max);
      input.value=String(value);
      if(output)output.textContent=value.toFixed(axis.digits)+axis.unit;
    }
  }
  for(const axis of cameraAxisDefinitions){
    const input=$(axis.input);
    input?.addEventListener("input",()=>{
      const value=clamp(Number(input.value),axis.min,axis.max);
      state[axis.key]=value;
      settings[axis.key]=value;
      const output=$(axis.output);
      if(output)output.textContent=value.toFixed(axis.digits)+axis.unit;
      saveSettings();
      // Apply immediately instead of waiting for a flight-physics tick; the
      // controls must still work while parked with the simulation paused.
      simulator.updateCamera?.();
      map.triggerRepaint();
    });
  }
  syncCameraAxisControls();
  $("cameraAxisReset")?.addEventListener("click",()=>{
    state.cameraLookX=0;state.cameraLookY=0;state.cameraLookZ=-2;
    state.cameraOrbitBearing=0;state.cameraOrbitPitch=60;
    state.cameraZoom=clamp(Number(settings.chaseZoom)||defaults.chaseZoom,8.5,map.getMaxZoom());
    settings.cameraLookX=0;settings.cameraLookY=0;settings.cameraLookZ=-2;
    settings.cameraMode=state.cameraMode;
    syncCameraAxisControls();
    saveSettings();
    simulator.updateCamera?.();
    map.triggerRepaint();
    notify("Camera view reset · use X to look around, Y to tilt and Z to change distance.");
  });
  $("cockpitToggle")?.addEventListener("click", () => {
    setCameraMode(state.cameraMode === "cockpit" ? "chase" : "cockpit");
    if (existingCameraSelect) existingCameraSelect.value = state.cameraMode;
  });

  const initialMode = settings.cameraMode;
  setCameraMode(initialMode, false);
  if (existingCameraSelect) existingCameraSelect.value = initialMode;

  return {
    setCameraMode,
    openSettings: () => { settingsPanel.hidden = false; },
    dispose: () => {
      disposed = true;
      if (airOpsInterval) window.clearInterval(airOpsInterval);
      map.off("style.load", onAirOpsStyleLoad);
      stopCockpitRenderLoop();
      disposeCockpitRenderer();
      settingsPanel.remove();
      airportPanel.remove();
      opsPanel.remove();
      opsTab.remove();
      opsStyle.remove();
    }
  };
}
