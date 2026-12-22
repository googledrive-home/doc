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

export function shouldRetainTerrainSampleDuringProjectionHandoff(input = {}) {
  const sampledHeight = Number(input.sampledHeight);
  const previousHeight = Number(input.previousHeight);
  const distanceMetres = Number(input.distanceMetres);
  const now = Number(input.now);
  const graceUntil = Number(input.graceUntil);
  const threshold = clamp(finite(input.discontinuityThresholdM, 18), 1, 200);
  if (![sampledHeight, previousHeight, distanceMetres, now, graceUntil].every(Number.isFinite)) return false;
  if (now > graceUntil || distanceMetres > 600) return false;
  const transientZero = sampledHeight <= 0.01 && previousHeight > 10;
  const abruptTileJump = Math.abs(sampledHeight - previousHeight) > threshold;
  return transientZero || abruptTileJump;
}

function isClosedRing(coords) {
  return Array.isArray(coords) && coords.length >= 4 &&
    coords[0][0] === coords[coords.length - 1][0] &&
    coords[0][1] === coords[coords.length - 1][1];
}

function readGeometry(element, maxPoints = 160) {
  if (!Array.isArray(element?.geometry) || element.geometry.length < 2 || element.geometry.length > maxPoints) return null;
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
  if (["office", "skyscraper", "highrise", "tower"].includes(building) || tags.office) return "office";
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
  const maxFeatures = Math.round(clamp(finite(options.maxFeatures, 900), 1, 3500));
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
    const skyscraper = ["skyscraper", "highrise", "tower"].includes(String(tags.building || "").toLowerCase());
    const defaultHeight = skyscraper ? 84 : kind === "apartments" ? 18 : kind === "office" ? 16 :
      kind === "industrial" ? 8 : kind === "landmark" ? 24 : 7.5;
    const height = clamp(Number.isFinite(explicitHeight) ? explicitHeight : (levels > 0 ? levels * 3.15 : defaultHeight), 3, 420);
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
  const water = [], rivers = [], beaches = [], coastlines = [], cliffs = [];
  for (const element of elements || []) {
    if (element?.type !== "way") continue;
    const tags = element.tags || {};
    const natural = String(tags.natural || "");
    const coords = readGeometry(element, natural === "coastline" ? 700 : 160);
    if (!coords) continue;
    const centre = {
      latitude: coords.reduce((sum, point) => sum + point[1], 0) / coords.length,
      longitude: coords.reduce((sum, point) => sum + point[0], 0) / coords.length
    };
    if (approximateDistanceMetres(centre.latitude, centre.longitude, centreLat, centreLon) > radiusMetres) continue;
    if (natural === "coastline" && coords.length >= 2) {
      coastlines.push({
        type:"Feature",properties:{kind:"coastline"},
        geometry:{type:"LineString",coordinates:coords}
      });
    } else if (natural === "cliff" && coords.length >= 2) {
      cliffs.push({
        type:"Feature",properties:{kind:"cliff"},
        geometry:{type:"LineString",coordinates:coords}
      });
    } else if (natural === "beach" && isClosedRing(coords)) {
      beaches.push({ type: "Feature", properties: { kind: "beach" }, geometry: { type: "Polygon", coordinates: [coords] } });
    } else if ((natural === "water" || tags.water || tags.landuse === "reservoir") && isClosedRing(coords)) {
      water.push({ type: "Feature", properties: { kind: String(tags.water || tags.natural || tags.landuse) }, geometry: { type: "Polygon", coordinates: [coords] } });
    } else if (["river", "canal", "stream", "ditch"].includes(tags.waterway)) {
      rivers.push({ type: "Feature", properties: { kind: tags.waterway }, geometry: { type: "LineString", coordinates: coords } });
    }
  }
  return {
    water: { type: "FeatureCollection", features: water.slice(0, 180) },
    rivers: { type: "FeatureCollection", features: rivers.slice(0, 180) },
    beaches: { type: "FeatureCollection", features: beaches.slice(0, 80) },
    coastlines: { type: "FeatureCollection", features: coastlines.slice(0, 140) },
    cliffs: { type: "FeatureCollection", features: cliffs.slice(0, 100) }
  };
}


