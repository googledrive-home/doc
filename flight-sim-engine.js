import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";

const AIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv";
const RUNWAYS_URL = "https://davidmegginson.github.io/ourairports-data/runways.csv";
const AIRPORT_TYPES = new Set(["large_airport", "medium_airport", "small_airport", "seaplane_base", "heliport"]);
const $ = id => document.getElementById(id);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const radians = degrees => degrees * Math.PI / 180;
const degrees = radiansValue => radiansValue * 180 / Math.PI;
const KNOTS_PER_MPS = 1.943844;
const NM_METRES = 1852;

let renderer;
let worldScene;
let worldCamera;
let miniGlobeCamera;
let globeGroup;
let globeMesh;
let airportPointCloud;
let airportScene;
let airportCamera;
let airportRoot;
let aircraft;
let aircraftPropeller;
let airportMode = false;
let airports = [];
let runwaysByAirport = new Map();
let selectedAirport = null;
let selectedRunway = null;
let airportResults = [];
let lastFrameTime = 0;
let raycaster = new THREE.Raycaster();
let pointerStart = null;
let pointerMoved = false;
let cameraMode = "chase";
let cameraOrbitYaw = 0.6;
let cameraOrbitPitch = 0.28;
let cameraDistance = 27;
let freeWalkOffset = new THREE.Vector3(7, 2.2, 7);
let runwayLengthM = 1800;
let runwayWidthM = 30;
let runwayHeading = 0;
let planeState = null;
let aircraftClock = 0;
let currentAoa = 0;
let currentStall = false;
let controlInputs = { pitch: 0, roll: 0, rudder: 0, brake: true };
const pressedKeys = new Set();
const tempForward = new THREE.Vector3();
const tempUp = new THREE.Vector3();
const tempLift = new THREE.Vector3();
const tempVelocityDir = new THREE.Vector3();
const tempQuaternion = new THREE.Quaternion();
const tempWorldPosition = new THREE.Vector3();
const tempWorldTarget = new THREE.Vector3();

const CONTINENTS = [
  [[-168,70],[-155,60],[-145,58],[-136,53],[-130,48],[-124,42],[-117,33],[-108,27],[-98,20],[-91,18],[-84,10],[-81,8],[-78,17],[-80,25],[-75,35],[-67,44],[-60,52],[-65,60],[-79,66],[-98,72],[-120,75],[-145,73]],
  [[-81,12],[-72,10],[-65,5],[-59,-5],[-53,-12],[-48,-22],[-50,-30],[-55,-39],[-64,-50],[-72,-55],[-76,-42],[-78,-25],[-81,-8]],
  [[-11,72],[2,70],[20,67],[35,60],[47,54],[39,47],[28,43],[17,37],[6,36],[-2,43],[-10,50],[-13,60]],
  [[-17,36],[-5,37],[11,34],[25,30],[35,22],[43,10],[49,-1],[42,-14],[34,-26],[22,-35],[12,-34],[2,-25],[-7,-10],[-14,5]],
  [[30,72],[50,70],[70,76],[92,73],[115,68],[137,58],[154,52],[168,60],[178,50],[160,43],[145,40],[133,33],[122,22],[111,9],[100,5],[90,20],[79,8],[68,22],[56,25],[45,35],[35,48]],
  [[112,-11],[128,-11],[143,-15],[153,-25],[147,-39],[135,-43],[119,-35],[113,-24]],
  [[-52,82],[-35,78],[-22,70],[-30,60],[-44,58],[-55,64]],
  [[47,-13],[50,-16],[49,-25],[45,-25],[43,-17]],
  [[-180,-72],[-120,-76],[-60,-74],[0,-77],[65,-74],[120,-76],[180,-72],[180,-88],[-180,-88]]
];

function setStatus(message, error = false) {
  const node = $("statusLine");
  node.textContent = message;
  node.style.color = error ? "#ffb5a8" : "#aac0ce";
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

function parseCsv(text, onRow) {
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field.length === 0) {
      quoted = true;
    } else if (ch === ",") {
      row.push(field); field = "";
    } else if (ch === "\n" || ch === "\r") {
      row.push(field); field = "";
      if (row.some(value => value.length)) onRow(row);
      row = [];
      if (ch === "\r" && text[i + 1] === "\n") i++;
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) { row.push(field); onRow(row); }
}

