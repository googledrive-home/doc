// Lightweight local traffic, route guidance, simulated ATC and flight-recorder helpers.
// All functions are deterministic/pure except the small recorder object passed by the caller.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const radians = value => Number(value) * Math.PI / 180;
const degrees = value => Number(value) * 180 / Math.PI;
const EARTH_KM = 6371.0088;
const EARTH_NM = 3440.065;
const KNOTS_PER_MPS = 1.943844492;

function normalizeLongitude(value) {
  return ((finite(value) + 180) % 360 + 360) % 360 - 180;
}

export function greatCircleDistanceKm(a, b) {
  if (!a || !b) return NaN;
  const lat1 = radians(a.latitude), lat2 = radians(b.latitude);
  const dLat = lat2 - lat1;
  const dLon = radians(normalizeLongitude(b.longitude - a.longitude));
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return EARTH_KM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function initialBearingDegrees(a, b) {
  if (!a || !b) return NaN;
  const lat1 = radians(a.latitude), lat2 = radians(b.latitude);
  const dLon = radians(normalizeLongitude(b.longitude - a.longitude));
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (degrees(Math.atan2(y, x)) + 360) % 360;
}

function destinationPoint(origin, bearingDeg, distanceKm) {
  const angular = Math.max(0, distanceKm) / EARTH_KM;
  const bearing = radians(bearingDeg);
  const lat1 = radians(origin.latitude);
  const lon1 = radians(origin.longitude);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) +
    Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing)
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
    Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2)
  );
  return { latitude: degrees(lat2), longitude: normalizeLongitude(degrees(lon2)) };
}

