// Pure, bounded OpenStreetMap parsing and airport-vehicle motion helpers.
// This module intentionally contains no renderer, timers, network access or DOM code.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const radians = degrees => degrees * Math.PI / 180;

function hashUnit(value) {
  let hash = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function isClosedRing(coords) {
  return Array.isArray(coords) && coords.length >= 4 &&
    coords[0][0] === coords[coords.length - 1][0] &&
    coords[0][1] === coords[coords.length - 1][1];
}

function readGeometry(element) {
  if (!Array.isArray(element?.geometry) || element.geometry.length < 2 || element.geometry.length > 160) return null;
  const coords = element.geometry.map(point => [Number(point.lon), Number(point.lat)]);
  if (coords.some(([lon, lat]) => !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180)) return null;
  return coords;
}

function parseMetres(value) {
  if (value == null || value === "") return NaN;
  const text = String(value).trim().toLowerCase().replace(",", ".");
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return NaN;
  const amount = Number(match[0]);
  if (!Number.isFinite(amount) || amount < 0) return NaN;
  if (/\b(ft|feet|foot|')\b/.test(text)) return amount * 0.3048;
  if (/\b(cm)\b/.test(text)) return amount / 100;
  return amount;
}

function classifyBuilding(tags) {
  const building = String(tags.building || tags["building:part"] || "").toLowerCase();
  if (["church", "cathedral", "chapel", "castle", "temple", "mosque", "synagogue"].includes(building) ||
      tags.historic || tags.tourism === "attraction" || tags.man_made === "monument") return "landmark";
  if (["industrial", "factory", "manufacture"].includes(building) || tags.landuse === "industrial") return "industrial";
  if (["warehouse", "storage_tank", "hangar"].includes(building)) return "industrial";
  if (["office"].includes(building) || tags.office) return "office";
  if (["retail", "supermarket", "kiosk"].includes(building) || tags.shop) return "retail";
  if (["hotel", "hostel", "motel", "guest_house"].includes(building) || tags.tourism === "hotel") return "hotel";
  if (["school", "university", "college", "hospital", "civic", "government", "public"].includes(building) ||
      tags.amenity === "hospital" || tags.amenity === "school" || tags.amenity === "university") return "civic";
  if (["apartments", "dormitory", "residential", "house", "detached", "terrace", "semidetached_house"].includes(building)) {
    return building === "apartments" || building === "dormitory" ? "apartments" : "residential";
  }
  if (["commercial", "retail", "mixed_use"].includes(building)) return "commercial";
  return "commercial";
}

function approximateDistanceMetres(latitude, longitude, centreLat, centreLon) {
  const north = (latitude - centreLat) * 111320;
  const east = (longitude - centreLon) * 111320 * Math.max(0.12, Math.cos(radians(centreLat)));
  return Math.hypot(north, east);
}

function polygonCentre(coords) {
  const points = coords.slice(0, -1);
  return {
    latitude: points.reduce((sum, point) => sum + point[1], 0) / points.length,
    longitude: points.reduce((sum, point) => sum + point[0], 0) / points.length
  };
}

export function parseOsmBuildingElements(elements, options = {}) {
  const centreLat = clamp(finite(options.centreLat), -89.9, 89.9);
  const centreLon = clamp(finite(options.centreLon), -180, 180);
  const radiusMetres = clamp(finite(options.radiusMetres, 5200), 500, 12000);
  const maxFeatures = Math.round(clamp(finite(options.maxFeatures, 900), 50, 3500));
  const candidates = [];

  for (const element of elements || []) {
    if (element?.type !== "way") continue;
    const tags = element.tags || {};
    if (!tags.building && !tags["building:part"]) continue;
    // Main building outlines are more useful and cheaper than overlapping parts.
    if (tags["building:part"] && !tags.building) continue;
    const coords = readGeometry(element);
    if (!isClosedRing(coords)) continue;
    const centre = polygonCentre(coords);
    const distance = approximateDistanceMetres(centre.latitude, centre.longitude, centreLat, centreLon);
    if (distance > radiusMetres) continue;

    const explicitHeight = parseMetres(tags.height || tags["building:height"]);
    const levels = clamp(finite(tags["building:levels"], 0), 0, 60);
    const kind = classifyBuilding(tags);
    const defaultHeight = kind === "apartments" ? 18 : kind === "office" ? 16 :
      kind === "industrial" ? 8 : kind === "landmark" ? 24 : 7.5;
    const height = clamp(Number.isFinite(explicitHeight) ? explicitHeight : (levels > 0 ? levels * 3.15 : defaultHeight), 3, 180);
    const minHeight = clamp(parseMetres(tags.min_height) || 0, 0, Math.max(0, height - 2));
    const id = String(element.id ?? candidates.length);
    const variant = Math.floor(hashUnit("building:" + id) * 6);
    candidates.push({
      distance,
      id,
      feature: {
        type: "Feature",
        id: Number.isFinite(Number(id)) ? Number(id) : undefined,
        properties: {
          id,
          name: String(tags.name || tags["name:en"] || "").slice(0, 80),
          kind,
          height,
          minHeight,
          levels: Math.max(1, Math.round(levels || height / 3.15)),
          roofShape: String(tags["roof:shape"] || "flat").slice(0, 24),
          roofMaterial: String(tags["roof:material"] || "").slice(0, 24),
          material: String(tags["building:material"] || tags.material || "").slice(0, 24),
          colourVariant: variant,
          landmark: kind === "landmark" ? 1 : 0
        },
        geometry: { type: "Polygon", coordinates: [coords] }
      }
    });
  }

  candidates.sort((a, b) => a.distance - b.distance);
  return {
    type: "FeatureCollection",
    features: candidates.slice(0, maxFeatures).map(item => item.feature),
    totalParsed: candidates.length
  };
}

export function parseOsmServiceRoads(elements, options = {}) {
  const centreLat = finite(options.centreLat);
  const centreLon = finite(options.centreLon);
  const radiusMetres = clamp(finite(options.radiusMetres, 5200), 500, 12000);
  const features = [];
  for (const element of elements || []) {
    if (element?.type !== "way") continue;
    const tags = element.tags || {};
    const airportRoad = tags.aeroway === "service_road" ||
      (tags.highway === "service" && ["airport", "parking_aisle", "airport_service"].includes(tags.service));
    if (!airportRoad) continue;
    const coords = readGeometry(element);
    if (!coords || coords.length < 2) continue;
    const centre = {
      latitude: coords.reduce((sum, point) => sum + point[1], 0) / coords.length,
      longitude: coords.reduce((sum, point) => sum + point[0], 0) / coords.length
    };
    if (approximateDistanceMetres(centre.latitude, centre.longitude, centreLat, centreLon) > radiusMetres) continue;
    let length = 0;
    for (let i = 1; i < coords.length; i++) {
      length += approximateDistanceMetres(coords[i][1], coords[i][0], coords[i - 1][1], coords[i - 1][0]);
    }
    if (length < 100) continue;
    features.push({
      type: "Feature",
      properties: { id: String(element.id ?? features.length), kind: "service_road", lengthMetres: length },
      geometry: { type: "LineString", coordinates: coords }
    });
    if (features.length >= clamp(finite(options.maxFeatures, 40), 1, 120)) break;
  }
  return { type: "FeatureCollection", features };
}

export function parseOsmWaterElements(elements, options = {}) {
  const centreLat = finite(options.centreLat);
  const centreLon = finite(options.centreLon);
  const radiusMetres = clamp(finite(options.radiusMetres, 5200), 500, 12000);
  const water = [], rivers = [], beaches = [];
  for (const element of elements || []) {
    if (element?.type !== "way") continue;
    const tags = element.tags || {};
    const coords = readGeometry(element);
    if (!coords) continue;
    const centre = {
      latitude: coords.reduce((sum, point) => sum + point[1], 0) / coords.length,
      longitude: coords.reduce((sum, point) => sum + point[0], 0) / coords.length
    };
    if (approximateDistanceMetres(centre.latitude, centre.longitude, centreLat, centreLon) > radiusMetres) continue;
    if (tags.natural === "beach" && isClosedRing(coords)) {
      beaches.push({ type: "Feature", properties: { kind: "beach" }, geometry: { type: "Polygon", coordinates: [coords] } });
    } else if ((tags.natural === "water" || tags.water || tags.landuse === "reservoir") && isClosedRing(coords)) {
      water.push({ type: "Feature", properties: { kind: String(tags.water || tags.natural || tags.landuse) }, geometry: { type: "Polygon", coordinates: [coords] } });
    } else if (["river", "canal", "stream", "ditch"].includes(tags.waterway)) {
      rivers.push({ type: "Feature", properties: { kind: tags.waterway }, geometry: { type: "LineString", coordinates: coords } });
    }
  }
  return {
    water: { type: "FeatureCollection", features: water.slice(0, 180) },
    rivers: { type: "FeatureCollection", features: rivers.slice(0, 180) },
    beaches: { type: "FeatureCollection", features: beaches.slice(0, 80) }
  };
}

const VEHICLE_TYPES = [
  { kind: "baggage", label: "BAG", speed: 2.4 },
  { kind: "bus", label: "BUS", speed: 3.2 },
  { kind: "fuel", label: "FUEL", speed: 2.6 },
  { kind: "tug", label: "TUG", speed: 1.7 },
  { kind: "maintenance", label: "MNT", speed: 2.2 },
  { kind: "follow_me", label: "FM", speed: 2.8 }
];

function routeMetrics(coords) {
  const segments = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const length = approximateDistanceMetres(coords[i][1], coords[i][0], coords[i - 1][1], coords[i - 1][0]);
    if (length < 0.5) continue;
    segments.push({ start: coords[i - 1], end: coords[i], length, startDistance: total });
    total += length;
  }
  return { segments, total };
}

export function createAirportVehicleFleet(serviceRoads, maxVehicles = 6) {
  const limit = Math.round(clamp(finite(maxVehicles, 6), 0, 12));
  const routes = (serviceRoads?.features || [])
    .filter(feature => feature?.geometry?.type === "LineString" && Array.isArray(feature.geometry.coordinates))
    .map(feature => ({ feature, metrics: routeMetrics(feature.geometry.coordinates) }))
    .filter(route => route.metrics.total >= 100)
    .sort((a, b) => b.metrics.total - a.metrics.total)
    .slice(0, limit);
  return routes.map((route, index) => {
    const type = VEHICLE_TYPES[index % VEHICLE_TYPES.length];
    return {
      id: "airport-vehicle-" + index,
      kind: type.kind,
      label: type.label,
      speedMps: type.speed,
      phase: hashUnit("airport-vehicle:" + route.feature.properties.id + ":" + index) * 2,
      segments: route.metrics.segments,
      totalLength: route.metrics.total
    };
  });
}

function locateOnRoute(vehicle) {
  const cycle = vehicle.phase % 2;
  const progress = cycle <= 1 ? cycle : 2 - cycle;
  const distance = progress * vehicle.totalLength;
  let segment = vehicle.segments[vehicle.segments.length - 1];
  for (const candidate of vehicle.segments) {
    if (distance <= candidate.startDistance + candidate.length) {
      segment = candidate;
      break;
    }
  }
  const t = clamp((distance - segment.startDistance) / Math.max(0.001, segment.length), 0, 1);
  const lat = segment.start[1] + (segment.end[1] - segment.start[1]) * t;
  const lon = segment.start[0] + (segment.end[0] - segment.start[0]) * t;
  const deltaEast = (segment.end[0] - segment.start[0]) * Math.cos(radians(lat));
  const deltaNorth = segment.end[1] - segment.start[1];
  let bearing = (Math.atan2(deltaEast, deltaNorth) * 180 / Math.PI + 360) % 360;
  if (cycle > 1) bearing = (bearing + 180) % 360;
  return { latitude: lat, longitude: lon, bearing };
}

export function stepAirportVehicles(vehicles, deltaSeconds = 0) {
  const delta = clamp(finite(deltaSeconds), 0, 1);
  const features = [];
  for (const vehicle of vehicles || []) {
    if (!(vehicle.totalLength > 0) || !vehicle.segments.length) continue;
    vehicle.phase = (vehicle.phase + delta * vehicle.speedMps / vehicle.totalLength) % 2;
    const location = locateOnRoute(vehicle);
    features.push({
      type: "Feature",
      properties: {
        id: vehicle.id,
        kind: vehicle.kind,
        label: vehicle.label,
        bearing: location.bearing
      },
      geometry: { type: "Point", coordinates: [location.longitude, location.latitude] }
    });
  }
  return { type: "FeatureCollection", features };
}