function parseNumber(value, fallback = 0) {
  if (value == null || String(value).trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function airportCode(airport) {
  return airport.icao || airport.ident || airport.iata || "—";
}

function airportRank(airport) {
  const ranks = { large_airport: 0, medium_airport: 1, small_airport: 2, seaplane_base: 3, heliport: 4 };
  return ranks[airport.type] ?? 5;
}

async function loadAirportData() {
  setStatus("Loading worldwide airport and runway registers…");
  const [airportResult, runwayResult] = await Promise.allSettled([
    fetch(AIRPORTS_URL, { cache: "force-cache" }).then(response => {
      if (!response.ok) throw new Error("Airport register request failed (" + response.status + ")");
      return response.text();
    }),
    fetch(RUNWAYS_URL, { cache: "force-cache" }).then(response => {
      if (!response.ok) throw new Error("Runway register request failed (" + response.status + ")");
      return response.text();
    })
  ]);

  if (airportResult.status === "rejected") {
    setStatus("The worldwide airport register could not be loaded. The 3D globe still works; check your connection.", true);
    return;
  }

  let headers = null;
  parseCsv(airportResult.value, row => {
    if (!headers) {
      headers = Object.fromEntries(row.map((value, index) => [value.replace(/^\uFEFF/, ""), index]));
      return;
    }
    const get = key => row[headers[key]] || "";
    const type = get("type");
    if (!AIRPORT_TYPES.has(type)) return;
    const lat = parseNumber(get("latitude_deg"), NaN);
    const lon = parseNumber(get("longitude_deg"), NaN);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const airport = {
      ident: get("ident"),
      icao: get("icao_code"),
      iata: get("iata_code"),
      name: get("name") || "Unnamed airfield",
      municipality: get("municipality"),
      country: get("iso_country"),
      region: get("iso_region"),
      type,
      scheduled: get("scheduled_service") === "yes",
      latitude: lat,
      longitude: lon,
      elevationFt: get("elevation_ft"),
      continent: get("continent")
    };
    airports.push(airport);
  });

  if (runwayResult.status === "fulfilled") {
    let runwayHeaders = null;
    parseCsv(runwayResult.value, row => {
      if (!runwayHeaders) {
        runwayHeaders = Object.fromEntries(row.map((value, index) => [value.replace(/^\uFEFF/, ""), index]));
        return;
      }
      const get = key => row[runwayHeaders[key]] || "";
      if (get("closed") === "1") return;
      const ident = get("airport_ident");
      if (!ident) return;
      const runway = {
        airportIdent: ident,
        leIdent: get("le_ident"),
        heIdent: get("he_ident"),
        lengthFt: parseNumber(get("length_ft"), 0),
        widthFt: parseNumber(get("width_ft"), 0),
        surface: get("surface") || "Unknown",
        lighted: get("lighted") === "1",
        leHeading: parseNumber(get("le_heading_deg"), NaN),
        heHeading: parseNumber(get("he_heading_deg"), NaN)
      };
      if (!runwaysByAirport.has(ident)) runwaysByAirport.set(ident, []);
      runwaysByAirport.get(ident).push(runway);
    });
  }

  airports.sort((a, b) => airportRank(a) - airportRank(b) || Number(b.scheduled) - Number(a.scheduled) || a.name.localeCompare(b.name));
  addAirportMarkersToGlobe();
  const defaultAirport = airports.find(item => item.ident === "EGPD")
    || airports.find(item => item.ident === "EGPH")
    || airports.find(item => item.type === "large_airport");
  if (defaultAirport) {
    selectAirport(defaultAirport);
    setAirportMode(true);
  }
  populateAirportResults("");
  $("enterAirportButton").disabled = !selectedAirport;
  $("airportButton").disabled = !selectedAirport;
  if (selectedAirport) setStatus("Started on the ground at " + selectedAirport.name + ". The 3D Earth minimap is in the top-right; expand it to choose another airport.");
  else setStatus("World ready · " + airports.length.toLocaleString() + " listed active airports and landing facilities. Select one to enter its 3D environment.");
}

function buildWorldTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  const ocean = ctx.createLinearGradient(0, 0, 0, canvas.height);
  ocean.addColorStop(0, "#123b57");
  ocean.addColorStop(0.48, "#1d6483");
  ocean.addColorStop(1, "#092d4a");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const x = lon => (lon + 180) / 360 * canvas.width;
  const y = lat => (90 - lat) / 180 * canvas.height;
  const landGradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  landGradient.addColorStop(0, "#829d7b");
  landGradient.addColorStop(0.36, "#496c5a");
  landGradient.addColorStop(0.7, "#9b976b");
  landGradient.addColorStop(1, "#5f8268");
  ctx.fillStyle = landGradient;
  ctx.strokeStyle = "#d0d3a455";
  ctx.lineWidth = 2;
  for (const polygon of CONTINENTS) {
    ctx.beginPath();
    polygon.forEach(([lon, lat], index) => {
      if (index === 0) ctx.moveTo(x(lon), y(lat));
      else ctx.lineTo(x(lon), y(lat));
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.strokeStyle = "#c7ecf22a";
  ctx.lineWidth = 1.2;
  for (let lon = -180; lon <= 180; lon += 15) {
    ctx.beginPath(); ctx.moveTo(x(lon), 0); ctx.lineTo(x(lon), canvas.height); ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    ctx.beginPath(); ctx.moveTo(0, y(lat)); ctx.lineTo(canvas.width, y(lat)); ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function initWorldScene() {
  worldScene = new THREE.Scene();
  worldScene.background = new THREE.Color(0x061521);
  worldCamera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  worldCamera.position.set(0, 0.25, 9.3);
  miniGlobeCamera = new THREE.PerspectiveCamera(42, 1.8, 0.1, 100);
  miniGlobeCamera.position.copy(worldCamera.position);

  worldScene.add(new THREE.HemisphereLight(0xbce7ff, 0x132d3a, 1.65));
  const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.15);
  keyLight.position.set(-5, 6, 7);
  worldScene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x55bde6, 1.2);
  fillLight.position.set(6, -2, -5);
  worldScene.add(fillLight);

  globeGroup = new THREE.Group();
  worldScene.add(globeGroup);

  const earthMaterial = new THREE.MeshStandardMaterial({
    map: buildWorldTexture(),
    roughness: 0.92,
    metalness: 0.02
  });
  globeMesh = new THREE.Mesh(new THREE.SphereGeometry(3, 64, 40), earthMaterial);
  globeGroup.add(globeMesh);

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(3.055, 40, 28),
    new THREE.MeshBasicMaterial({ color: 0x4bbce6, transparent: true, opacity: 0.12, side: THREE.BackSide })
  );
  globeGroup.add(atmosphere);

  const starsGeometry = new THREE.BufferGeometry();
  const starPositions = [];
  for (let i = 0; i < 420; i++) {
    const angle = Math.random() * Math.PI * 2;
    const z = Math.random() * 2 - 1;
    const radius = 18 + Math.random() * 30;
    const ring = Math.sqrt(1 - z * z);
    starPositions.push(radius * ring * Math.cos(angle), radius * z, radius * ring * Math.sin(angle));
  }
  starsGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  worldScene.add(new THREE.Points(starsGeometry, new THREE.PointsMaterial({ color: 0xd5edff, size: 0.055, sizeAttenuation: true })));

  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin("anonymous");
  textureLoader.load(
    "https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg",
    texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      earthMaterial.map = texture;
      earthMaterial.needsUpdate = true;
      setStatus("Earth imagery loaded · drag to rotate and zoom to explore the airport network.");
    },
    undefined,
    () => setStatus("Using the built-in lightweight Earth texture · airport and flight scenes are unaffected.")
  );

  globeGroup.rotation.set(0.08, -0.5, 0);
}

function addAirportMarkersToGlobe() {
  if (!worldScene || !airports.length || !globeGroup) return;
  if (airportPointCloud) {
    globeGroup.remove(airportPointCloud);
    airportPointCloud.geometry.dispose();
  }
  const positions = new Float32Array(airports.length * 3);
  const colors = new Float32Array(airports.length * 3);
  const colorByType = {
    large_airport: new THREE.Color("#ffd27c"),
    medium_airport: new THREE.Color("#78e0f5"),
    small_airport: new THREE.Color("#e1ecf2"),
    seaplane_base: new THREE.Color("#91d9c2"),
    heliport: new THREE.Color("#aaa1ff")
  };
  for (let i = 0; i < airports.length; i++) {
    const item = airports[i];
    const lat = radians(item.latitude);
    const lon = radians(item.longitude);
    const radius = 3.027;
    positions[i * 3] = radius * Math.cos(lat) * Math.sin(lon);
    positions[i * 3 + 1] = radius * Math.sin(lat);
    positions[i * 3 + 2] = radius * Math.cos(lat) * Math.cos(lon);
    const color = colorByType[item.type] || colorByType.small_airport;
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  airportPointCloud = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.035,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false
  }));
  airportPointCloud.frustumCulled = false;
  globeGroup.add(airportPointCloud);
}

function airportSearchText(airport) {
  return [airport.name, airport.ident, airport.icao, airport.iata, airport.municipality, airport.country, airport.region].join(" ").toLowerCase();
}

function populateAirportResults(query) {
  const node = $("airportResults");
  const normalized = String(query || "").trim().toLowerCase();
  const matches = normalized
    ? airports.filter(airport => airportSearchText(airport).includes(normalized)).slice(0, 12)
    : airports.slice(0, 10);
  airportResults = matches;
  if (!matches.length) {
    node.innerHTML = '<div class="muted">No matching airport found. Try an ICAO code, town or part of the name.</div>';
    return;
  }
  node.innerHTML = matches.map((airport, index) => {
    const code = airportCode(airport);
    const location = [airport.municipality, airport.country].filter(Boolean).join(", ");
    const selected = selectedAirport && selectedAirport.ident === airport.ident ? " selected" : "";
    return '<button class="airport-result' + selected + '" type="button" data-airport-index="' + index + '">' +
      '<span><strong>' + escapeHtml(airport.name) + '</strong><small>' + escapeHtml(location || airport.region || airport.type.replaceAll("_", " ")) + '</small></span>' +
      '<span class="airport-code">' + escapeHtml(code) + '</span></button>';
  }).join("");
  node.querySelectorAll("[data-airport-index]").forEach(button => {
    button.addEventListener("click", () => selectAirport(matches[Number(button.dataset.airportIndex)]));
  });
}