function makeRandom(seed) {
  let value = (Math.round(finite(seed, 0x51a7)) >>> 0) || 0x51a7;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function createSimulationTrafficFleet(options = {}) {
  const centre = {
    latitude: clamp(finite(options.latitude), -85, 85),
    longitude: normalizeLongitude(options.longitude)
  };
  const groundAltitudeM = clamp(finite(options.groundAltitudeM), -500, 9000);
  const count = Math.round(clamp(finite(options.count, 4), 0, 8));
  const random = makeRandom(options.seed);
  const types = [
    { kind: "LIGHT", minSpeedKt: 78, maxSpeedKt: 112, minAltitudeM: 350, maxAltitudeM: 1100 },
    { kind: "TURBOPROP", minSpeedKt: 135, maxSpeedKt: 205, minAltitudeM: 550, maxAltitudeM: 1600 },
    { kind: "REGIONAL", minSpeedKt: 205, maxSpeedKt: 275, minAltitudeM: 850, maxAltitudeM: 2100 },
    { kind: "AIRLINER", minSpeedKt: 250, maxSpeedKt: 330, minAltitudeM: 1200, maxAltitudeM: 2600 }
  ];
  const fleet = [];
  for (let index = 0; index < count; index++) {
    const type = types[index % types.length];
    const radiusKm = 9 + random() * 25;
    const angleRad = random() * Math.PI * 2;
    const direction = random() > .5 ? 1 : -1;
    const speedKnots = type.minSpeedKt + random() * (type.maxSpeedKt - type.minSpeedKt);
    const altitudeAglM = type.minAltitudeM + random() * (type.maxAltitudeM - type.minAltitudeM);
    const amplitudeM = 12 + random() * 42;
    const phase = random() * Math.PI * 2;
    const angularSpeedRad = (speedKnots / KNOTS_PER_MPS) / (radiusKm * 1000);
    const radialBearing = degrees(angleRad);
    const position = destinationPoint(centre, radialBearing, radiusKm);
    fleet.push({
      id: "sim-traffic-" + (index + 1),
      callsign: "SIM" + String(410 + index),
      kind: type.kind,
      centreLatitude: centre.latitude,
      centreLongitude: centre.longitude,
      radiusKm,
      angleRad,
      direction,
      angularSpeedRad,
      speedKnots,
      altitudeAglM,
      altitudeAmplitudeM: amplitudeM,
      altitudePhase: phase,
      groundAltitudeM,
      latitude: position.latitude,
      longitude: position.longitude,
      headingDeg: (radialBearing + direction * 90 + 360) % 360,
      altitudeM: groundAltitudeM + altitudeAglM + Math.sin(phase) * amplitudeM,
      verticalSpeedMps: 0
    });
  }
  return fleet;
}

export function stepSimulationTrafficFleet(fleet, deltaSeconds = 0) {
  const dt = clamp(finite(deltaSeconds), 0, 5);
  for (const aircraft of fleet || []) {
    if (!aircraft) continue;
    aircraft.angleRad = (finite(aircraft.angleRad) +
      finite(aircraft.angularSpeedRad) * dt * finite(aircraft.direction, 1)) % (Math.PI * 2);
    const radialBearing = (degrees(aircraft.angleRad) + 360) % 360;
    const position = destinationPoint(
      { latitude: aircraft.centreLatitude, longitude: aircraft.centreLongitude },
      radialBearing,
      aircraft.radiusKm
    );
    aircraft.latitude = position.latitude;
    aircraft.longitude = position.longitude;
    aircraft.headingDeg = (radialBearing + finite(aircraft.direction, 1) * 90 + 360) % 360;
    const phase = aircraft.angleRad * 2 + finite(aircraft.altitudePhase);
    aircraft.altitudeM = finite(aircraft.groundAltitudeM) +
      finite(aircraft.altitudeAglM) + Math.sin(phase) * finite(aircraft.altitudeAmplitudeM);
    aircraft.verticalSpeedMps = Math.cos(phase) * finite(aircraft.altitudeAmplitudeM) *
      finite(aircraft.angularSpeedRad) * 2 * finite(aircraft.direction, 1);
  }
  return fleet || [];
}

export function createSimulationTrafficGeoJson(fleet = []) {
  return {
    type: "FeatureCollection",
    features: (fleet || []).filter(item =>
      Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
    ).map(item => ({
      type: "Feature",
      id: item.id,
      properties: {
        callsign: String(item.callsign || "SIM").slice(0, 12),
        kind: String(item.kind || "AIRCRAFT").slice(0, 16),
        headingDeg: finite(item.headingDeg),
        altitudeM: finite(item.altitudeM),
        speedKnots: finite(item.speedKnots)
      },
      geometry: { type: "Point", coordinates: [item.longitude, item.latitude] }
    }))
  };
}

export function buildFlightNavigationSolution(input = {}) {
  const current = input.current;
  const departure = input.departure;
  const destination = input.destination;
  if (![current, departure, destination].every(point =>
    point && Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude))
  )) return null;

  const routeBearingDeg = initialBearingDegrees(departure, destination);
  const distanceKm = greatCircleDistanceKm(departure, destination);
  const distanceNm = distanceKm * 0.539956803;
  const bearingToDestinationDeg = initialBearingDegrees(current, destination);
  const fromDepartureKm = greatCircleDistanceKm(departure, current);
  const fromDepartureBearing = radians(initialBearingDegrees(departure, current));
  const routeBearing = radians(routeBearingDeg);
  const crossTrackAngle = Math.asin(clamp(
    Math.sin(fromDepartureKm / EARTH_KM) * Math.sin(fromDepartureBearing - routeBearing),
    -1, 1
  ));
  const alongTrackAngle = Math.atan2(
    Math.sin(fromDepartureKm / EARTH_KM) * Math.cos(fromDepartureBearing - routeBearing),
    Math.cos(fromDepartureKm / EARTH_KM)
  );
  const groundSpeedKnots = Math.max(0, finite(input.groundSpeedKnots));
  const remainingKm = greatCircleDistanceKm(current, destination);
  return {
    routeBearingDeg,
    bearingToDestinationDeg,
    distanceNm,
    remainingNm: remainingKm * 0.539956803,
    crossTrackNm: crossTrackAngle * EARTH_NM,
    alongTrackNm: alongTrackAngle * EARTH_NM,
    etaMinutes: groundSpeedKnots > 5 ? (remainingKm * 0.539956803 / groundSpeedKnots) * 60 : null
  };
}

export function deriveFlightPhase(state = {}) {
  const onGround = state.onGround !== false;
  const groundSpeedMps = Math.max(0, finite(state.groundSpeed));
  if (!onGround) return "AIRBORNE";
  return groundSpeedMps > 1.25 ? "TAXI" : "PARKED";
}

export function createSimAtcMessage(event, airportIdent = "LOCAL") {
  const ident = String(airportIdent || "LOCAL").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 8) || "LOCAL";
  const messages = {
    PARKED: "SIM ATC · " + ident + " — Aircraft parked. Simulated ground traffic is standing by.",
    TAXI: "SIM ATC · " + ident + " — Taxi movement detected. Keep the mapped service area clear in this simulation.",
    TAKEOFF: "SIM ATC · " + ident + " — Take-off detected. Nearby traffic is simulated and shown on the OPS radar.",
    AIRBORNE: "SIM ATC · " + ident + " — Airborne. Navigation guidance is tracking the selected direct route.",
    LANDING: "SIM ATC · " + ident + " — Landing detected. Ground activity remains a visual simulation.",
    STOPPED: "SIM ATC · " + ident + " — Aircraft stopped."
  };
  return messages[String(event || "").toUpperCase()] || messages.AIRBORNE;
}