function offsetSurfacePath(coords, widthMetres, latitude) {
  const latScale = 111320;
  const lonScale = 111320 * Math.max(0.12, Math.cos(radians(latitude)));
  const points = coords.map(([lon, lat]) => ({ x: lon * lonScale, y: lat * latScale }));
  const left = [], right = [];
  for (let i = 0; i < points.length; i++) {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    let dx = after.x - before.x, dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    dx /= length; dy /= length;
    const ox = -dy * widthMetres * 0.5, oy = dx * widthMetres * 0.5;
    left.push([(points[i].x + ox) / lonScale, (points[i].y + oy) / latScale]);
    right.push([(points[i].x - ox) / lonScale, (points[i].y - oy) / latScale]);
  }
  const ring = left.concat(right.reverse());
  ring.push(ring[0]);
  return ring;
}

function approximateCentreline(coords, latitude) {
  const latScale = 111320, lonScale = 111320 * Math.max(0.12, Math.cos(radians(latitude)));
  const points = coords.slice(0, -1).map(([lon, lat]) => ({ x: lon * lonScale, y: lat * latScale }));
  if (points.length < 3) return coords;
  const mx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const my = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let xx = 0, yy = 0, xy = 0;
  for (const point of points) {
    const x = point.x - mx, y = point.y - my;
    xx += x * x; yy += y * y; xy += x * y;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const along = points.map(point => (point.x - mx) * ux + (point.y - my) * uy);
  const across = points.map(point => -(point.x - mx) * uy + (point.y - my) * ux);
  const low = Math.min(...along), high = Math.max(...along);
  const mid = (Math.min(...across) + Math.max(...across)) * 0.5;
  return [
    [mx + (ux * low - uy * mid), my + (uy * low + ux * mid)],
    [mx + (ux * high - uy * mid), my + (uy * high + ux * mid)]
  ].map(([x, y]) => [x / lonScale, y / latScale]);
}

export function parseOsmAirportElements(elements, options = {}) {
  const centreLat = clamp(finite(options.centreLat), -89.9, 89.9);
  const centreLon = clamp(finite(options.centreLon), -180, 180);
  const radiusMetres = clamp(finite(options.radiusMetres, 5200), 500, 10000);
  const maxFeatures = Math.round(clamp(finite(options.maxFeatures, 400), 50, 1600));
  const surfaces = [], centres = [], buildings = [], stands = [], thresholds = [], holding = [], bridges = [];
  const inside = (latitude, longitude) =>
    approximateDistanceMetres(latitude, longitude, centreLat, centreLon) <= radiusMetres;

  for (const element of elements || []) {
    const tags = element?.tags || {};
    if (element?.type === "node" && Number.isFinite(Number(element.lat)) && Number.isFinite(Number(element.lon))) {
      const latitude = Number(element.lat), longitude = Number(element.lon);
      if (!inside(latitude, longitude)) continue;
      if (["parking_position", "aircraft_stand", "gate"].includes(tags.aeroway)) {
        stands.push({
          type: "Feature",
          properties: {
            id: String(element.id ?? stands.length),
            kind: tags.aeroway,
            ref: String(tags.ref || tags.name || "").slice(0, 12)
          },
          geometry: { type: "Point", coordinates: [longitude, latitude] }
        });
      } else if (tags.aeroway === "holding_position") {
        holding.push({
          type: "Feature",
          properties: { id: String(element.id ?? holding.length), ref: String(tags.ref || "").slice(0, 12) },
          geometry: { type: "Point", coordinates: [longitude, latitude] }
        });
      }
      continue;
    }

    if (element?.type !== "way") continue;
    const coords = readGeometry(element);
    if (!coords) continue;
    const firstPoint = coords[Math.floor(coords.length / 2)];
    if (!inside(firstPoint[1], firstPoint[0])) continue;
    const aeroway = String(tags.aeroway || "");

    if (["runway", "taxiway", "apron", "helipad", "parking_position"].includes(aeroway)) {
      const rawWidth = parseMetres(tags.width);
      const defaultWidth = aeroway === "runway" ? 42 : aeroway === "taxiway" ? 18 : 0;
      const width = clamp(Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : defaultWidth,
        aeroway === "runway" ? 18 : 5, aeroway === "runway" ? 100 : 80);
      const closed = isClosedRing(coords);
      let ring = null;
      let centreline = null;
      if (aeroway === "runway" || aeroway === "taxiway") {
        if (closed) {
          ring = coords;
          centreline = approximateCentreline(coords, centreLat);
        } else {
          ring = offsetSurfacePath(coords, width, centreLat);
          centreline = coords;
        }
      } else if (closed) {
        ring = coords;
      }

      const feature = {
        type: "Feature",
        properties: {
          id: String(element.id ?? surfaces.length),
          kind: aeroway,
          ref: String(tags.ref || tags.name || "").slice(0, 16),
          surface: String(tags.surface || (aeroway === "helipad" ? "concrete" : "asphalt")).toLowerCase(),
          width
        },
        geometry: { type: "Polygon", coordinates: [ring || coords] }
      };
      if (ring) surfaces.push(feature);
      if (centreline) {
        centres.push({
          type: "Feature",
          properties: { id: String(element.id ?? centres.length), kind: aeroway, ref: feature.properties.ref },
          geometry: { type: "LineString", coordinates: centreline }
        });
        if (aeroway === "runway") {
          const ends = [centreline[0], centreline[centreline.length - 1]];
          ends.forEach((point, index) => thresholds.push({
            type: "Feature",
            properties: {
              id: String(element.id ?? thresholds.length) + "-" + index,
              kind: index === 0 ? "threshold" : "runway_end",
              ref: feature.properties.ref
            },
            geometry: { type: "Point", coordinates: point }
          }));
        }
      }
      continue;
    }

    if (aeroway === "jet_bridge" && coords.length >= 2) {
      bridges.push({
        type: "Feature",
        properties: { id: String(element.id ?? bridges.length), kind: "jet_bridge" },
        geometry: { type: "LineString", coordinates: coords }
      });
      continue;
    }

    const buildingTag = String(tags.building || "").toLowerCase();
    const amenity = String(tags.amenity || "").toLowerCase();
    const kind = buildingTag === "hangar" || tags.aeroway === "hangar" ? "hangar"
      : buildingTag === "terminal" || amenity === "terminal" || tags.aeroway === "terminal" ? "terminal"
      : buildingTag === "control_tower" || tags.aeroway === "control_tower" ? "tower"
      : buildingTag === "fire_station" || tags.aeroway === "fire_station" || amenity === "fire_station" ? "fire_station"
      : ["cargo", "warehouse", "industrial"].includes(buildingTag) || tags.aeroway === "cargo" ? "cargo"
      : ["operations", "service"].includes(buildingTag) || amenity === "administrative" ? "operations"
      : null;
    if (kind && isClosedRing(coords)) {
      const explicit = parseMetres(tags.height);
      const levels = clamp(finite(tags["building:levels"], 1), 1, 12);
      const defaultHeight = kind === "tower" ? 32 : kind === "terminal" ? 10 : kind === "hangar" ? 8 : 6;
      buildings.push({
        type: "Feature",
        properties: {
          id: String(element.id ?? buildings.length),
          kind,
          name: String(tags.name || "").slice(0, 64),
          ref: String(tags.ref || "").slice(0, 12),
          height: clamp(Number.isFinite(explicit) ? explicit : Math.max(defaultHeight, levels * 3.4), 4, 80),
          levels
        },
        geometry: { type: "Polygon", coordinates: [coords] }
      });
    }
  }

  const cap = list => list.slice(0, maxFeatures);
  return {
    surfaces: { type: "FeatureCollection", features: cap(surfaces) },
    centres: { type: "FeatureCollection", features: cap(centres) },
    buildings: { type: "FeatureCollection", features: cap(buildings) },
    stands: { type: "FeatureCollection", features: cap(stands) },
    thresholds: { type: "FeatureCollection", features: cap(thresholds) },
    holding: { type: "FeatureCollection", features: cap(holding) },
    bridges: { type: "FeatureCollection", features: cap(bridges) }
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