function selectAirport(airport) {
  if (!airport) return;
  selectedAirport = airport;
  const facilities = airport.type.replaceAll("_", " ");
  const runwayList = runwaysByAirport.get(airport.ident) || [];
  const elevation = airport.elevationFt ? Number(airport.elevationFt).toLocaleString() + " ft" : "Elevation unavailable";
  $("airportInfo").innerHTML =
    "<strong>" + escapeHtml(airport.name) + " · " + escapeHtml(airportCode(airport)) + "</strong>" +
    "<span>" + escapeHtml([airport.municipality, airport.country].filter(Boolean).join(", ") || facilities) +
    "<br>" + escapeHtml(facilities) + " · " + escapeHtml(elevation) +
    "<br>" + runwayList.length + " published runway record(s)</span>";
  $("enterAirportButton").disabled = false;
  $("airportButton").disabled = false;
  populateAirportResults($("airportSearch").value);
  if (airportMode) buildAirportScene();
  setStatus("Selected " + airport.name + " (" + airportCode(airport) + "). Enter the airport to begin on the ground.");
}

function selectNearestAirport(lat, lon) {
  if (!airports.length) return;
  let best = null;
  let bestDistance = Infinity;
  const lat1 = radians(lat);
  const lon1 = radians(lon);
  for (const airport of airports) {
    const lat2 = radians(airport.latitude);
    const dLat = lat2 - lat1;
    const dLon = radians(airport.longitude) - lon1;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    const distance = 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
    if (distance < bestDistance) { bestDistance = distance; best = airport; }
  }
  if (best && bestDistance < 950000) {
    selectAirport(best);
    $("airportSearch").value = "";
    populateAirportResults("");
    setStatus("Nearest listed facility: " + best.name + " · approx. " + Math.round(bestDistance / 1000) + " km from the globe selection.");
  } else {
    setStatus("No listed airport close to that globe selection. Search for an airport by name or code.");
  }
}

function worldPointerDown(event) {
  pointerStart = { x: event.clientX, y: event.clientY, time: performance.now() };
  pointerMoved = false;
  $("sceneCanvas").setPointerCapture(event.pointerId);
}

function worldPointerMove(event) {
  if (!pointerStart || airportMode) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) pointerMoved = true;
  if (!pointerMoved) return;
  globeGroup.rotation.y += dx * 0.006;
  globeGroup.rotation.x = clamp(globeGroup.rotation.x + dy * 0.0045, -1.1, 1.1);
  pointerStart.x = event.clientX;
  pointerStart.y = event.clientY;
}

function worldPointerUp(event) {
  if (!pointerStart) return;
  const wasClick = !pointerMoved && performance.now() - pointerStart.time < 650;
  pointerStart = null;
  if (!wasClick || airportMode) return;
  raycaster.setFromCamera(new THREE.Vector2(
    (event.clientX / window.innerWidth) * 2 - 1,
    -(event.clientY / window.innerHeight) * 2 + 1
  ), worldCamera);
  const hit = raycaster.intersectObject(globeMesh, false)[0];
  if (!hit) return;
  const local = globeGroup.worldToLocal(hit.point.clone()).normalize();
  const lat = degrees(Math.asin(clamp(local.y, -1, 1)));
  const lon = degrees(Math.atan2(local.x, local.z));
  selectNearestAirport(lat, lon);
}

function worldWheel(event) {
  if (airportMode) return;
  event.preventDefault();
  worldCamera.position.z = clamp(worldCamera.position.z + Math.sign(event.deltaY) * 0.65, 4.25, 13.5);
  miniGlobeCamera.position.z = worldCamera.position.z;
  worldCamera.updateProjectionMatrix();
  miniGlobeCamera.updateProjectionMatrix();
}

function miniGlobePointerDown(event) {
  event.preventDefault();
  pointerStart = { x: event.clientX, y: event.clientY, time: performance.now() };
  pointerMoved = false;
  event.currentTarget.setPointerCapture(event.pointerId);
}

function miniGlobePointerMove(event) {
  if (!pointerStart || !airportMode) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) pointerMoved = true;
  if (!pointerMoved) return;
  globeGroup.rotation.y += dx * 0.006;
  globeGroup.rotation.x = clamp(globeGroup.rotation.x + dy * 0.0045, -1.1, 1.1);
  pointerStart.x = event.clientX;
  pointerStart.y = event.clientY;
}

function miniGlobePointerUp(event) {
  if (!pointerStart) return;
  const wasClick = !pointerMoved && performance.now() - pointerStart.time < 650;
  pointerStart = null;
  if (!wasClick || !airportMode) return;
  const rect = $("miniGlobeArea").getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  ), miniGlobeCamera);
  const hit = raycaster.intersectObject(globeMesh, false)[0];
  if (!hit) return;
  const local = globeGroup.worldToLocal(hit.point.clone()).normalize();
  const lat = degrees(Math.asin(clamp(local.y, -1, 1)));
  const lon = degrees(Math.atan2(local.x, local.z));
  selectNearestAirport(lat, lon);
}

function miniGlobeWheel(event) {
  if (!airportMode) return;
  event.preventDefault();
  const nextZoom = clamp(worldCamera.position.z + Math.sign(event.deltaY) * 0.65, 4.25, 13.5);
  worldCamera.position.z = nextZoom;
  miniGlobeCamera.position.z = nextZoom;
  worldCamera.updateProjectionMatrix();
  miniGlobeCamera.updateProjectionMatrix();
}

function runwayOptionsForAirport(airport) {
  const options = (runwaysByAirport.get(airport.ident) || []).filter(runway => runway.lengthFt > 400);
  options.sort((a, b) => b.lengthFt - a.lengthFt);
  return options;
}

function getRunwayHeading(runway) {
  if (Number.isFinite(runway.leHeading)) return runway.leHeading;
  if (Number.isFinite(runway.heHeading)) return (runway.heHeading + 180) % 360;
  return 0;
}

function getRunwayLength(runway) {
  return clamp(runway.lengthFt > 0 ? runway.lengthFt * 0.3048 : 1800, 900, 4200);
}

function getRunwayWidth(runway) {
  return clamp(runway.widthFt > 0 ? runway.widthFt * 0.3048 : 30, 22, 90);
}

function populateRunwaySelect() {
  const select = $("runwaySelect");
  const options = runwayOptionsForAirport(selectedAirport);
  if (!options.length) {
    selectedRunway = null;
    select.innerHTML = '<option value="">DEMO AIRSTRIP · NO PUBLISHED RUNWAY</option>';
    return;
  }
  selectedRunway = selectedRunway && options.includes(selectedRunway) ? selectedRunway : options[0];
  select.innerHTML = options.map((runway, index) => {
    const label = [runway.leIdent || "—", runway.heIdent || "—"].join(" / ");
    return '<option value="' + index + '">' + escapeHtml(label + " · " + Math.round(runway.lengthFt * 0.3048) + " m") + "</option>";
  }).join("");
  const selectedIndex = options.indexOf(selectedRunway);
  select.value = String(Math.max(0, selectedIndex));
}