export function createFlightRecorder(options = {}) {
  const maxSamples = Math.round(clamp(finite(options.maxSamples, 3600), 60, 14400));
  const maxEvents = Math.round(clamp(finite(options.maxEvents, 120), 10, 500));
  return { maxSamples, maxEvents, samples: [], events: [], lastSampleAt: -Infinity };
}

export function recordFlightTelemetry(recorder, state = {}, timestamp = Date.now()) {
  if (!recorder || !Array.isArray(recorder.samples)) return false;
  const time = finite(timestamp, Date.now());
  const intervalMs = Math.round(clamp(finite(recorder.sampleIntervalMs, 1000), 250, 10000));
  if (time - recorder.lastSampleAt < intervalMs) return false;
  const sample = {
    timestamp: time,
    latitude: clamp(finite(state.latitude), -90, 90),
    longitude: normalizeLongitude(state.longitude),
    altitudeM: finite(state.altitude),
    aglM: finite(state.agl),
    airspeedKt: Math.max(0, finite(state.airspeed) * KNOTS_PER_MPS),
    groundSpeedKt: Math.max(0, finite(state.groundSpeed) * KNOTS_PER_MPS),
    headingDeg: (finite(state.heading) * 180 / Math.PI + 360) % 360,
    verticalSpeedMps: finite(state.verticalSpeed),
    engineRpm: Math.max(0, finite(state.rpm)),
    fuelPct: clamp(finite(state.fuelRemaining, 100), 0, 100),
    throttlePct: clamp(finite(state.throttle) * 100, 0, 100),
    phase: deriveFlightPhase(state)
  };
  recorder.samples.push(sample);
  if (recorder.samples.length > recorder.maxSamples) {
    recorder.samples.splice(0, recorder.samples.length - recorder.maxSamples);
  }
  recorder.lastSampleAt = time;
  return true;
}

export function addFlightRecorderEvent(recorder, message, timestamp = Date.now()) {
  if (!recorder || !Array.isArray(recorder.events)) return false;
  recorder.events.push({ timestamp: finite(timestamp, Date.now()), message: String(message || "").slice(0, 240) });
  if (recorder.events.length > recorder.maxEvents) {
    recorder.events.splice(0, recorder.events.length - recorder.maxEvents);
  }
  return true;
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  return '"' + text.replace(/"/g, '""') + '"';
}

export function buildFlightRecorderCsv(recorder) {
  const samples = Array.isArray(recorder?.samples) ? recorder.samples : [];
  const header = [
    "timestamp_utc", "latitude_deg", "longitude_deg", "altitude_msl_m", "altitude_agl_m",
    "airspeed_kt", "ground_speed_kt", "heading_deg", "vertical_speed_mps",
    "engine_rpm", "fuel_percent", "throttle_percent", "phase"
  ];
  const rows = samples.map(sample => [
    new Date(sample.timestamp).toISOString(),
    sample.latitude, sample.longitude, sample.altitudeM, sample.aglM,
    sample.airspeedKt, sample.groundSpeedKt, sample.headingDeg, sample.verticalSpeedMps,
    sample.engineRpm, sample.fuelPct, sample.throttlePct, sample.phase
  ].map(csvCell).join(","));
  return [header.map(csvCell).join(","), ...rows].join("\n");
}

export function buildFlightRecorderTrackGeoJson(recorder, maxPoints = 1800) {
  const samples = Array.isArray(recorder?.samples) ? recorder.samples : [];
  const cap = Math.round(clamp(finite(maxPoints, 1800), 2, 2400));
  const stride = Math.max(1, Math.ceil(samples.length / cap));
  const coordinates = samples.filter((_, index) => index % stride === 0)
    .map(sample => [sample.longitude, sample.latitude])
    .filter(point => point.every(Number.isFinite));
  const last = samples[samples.length - 1];
  if (last && Number.isFinite(last.longitude) && Number.isFinite(last.latitude)) {
    const finalPoint = [last.longitude, last.latitude];
    const previous = coordinates[coordinates.length - 1];
    if (!previous || previous[0] !== finalPoint[0] || previous[1] !== finalPoint[1]) coordinates.push(finalPoint);
  }
  return {
    type: "FeatureCollection",
    features: coordinates.length >= 2 ? [{
      type: "Feature",
      properties: { kind: "recorded-flight-track", points: coordinates.length },
      geometry: { type: "LineString", coordinates }
    }] : []
  };
}