function updateRunwayInformation() {
  const runway = selectedRunway;
  if (!runway) {
    $("runwayInfo").innerHTML = "<strong>DEMO AIRSTRIP</strong><span>No published runway is registered for this facility. A simple practice strip and landing area are generated for the simulator.</span>";
    $("approachInfo").innerHTML = "<strong>APPROACH / LANDING</strong><br>Practice approach markers, runway threshold and a touchdown zone are generated for this scene.";
    return;
  }
  const length = Math.round(runway.lengthFt * 0.3048);
  const width = Math.round(runway.widthFt * 0.3048);
  const ends = [runway.leIdent, runway.heIdent].filter(Boolean).join(" / ");
  $("runwayInfo").innerHTML =
    "<strong>RWY " + escapeHtml(ends || "—") + " · " + length.toLocaleString() + " × " + width + " m</strong>" +
    "<span>Surface: " + escapeHtml(runway.surface) + " · " + (runway.lighted ? "Lighting registered" : "No runway lighting recorded") +
    "<br>Published runway record · dimensions shown in metric</span>";
  $("approachInfo").innerHTML =
    "<strong>APPROACH AXIS · RWY " + escapeHtml(ends || "—") + "</strong><br>" +
    "Approach alignment markers are placed on the extended centreline. The first 300 m beyond the threshold are shown as the touchdown-zone reference.";
}

function makeTextTexture(title, subtitle = "") {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#101e27";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e8f5fa";
  ctx.font = "bold 58px Arial";
  ctx.fillText(title, 28, 80);
  ctx.fillStyle = "#87dff2";
  ctx.font = "bold 24px Arial";
  ctx.fillText(subtitle, 30, 127);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addAirportLabel(scene, text, subtext, x, y, z, scale = 28) {
  const texture = makeTextTexture(text, subtext);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(x, y, z);
  sprite.scale.set(scale, scale * 0.24, 1);
  scene.add(sprite);
  return sprite;
}

function addBox(parent, material, width, height, depth, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addLine(parent, points, color, opacity = 1) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(point[0], point[1], point[2])));
  const material = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  const line = new THREE.Line(geometry, material);
  parent.add(line);
  return line;
}

function buildRunwayNumber(parent, text, x, y, z, rotate = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = "#f6f8f4";
  ctx.font = "bold 154px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  if (rotate) mesh.rotation.z = Math.PI;
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function makeAircraftModel() {
  const model = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe7edf0, metalness: 0.2, roughness: 0.38 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb93432, metalness: 0.22, roughness: 0.36 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b2933, metalness: 0.42, roughness: 0.48 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111519, roughness: 0.9 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x69b8cf, transparent: true, opacity: 0.5, roughness: 0.14, metalness: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 6.9, 14), white);
  body.rotation.x = Math.PI / 2;
  body.position.z = -0.05;
  model.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.75, 14), red);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 3.65;
  model.add(nose);

  const wing = addBox(model, white, 12.8, 0.18, 1.95, 0, 0.19, 0.1);
  wing.rotation.z = 0.008;
  addBox(model, red, 2.8, 0.07, 0.28, 0, 0.31, -0.28);
  addBox(model, white, 3.7, 0.12, 0.76, 0, 0.22, -3.12);
  addBox(model, white, 0.13, 1.05, 1.05, 0, 0.75, -3.28);
  addBox(model, red, 0.08, 0.85, 0.68, 0.08, 0.79, -3.36);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), glass);
  canopy.position.set(0, 0.46, 1.05);
  canopy.scale.set(0.85, 0.74, 1.52);
  model.add(canopy);
  addBox(model, dark, 0.12, 0.12, 0.12, 0, 0.19, 1.65);

  const prop = new THREE.Group();
  prop.position.set(0, 0.04, 4.0);
  model.add(prop);
  const bladeOne = addBox(prop, dark, 0.13, 1.75, 0.07, 0, 0, 0);
  bladeOne.rotation.z = 0.28;
  const bladeTwo = addBox(prop, dark, 0.13, 1.75, 0.07, 0, 0, 0);
  bladeTwo.rotation.z = Math.PI + 0.28;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 14), red);
  hub.rotation.x = Math.PI / 2;
  prop.add(hub);
  aircraftPropeller = prop;

  function wheel(x, z, radius) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.78, 8), dark);
    strut.position.set(x * 0.5, -0.34, z);
    strut.rotation.z = x < 0 ? -0.16 : 0.16;
    model.add(strut);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.17, 14), rubber);
    tyre.rotation.z = Math.PI / 2;
    tyre.position.set(x, -0.75, z);
    model.add(tyre);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.33, radius * 0.33, 0.18, 10), red);
    cap.rotation.z = Math.PI / 2;
    cap.position.copy(tyre.position);
    model.add(cap);
  }
  wheel(-0.84, -0.5, 0.24);
  wheel(0.84, -0.5, 0.24);
  wheel(0, 2.2, 0.16);

  const strutLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.7, 6), dark);
  strutLeft.position.set(-2.05, -0.46, 0);
  strutLeft.rotation.z = -0.9;
  model.add(strutLeft);
  const strutRight = strutLeft.clone();
  strutRight.position.x = 2.05;
  strutRight.rotation.z = 0.9;
  model.add(strutRight);

  for (const x of [-6.25, 6.25]) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: x < 0 ? 0xff3333 : 0x44ff88 }));
    light.position.set(x, 0.22, 0.2);
    model.add(light);
  }
  model.userData.propeller = prop;
  return model;
}

function createAirportScene() {
  if (!selectedAirport) return;
  airportScene = new THREE.Scene();
  airportScene.background = new THREE.Color(0x9bc2d3);
  airportScene.fog = new THREE.Fog(0x9bc2d3, 1400, 6500);
  airportCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 10000);
  airportScene.add(new THREE.HemisphereLight(0xdaf2ff, 0x56664e, 1.45));
  const sun = new THREE.DirectionalLight(0xfff0d7, 2.1);
  sun.position.set(-700, 1100, 500);
  airportScene.add(sun);
  const fill = new THREE.DirectionalLight(0x85cbe8, 0.55);
  fill.position.set(500, 250, -800);
  airportScene.add(fill);

  airportRoot = new THREE.Group();
  airportScene.add(airportRoot);

  const runway = selectedRunway;
  runwayLengthM = runway ? getRunwayLength(runway) : 1800;
  runwayWidthM = runway ? getRunwayWidth(runway) : 30;
  runwayHeading = runway ? getRunwayHeading(runway) : 0;
  airportRoot.rotation.y = radians(runwayHeading);

  const grass = new THREE.MeshStandardMaterial({ color: 0x557d52, roughness: 1 });
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x282e32, roughness: 0.96 });
  const taxiAsphalt = new THREE.MeshStandardMaterial({ color: 0x41494a, roughness: 0.96 });
  const whitePaint = new THREE.MeshBasicMaterial({ color: 0xf0f1e9 });
  const yellowPaint = new THREE.MeshBasicMaterial({ color: 0xf5cb3f });
  const building = new THREE.MeshStandardMaterial({ color: 0x9caab2, roughness: 0.82 });
  const hangarRoof = new THREE.MeshStandardMaterial({ color: 0x526d7a, metalness: 0.32, roughness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x5b9db2, metalness: 0.25, roughness: 0.22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x27343b, metalness: 0.42, roughness: 0.62 });
  const lightWhite = new THREE.MeshBasicMaterial({ color: 0xe7f4ff });
  const lightAmber = new THREE.MeshBasicMaterial({ color: 0xffc75e });
  const lightRed = new THREE.MeshBasicMaterial({ color: 0xff3b32 });

  const field = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), grass);
  field.rotation.x = -Math.PI / 2;
  field.position.y = -0.2;
  airportScene.add(field);

  addBox(airportRoot, asphalt, runwayWidthM, 0.32, runwayLengthM, 0, 0.02, 0);

  // Runway edge, centreline, threshold and touchdown-zone markings.
  for (const side of [-1, 1]) {
    addBox(airportRoot, whitePaint, 0.8, 0.025, runwayLengthM - 10, side * (runwayWidthM / 2 - 1.2), 0.2, 0);
    for (let z = -runwayLengthM / 2 + 25; z < runwayLengthM / 2 - 10; z += 85) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.55), lightWhite);
      lamp.position.set(side * (runwayWidthM / 2 + 1.5), 0.24, z);
      airportRoot.add(lamp);
    }
  }
  for (let z = -runwayLengthM / 2 + 45; z < runwayLengthM / 2 - 30; z += 46) {
    addBox(airportRoot, whitePaint, 0.85, 0.025, 18, 0, 0.205, z);
  }
  for (const end of [-1, 1]) {
    const thresholdZ = end * (runwayLengthM / 2 - 24);
    for (let i = -3; i <= 3; i++) {
      addBox(airportRoot, whitePaint, 1.3, 0.025, 12, i * 2.25, 0.205, thresholdZ);
    }
    for (const side of [-1, 1]) {
      for (let zOffset = 0; zOffset < 500; zOffset += 90) {
        for (const lateral of [-1, 1]) {
          addBox(airportRoot, whitePaint, 1.1, 0.025, 8, lateral * (runwayWidthM * 0.28), 0.205, -end * (runwayLengthM / 2 - 120 - zOffset));
        }
      }
    }
    const thresholdName = end < 0 ? (runway?.leIdent || "THR") : (runway?.heIdent || "THR");
    buildRunwayNumber(airportRoot, thresholdName, 0, 0.22, -end * (runwayLengthM / 2 - 48), end > 0);
  }

  // Parallel taxiway, yellow centreline, turning connector and apron.
  const taxiOffset = runwayWidthM * 2.2 + 22;
  const taxiWidth = 18;
  addBox(airportRoot, taxiAsphalt, taxiWidth, 0.28, runwayLengthM * 0.74, -taxiOffset, -0.01, 0);
  addBox(airportRoot, yellowPaint, 0.38, 0.025, runwayLengthM * 0.72, -taxiOffset, 0.145, 0);
  const connectorZ = runwayLengthM * 0.18;
  addBox(airportRoot, taxiAsphalt, taxiOffset, 0.28, taxiWidth, -taxiOffset / 2, -0.02, connectorZ);
  addBox(airportRoot, yellowPaint, taxiOffset - taxiWidth, 0.025, 0.38, -taxiOffset / 2, 0.145, connectorZ);
  addBox(airportRoot, taxiAsphalt, 220, 0.28, 150, -taxiOffset - 115, -0.025, connectorZ - 80);
  addBox(airportRoot, yellowPaint, 0.45, 0.025, 115, -taxiOffset - 115, 0.15, connectorZ - 82);
  // Hold-short bars across the taxiway at the runway connector.
  for (const xOffset of [-1, 1]) {
    addBox(airportRoot, yellowPaint, taxiWidth * 0.8, 0.025, 0.5, -taxiOffset, 0.16, connectorZ + xOffset * 9);
  }

  // Small, low-polygon terminal, hangars, apron equipment and control tower.
  addBox(airportRoot, building, 100, 14, 34, -taxiOffset - 135, 7, connectorZ - 190);
  addBox(airportRoot, glass, 88, 7, 1.2, -taxiOffset - 135, 5, connectorZ - 172);
  addBox(airportRoot, hangarRoof, 105, 4, 40, -taxiOffset - 135, 15, connectorZ - 190);
  addBox(airportRoot, building, 58, 13, 48, taxiOffset + 90, 6.5, -runwayLengthM * 0.16);
  addBox(airportRoot, hangarRoof, 60, 4, 50, taxiOffset + 90, 15, -runwayLengthM * 0.16);
  addBox(airportRoot, building, 16, 48, 16, -taxiOffset - 35, 24, connectorZ - 85);
  addBox(airportRoot, glass, 19, 7, 19, -taxiOffset - 35, 49, connectorZ - 85);
  addBox(airportRoot, hangarRoof, 21, 2.4, 21, -taxiOffset - 35, 53, connectorZ - 85);
  addBox(airportRoot, dark, 2, 2, 2, -taxiOffset - 35, 57, connectorZ - 85);
  addAirportLabel(airportRoot, selectedAirport.name.toUpperCase(), airportCode(selectedAirport) + " · PROCEDURAL PRACTICE LAYOUT", -taxiOffset - 125, 65, connectorZ - 180, 150);

  // Simple windsock and taxiway direction signage.
  const windsockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 8, 8), dark);
  windsockPole.position.set(taxiOffset + 35, 4, -runwayLengthM * 0.23);
  airportRoot.add(windsockPole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.2, 8), new THREE.MeshStandardMaterial({ color: 0xf08d4e, roughness: 0.75 }));
  sock.rotation.z = Math.PI / 2;
  sock.position.set(taxiOffset + 37.5, 7.3, -runwayLengthM * 0.23);
  airportRoot.add(sock);

  // Generic 3-degree approach guidance on both runway ends.
  for (const end of [-1, 1]) {
    const threshold = end * runwayLengthM / 2;
    const approachPoints = [
      [0, 0.35, threshold],
      [0, 17, threshold + end * 320],
      [0, 50, threshold + end * 950],
      [0, 98, threshold + end * 1852]
    ];
    addLine(airportRoot, approachPoints, 0x7edcf0, 0.7);
    for (let i = 1; i < approachPoints.length; i++) {
      const p = approachPoints[i];
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(i === 3 ? 2.8 : 1.8, 8, 6), new THREE.MeshBasicMaterial({ color: i === 3 ? 0xffd27c : 0x71def5 }));
      beacon.position.set(p[0], p[1], p[2]);
      airportRoot.add(beacon);
    }
    for (let j = 0; j < 5; j++) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.8), j < 2 ? lightRed : lightWhite);
      light.position.set((j - 2) * 4.5, 0.5, threshold + end * (16 + (j % 2) * 8));
      airportRoot.add(light);
    }
  }

  // PAPI-style visual glide cues.
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 4; i++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 1.1), i < 2 ? lightWhite : lightRed);
      lamp.position.set(side * (runwayWidthM / 2 + 12), 0.55, -runwayLengthM / 2 + 95 + i * 3.5);
      airportRoot.add(lamp);
    }
  }

  aircraft = makeAircraftModel();
  airportRoot.add(aircraft);
  resetAircraftAtRunway();

  airportCamera.position.set(0, 12, -35);
  updateCamera(0);
  updateRunwayInformation();

  $("airportTitle").textContent = selectedAirport.name;
  $("airportDetails").innerHTML =
    "<strong>" + escapeHtml(selectedAirport.name) + " · " + escapeHtml(airportCode(selectedAirport)) + "</strong>" +
    "<span>" + escapeHtml([selectedAirport.municipality, selectedAirport.country].filter(Boolean).join(", ")) +
    "<br>" + escapeHtml(selectedAirport.type.replaceAll("_", " ")) + " · Elevation " +
    escapeHtml(selectedAirport.elevationFt || "—") + " ft<br>Runway length and heading use published OurAirports data.</span>";
  setStatus("On the ground at " + selectedAirport.name + " · " + (runway ? "Published runway " + (runway.leIdent || "") + "/" + (runway.heIdent || "") : "Practice strip") + ". Release the park brake and advance the throttle to taxi.");
}

function buildAirportScene() {
  if (!selectedAirport) return;
  populateRunwaySelect();
  updateRunwayInformation();
  createAirportScene();
  updateFlightHud();
}

function resetAircraftAtRunway() {
  if (!planeState) {
    planeState = {
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      pitch: 0,
      pitchRate: 0,
      roll: 0,
      rollRate: 0,
      yaw: 0,
      yawRate: 0,
      throttle: 0,
      enginePower: 0,
      rpm: 750,
      onGround: true,
      brake: true,
      gearDown: true
    };
  }
  planeState.position.set(0, 1.0, -runwayLengthM / 2 + 100);
  planeState.velocity.set(0, 0, 0);
  planeState.pitch = 0;
  planeState.pitchRate = 0;
  planeState.roll = 0;
  planeState.rollRate = 0;
  planeState.yaw = 0;
  planeState.yawRate = 0;
  planeState.throttle = 0;
  planeState.enginePower = 0;
  planeState.rpm = 750;
  planeState.onGround = true;
  planeState.brake = true;
  planeState.gearDown = true;
  controlInputs.pitch = 0;
  controlInputs.roll = 0;
  controlInputs.rudder = 0;
  controlInputs.brake = true;
  $("throttleControl").value = "0";
  $("throttleValue").textContent = "0%";
  $("brakeButton").classList.add("active");
  $("brakeButton").textContent = "PARK BRAKE";
  $("gearButton").classList.remove("active");
  $("gearButton").textContent = "GEAR DOWN";
  cameraOrbitYaw = 0.6;
  cameraOrbitPitch = 0.28;
  cameraDistance = 27;
  if (aircraft) {
    aircraft.position.copy(planeState.position);
    aircraft.rotation.set(0, 0, 0, "YXZ");
  }
  updateFlightHud();
}

function updateFlightPhysics(delta) {
  if (!planeState || !aircraft) return;
  const s = planeState;
  const dt = clamp(delta, 0, 0.045);
  aircraftClock += dt;
  if (cameraMode === "free") {
    const walkStep = 12 * dt;
    if (pressedKeys.has("w")) freeWalkOffset.z += walkStep;
    if (pressedKeys.has("s")) freeWalkOffset.z -= walkStep;
    if (pressedKeys.has("a")) freeWalkOffset.x -= walkStep;
    if (pressedKeys.has("d")) freeWalkOffset.x += walkStep;
    if (pressedKeys.has("q")) freeWalkOffset.y += walkStep;
    if (pressedKeys.has("e")) freeWalkOffset.y -= walkStep;
    freeWalkOffset.y = clamp(freeWalkOffset.y, 1.5, 18);
  }

  const throttleInput = cameraMode === "free" ? 0 : (pressedKeys.has("w") ? 1 : 0) - (pressedKeys.has("s") ? 1 : 0);
  s.throttle = clamp(s.throttle + throttleInput * dt * 0.38, 0, 1);
  s.enginePower += (s.throttle - s.enginePower) * Math.min(1, dt / 1.9);
  s.rpm = 750 + s.enginePower * 1950;

  const pitchInput = controlInputs.pitch || ((pressedKeys.has("arrowup") ? 1 : 0) - (pressedKeys.has("arrowdown") ? 1 : 0));
  const rollInput = controlInputs.roll || ((pressedKeys.has("arrowright") ? 1 : 0) - (pressedKeys.has("arrowleft") ? 1 : 0));
  const rudderInput = controlInputs.rudder || (cameraMode === "free" ? 0 : ((pressedKeys.has("d") ? 1 : 0) - (pressedKeys.has("a") ? 1 : 0)));
  const brake = s.brake || pressedKeys.has(" ") || pressedKeys.has("space");
  const speed = s.velocity.length();
  const horizontalSpeed = Math.hypot(s.velocity.x, s.velocity.z);

  s.pitchRate += (pitchInput * 0.52 - s.pitchRate * 1.6 - s.pitch * 0.23) * dt;
  s.pitch += s.pitchRate * dt;
  s.pitch = clamp(s.pitch, -0.22, 0.36);

  s.rollRate += (rollInput * 1.8 - s.rollRate * 1.85 - s.roll * 0.42) * dt;
  s.roll += s.rollRate * dt;
  s.roll = clamp(s.roll, -0.95, 0.95);

  const turnRate = 9.81 * Math.tan(s.roll) / Math.max(12, horizontalSpeed);
  s.yawRate += (rudderInput * (s.onGround ? 0.34 : 0.45) + turnRate - s.yawRate * 1.35) * dt;
  s.yaw += s.yawRate * dt;

  tempQuaternion.setFromEuler(new THREE.Euler(-s.pitch, s.yaw, -s.roll, "YXZ"));
  tempForward.set(0, 0, 1).applyQuaternion(tempQuaternion).normalize();
  tempUp.set(0, 1, 0).applyQuaternion(tempQuaternion).normalize();

  const flightPathAngle = horizontalSpeed > 0.5 ? Math.atan2(s.velocity.y, horizontalSpeed) : 0;
  currentAoa = degrees(s.pitch - flightPathAngle);
  const dynamicPressure = 0.5 * 1.225 * speed * speed;
  let liftCoefficient = clamp(0.24 + 0.071 * currentAoa, -0.1, 1.48);
  currentStall = !s.onGround && (currentAoa > 15.5 || speed < 25);
  if (currentStall) liftCoefficient *= 0.48;
  const wingArea = 16.2;
  const liftForce = dynamicPressure * wingArea * Math.max(0, liftCoefficient);
  const dragCoefficient = 0.034 + 0.055 * liftCoefficient * liftCoefficient + (currentStall ? 0.055 : 0);
  const dragForce = dynamicPressure * wingArea * dragCoefficient;
  const thrustForce = s.enginePower * 2500;

  if (s.onGround) {
    const friction = brake ? 4.8 : 0.28;
    const longitudinalAccel = thrustForce / 1100 - dragForce / 1100 - friction;
    s.velocity.addScaledVector(tempForward, longitudinalAccel * dt);
    s.velocity.y = 0;
    if (s.velocity.lengthSq() < 0.18) s.velocity.set(0, 0, 0);
    s.position.y = 1.0;
    if (!brake && speed > 29 && liftForce > 1100 * 9.81 * 0.93 && s.pitch > radians(3.5)) {
      s.onGround = false;
      s.velocity.y = Math.max(1.4, s.velocity.y);
      setStatus("Liftoff · positive climb established. Monitor airspeed and avoid excessive pitch.");
    }
  } else {
    tempVelocityDir.copy(s.velocity);
    if (speed > 0.01) tempVelocityDir.multiplyScalar(1 / speed);
    else tempVelocityDir.set(0, 0, 0);
    tempLift.copy(tempUp).addScaledVector(tempVelocityDir, -tempUp.dot(tempVelocityDir));
    if (tempLift.lengthSq() > 0.0001) tempLift.normalize();
    else tempLift.set(0, 1, 0);

    s.velocity.addScaledVector(tempForward, thrustForce / 1100 * dt);
    s.velocity.addScaledVector(tempLift, liftForce / 1100 * dt);
    s.velocity.addScaledVector(tempVelocityDir, -dragForce / 1100 * dt);
    s.velocity.y -= 9.81 * dt;
    if (currentStall) {
      s.pitchRate -= 0.34 * dt;
      s.rollRate += Math.sin(aircraftClock * 19) * 0.12 * dt;
    }
    s.position.addScaledVector(s.velocity, dt);
    if (s.position.y <= 1.0 && s.velocity.y <= 0) {
      s.position.y = 1.0;
      s.velocity.y = 0;
      s.onGround = true;
      s.pitch *= 0.4;
      s.roll *= 0.45;
      s.rollRate = 0;
      setStatus("Touchdown · aircraft is back on the ground. Use the brakes to slow down.");
    }
  }

  if (aircraft) {
    aircraft.position.copy(s.position);
    aircraft.rotation.set(-s.pitch, s.yaw, -s.roll, "YXZ");
  }
  if (aircraftPropeller) aircraftPropeller.rotation.z += dt * (8 + s.enginePower * 82);
  updateCamera(dt);
  updateFlightHud();
}

function updateCamera() {
  if (!airportCamera || !aircraft || !airportRoot) return;
  const planeWorld = aircraft.localToWorld(new THREE.Vector3(0, 0, 0));
  const forward = aircraft.getWorldDirection(new THREE.Vector3()).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  if (cameraMode === "cockpit") {
    const eye = aircraft.localToWorld(new THREE.Vector3(0, 1.75, 0.65));
    const look = aircraft.localToWorld(new THREE.Vector3(0, 1.65, 90));
    airportCamera.position.copy(eye);
    airportCamera.lookAt(look);
    airportCamera.fov = 76;
  } else if (cameraMode === "free") {
    const offset = freeWalkOffset.clone().applyAxisAngle(worldUp, cameraOrbitYaw);
    airportCamera.position.copy(planeWorld).add(offset);
    const freeLook = planeWorld.clone().add(new THREE.Vector3(0, 1.5, 0));
    freeLook.x += Math.sin(cameraOrbitYaw) * 24 * Math.cos(cameraOrbitPitch);
    freeLook.z += Math.cos(cameraOrbitYaw) * 24 * Math.cos(cameraOrbitPitch);
    freeLook.y += 24 * Math.sin(cameraOrbitPitch);
    airportCamera.lookAt(freeLook);
    airportCamera.fov = 62;
  } else if (cameraMode === "orbit") {
    const horizontal = Math.cos(cameraOrbitPitch) * cameraDistance;
    const offset = new THREE.Vector3(
      Math.sin(cameraOrbitYaw) * horizontal,
      Math.sin(cameraOrbitPitch) * cameraDistance,
      Math.cos(cameraOrbitYaw) * horizontal
    );
    airportCamera.position.copy(planeWorld).add(offset);
    airportCamera.lookAt(planeWorld.clone().add(new THREE.Vector3(0, 1, 0)));
    airportCamera.fov = 50;
  } else {
    const chaseOffset = new THREE.Vector3(0, 7.5, -23).applyQuaternion(aircraft.getWorldQuaternion(new THREE.Quaternion()));
    airportCamera.position.copy(planeWorld).add(chaseOffset);
    airportCamera.lookAt(planeWorld.clone().addScaledVector(forward, 12).add(new THREE.Vector3(0, 1.3, 0)));
    airportCamera.fov = 58;
  }
  airportCamera.updateProjectionMatrix();
}

function updateFlightHud() {
  if (!planeState) return;
  const s = planeState;
  const speed = s.velocity.length() * KNOTS_PER_MPS;
  const altitude = Math.max(0, s.position.y - 1);
  const runwayHeadingDeg = (runwayHeading + degrees(s.yaw) + 360) % 360;
  $("airspeed").textContent = String(Math.round(speed));
  $("altitude").textContent = String(Math.round(altitude));
  $("heading").textContent = String(Math.round(runwayHeadingDeg)).padStart(3, "0") + "°";
  $("rpm").textContent = String(Math.round(s.rpm));
  $("engineState").textContent = s.enginePower > 0.82 ? "HIGH POWER" : s.enginePower > 0.12 ? "RUNNING" : "IDLE";
  $("pitchReadout").textContent = Math.round(degrees(s.pitch)) + "°";
  $("bankReadout").textContent = Math.round(degrees(s.roll)) + "°";
  $("flightStatus").textContent = currentStall ? "STALL" : s.onGround ? "ON GROUND" : "AIRBORNE";
  $("flightStatus").style.color = currentStall ? "#ff9388" : s.onGround ? "#f2ce87" : "#80e6bb";
  $("throttleValue").textContent = Math.round(s.throttle * 100) + "%";
  if (document.activeElement !== $("throttleControl")) $("throttleControl").value = String(Math.round(s.throttle * 100));
  $("brakeButton").classList.toggle("active", s.brake);
  $("brakeButton").textContent = s.brake ? "PARK BRAKE" : "BRAKES RELEASED";
  $("gearButton").classList.toggle("active", s.gearDown);
  $("gearButton").textContent = s.gearDown ? "GEAR DOWN" : "GEAR UP";
}

function setAirportMode(enabled) {
  if (enabled && !selectedAirport) {
    setStatus("Wait for the worldwide airport register to load, then choose an airport first.");
    return;
  }
  airportMode = Boolean(enabled);
  document.body.classList.toggle("airport-mode", airportMode);
  $("worldPanel").hidden = airportMode;
  $("airportPanel").hidden = !airportMode;
  $("flightHud").hidden = !airportMode;
  $("worldButton").hidden = !airportMode;
  $("airportButton").hidden = airportMode;
  $("miniGlobePanel").hidden = !airportMode;
  $("resetFlightButton").hidden = !airportMode;
  $("worldHint").hidden = airportMode;
  $("airportHint").hidden = !airportMode;
  $("stagePill").textContent = airportMode ? "AIRPORT · FLIGHT" : "WORLD · 3D GLOBE";
  if (airportMode) {
    populateRunwaySelect();
    updateRunwayInformation();
    buildAirportScene();
    $("sceneCanvas").focus({ preventScroll: true });
    setStatus("Ready at " + selectedAirport.name + ". This is a game model with simplified flight forces, not real aircraft training.");
  } else {
    $("sceneCanvas").focus({ preventScroll: true });
    setStatus("World globe · drag to rotate, scroll to zoom, choose another airport.");
  }
}

function resetFlight() {
  resetAircraftAtRunway();
  setStatus("Aircraft reset at the runway threshold · park brake engaged.");
}

function handleAirportPointerDown(event) {
  pointerStart = { x: event.clientX, y: event.clientY };
  $("sceneCanvas").setPointerCapture(event.pointerId);
}

function handleAirportPointerMove(event) {
  if (!pointerStart || !airportMode || (cameraMode !== "orbit" && cameraMode !== "free")) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  pointerStart.x = event.clientX;
  pointerStart.y = event.clientY;
  cameraOrbitYaw -= dx * 0.007;
  cameraOrbitPitch = clamp(cameraOrbitPitch + dy * 0.005, -0.4, 1.15);
}

function handleAirportWheel(event) {
  if (!airportMode || cameraMode === "cockpit") return;
  event.preventDefault();
  cameraDistance = clamp(cameraDistance + Math.sign(event.deltaY) * 1.7, 8, 90);
  freeWalkOffset.multiplyScalar(clamp(1 + Math.sign(event.deltaY) * 0.08, 0.85, 1.15));
}

function setCameraMode(mode) {
  cameraMode = ["chase", "cockpit", "orbit", "free"].includes(mode) ? mode : "chase";
  $("cameraMode").value = cameraMode;
  if (cameraMode === "orbit") setStatus("Orbit camera · drag to orbit around the aircraft and scroll to change distance.");
  else if (cameraMode === "free") setStatus("Free-walk camera · drag to look around the aircraft from the ground.");
  else if (cameraMode === "cockpit") setStatus("Cockpit camera · view from the pilot eye point.");
  else setStatus("Chase camera · follows the aircraft from behind.");
  updateCamera(0);
}

function setControlFromKey(event, down) {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "space"].includes(key)) event.preventDefault();
  if (down) pressedKeys.add(key);
  else pressedKeys.delete(key);
  if (key === "g" && down && !event.repeat && planeState) {
    planeState.gearDown = !planeState.gearDown;
    updateFlightHud();
  }
}

function setTouchControl(button, active) {
  const control = button.dataset.control;
  button.classList.toggle("pressed", active);
  const value = active ? 1 : 0;
  if (control === "pitchUp") controlInputs.pitch = value;
  else if (control === "pitchDown") controlInputs.pitch = -value;
  else if (control === "rollLeft") controlInputs.roll = -value;
  else if (control === "rollRight") controlInputs.roll = value;
  else if (control === "yawLeft") controlInputs.rudder = -value;
  else if (control === "yawRight") controlInputs.rudder = value;
}

function bindUI() {
  $("airportSearch").addEventListener("input", event => populateAirportResults(event.target.value));
  $("enterAirportButton").addEventListener("click", () => {
    if (!selectedAirport) return;
    setAirportMode(true);
  });
  $("airportButton").addEventListener("click", () => setAirportMode(true));
  $("worldButton").addEventListener("click", () => setAirportMode(false));
  $("expandWorldButton").addEventListener("click", () => setAirportMode(false));
  $("resetFlightButton").addEventListener("click", resetFlight);
  $("resetPlane").addEventListener("click", resetFlight);
  $("runwaySelect").addEventListener("change", event => {
    const options = runwayOptionsForAirport(selectedAirport);
    selectedRunway = options[Number(event.target.value)] || null;
    updateRunwayInformation();
    if (airportMode) buildAirportScene();
  });
  $("throttleControl").addEventListener("input", event => {
    if (!planeState) return;
    planeState.throttle = clamp(Number(event.target.value) / 100, 0, 1);
    $("throttleValue").textContent = event.target.value + "%";
  });
  $("brakeButton").addEventListener("click", () => {
    if (!planeState) return;
    planeState.brake = !planeState.brake;
    updateFlightHud();
  });
  $("gearButton").addEventListener("click", () => {
    if (!planeState) return;
    planeState.gearDown = !planeState.gearDown;
    updateFlightHud();
  });
  $("cameraMode").addEventListener("change", event => setCameraMode(event.target.value));

  document.querySelectorAll("[data-control]").forEach(button => {
    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      setTouchControl(button, true);
    });
    const stop = () => setTouchControl(button, false);
    button.addEventListener("pointerup", stop);
    button.addEventListener("pointercancel", stop);
    button.addEventListener("lostpointercapture", stop);
  });

  window.addEventListener("keydown", event => {
    if (!airportMode) return;
    setControlFromKey(event, true);
  });
  window.addEventListener("keyup", event => setControlFromKey(event, false));
  window.addEventListener("blur", () => {
    pressedKeys.clear();
    controlInputs.pitch = 0;
    controlInputs.roll = 0;
    controlInputs.rudder = 0;
  });

  const miniArea = $("miniGlobeArea");
  miniArea.addEventListener("pointerdown", miniGlobePointerDown);
  miniArea.addEventListener("pointermove", miniGlobePointerMove);
  miniArea.addEventListener("pointerup", miniGlobePointerUp);
  miniArea.addEventListener("pointercancel", () => { pointerStart = null; });
  miniArea.addEventListener("wheel", miniGlobeWheel, { passive: false });

  const canvas = $("sceneCanvas");
  canvas.addEventListener("pointerdown", event => airportMode ? handleAirportPointerDown(event) : worldPointerDown(event));
  canvas.addEventListener("pointermove", event => airportMode ? handleAirportPointerMove(event) : worldPointerMove(event));
  canvas.addEventListener("pointerup", event => {
    if (airportMode) pointerStart = null;
    else worldPointerUp(event);
  });
  canvas.addEventListener("pointercancel", () => { pointerStart = null; });
  canvas.addEventListener("wheel", event => airportMode ? handleAirportWheel(event) : worldWheel(event), { passive: false });
  window.addEventListener("resize", resizeRenderer);
}

function resizeRenderer() {
  if (!renderer) return;
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(width, height, false);
  worldCamera.aspect = width / height;
  worldCamera.updateProjectionMatrix();
  if (miniGlobeCamera) {
    const rect = $("miniGlobeArea").getBoundingClientRect();
    miniGlobeCamera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
    miniGlobeCamera.position.z = worldCamera.position.z;
    miniGlobeCamera.updateProjectionMatrix();
  }
  if (airportCamera) {
    airportCamera.aspect = width / height;
    airportCamera.updateProjectionMatrix();
  }
}

function renderAirportAndMiniGlobe() {
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  renderer.render(airportScene, airportCamera);

  const area = $("miniGlobeArea").getBoundingClientRect();
  if (area.width > 2 && area.height > 2 && ! $("miniGlobePanel").hidden) {
    miniGlobeCamera.aspect = area.width / area.height;
    miniGlobeCamera.position.z = worldCamera.position.z;
    miniGlobeCamera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setViewport(area.left, window.innerHeight - area.bottom, area.width, area.height);
    renderer.setScissor(area.left, window.innerHeight - area.bottom, area.width, area.height);
    renderer.render(worldScene, miniGlobeCamera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  }
}

function animate(time) {
  requestAnimationFrame(animate);
  const delta = lastFrameTime ? Math.min(0.045, (time - lastFrameTime) / 1000) : 0.016;
  lastFrameTime = time;
  if (airportMode) {
    updateFlightPhysics(delta);
    if (!pointerStart && globeGroup) globeGroup.rotation.y += delta * 0.008;
    renderAirportAndMiniGlobe();
  } else {
    if (globeGroup && !pointerStart) globeGroup.rotation.y += delta * 0.009;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    renderer.render(worldScene, worldCamera);
  }
}

async function start() {
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: $("sceneCanvas"),
      antialias: false,
      alpha: false,
      powerPreference: "low-power"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;

    initWorldScene();
    bindUI();
    setStatus("3D Earth ready · loading airport and runway registers in the background.");
    $("loading").classList.add("done");
    requestAnimationFrame(animate);
    await loadAirportData();
  } catch (error) {
    console.error("Flight Sim startup error:", error);
    $("loading").classList.add("done");
    setStatus("The 3D scene could not start in this browser. Please enable WebGL and reload.", true);
  }
}

start();
