// Flight-deck avionics helpers for the browser flight simulator.
// Heading/altitude hold, checklist state, runway approach indicators and
// local session snapshots are deliberately simple game systems.

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback = 0) =>
  Number.isFinite(Number(value)) ? Number(value) : fallback;
const radians = value => Number(value) * Math.PI / 180;
const degrees = value => Number(value) * 180 / Math.PI;
const normalizeHeading = value => (finite(value) % 360 + 360) % 360;

export function shortestHeadingError(targetDeg, currentDeg) {
  return ((normalizeHeading(targetDeg) - normalizeHeading(currentDeg) + 540) % 360) - 180;
}

export function calculateAutopilotTargets(state = {}, autopilot = {}) {
  const enabled = autopilot.enabled === true && state.onGround === false;
  if (!enabled) return { active: false, targetRoll: null, targetPitch: null, headingErrorDeg: null, altitudeErrorM: null };
  const currentHeadingDeg = normalizeHeading(degrees(finite(state.heading)));
  const headingErrorDeg = shortestHeadingError(autopilot.headingTargetDeg, currentHeadingDeg);
  const altitudeErrorM = finite(autopilot.altitudeTargetM) - finite(state.altitude);
  const headingHold = autopilot.headingHold === true;
  const altitudeHold = autopilot.altitudeHold === true;
  const currentVerticalSpeed = finite(state.verticalSpeed, finite(state.up));
  const targetRoll = headingHold ? clamp(headingErrorDeg * .012 - finite(state.bank) * .15, -.28, .28) : null;
  const targetPitch = altitudeHold ? clamp(altitudeErrorM * .00075 - currentVerticalSpeed * .035, -.18, .18) : null;
  return {
    active: headingHold || altitudeHold,
    targetRoll,
    targetPitch,
    headingErrorDeg,
    altitudeErrorM
  };
}

export function buildAircraftChecklist(state = {}) {
  const onGround = state.onGround !== false;
  const items = [
    { id: "parking-brake", label: "Parking brake set", checked: state.parkingBrake === true, required: true },
    { id: "gear-down", label: "Landing gear down", checked: state.gearDown === true, required: true },
    { id: "flaps", label: "Flaps set for departure", checked: finite(state.flaps) >= 0, required: true },
    { id: "fuel", label: "Fuel available", checked: finite(state.fuelRemaining, 100) > 5, required: true },
    { id: "fuel-valve", label: "Fuel valve open", checked: state.fuelValve !== false, required: true },
    { id: "battery", label: "Battery on", checked: state.batteryOn === true, required: false },
    { id: "master", label: "Master switch on", checked: state.masterOn === true, required: false },
    { id: "magnetos", label: "Magnetos on", checked: finite(state.magnetos) > 0, required: false },
    { id: "engine", label: "Engine running", checked: state.engineRunning === true, required: false },
    { id: "lights", label: "Navigation lights on", checked: state.navLights === true, required: false }
  ];
  return items.map(item => ({
    ...item,
    phase: onGround ? "GROUND" : "AIRBORNE",
    status: item.checked ? "complete" : item.required ? "review" : "optional"
  }));
}

export function calculateRunwayApproachGuidance(position = {}, runway = {}, aircraftAltitudeM = 0) {
  const lat = Number(position.latitude), lon = Number(position.longitude);
  const thresholdLat = Number(runway.latitude ?? runway.lat);
  const thresholdLon = Number(runway.longitude ?? runway.lon);
  const headingDeg = Number(runway.headingDeg ?? runway.heading);
  if (![lat, lon, thresholdLat, thresholdLon, headingDeg].every(Number.isFinite)) return null;
  const meanLat = radians((lat + thresholdLat) * .5);
  const northM = (lat - thresholdLat) * 111195.08;
  const eastM = (lon - thresholdLon) * 111195.08 * Math.cos(meanLat);
  const course = radians(headingDeg);
  const alongTrackM = eastM * Math.sin(course) + northM * Math.cos(course);
  const crossTrackM = eastM * Math.cos(course) - northM * Math.sin(course);
  const distanceToThresholdNm = -alongTrackM / 1852;
  const crossTrackNm = crossTrackM / 1852;
  const elevationM = finite(runway.elevationM, finite(runway.elevationFt) * .3048);
  const desiredAltitudeM = elevationM + Math.max(0, distanceToThresholdNm) * 318 * .3048;
  const altitudeErrorFt = (finite(aircraftAltitudeM) - desiredAltitudeM) / .3048;
  const runwayAhead = distanceToThresholdNm >= 0;
  const onExtendedCentreline = Math.abs(crossTrackNm) <= 1.5;
  const papi = altitudeErrorFt > 250 ? "4 WHITE · HIGH"
    : altitudeErrorFt > 100 ? "3 WHITE · SLIGHTLY HIGH"
    : altitudeErrorFt >= -100 ? "2 WHITE / 2 RED · ON PATH"
    : altitudeErrorFt >= -250 ? "1 WHITE / 3 RED · SLIGHTLY LOW"
    : "4 RED · LOW";
  return {
    headingDeg: normalizeHeading(headingDeg),
    distanceToThresholdNm,
    crossTrackNm,
    desiredAltitudeM,
    altitudeErrorFt,
    runwayAhead,
    onExtendedCentreline,
    withinApproachArea: runwayAhead && distanceToThresholdNm <= 12 && distanceToThresholdNm > 0,
    papi,
    status: !runwayAhead ? "PAST THRESHOLD"
      : !onExtendedCentreline ? "ALIGN WITH RUNWAY"
      : distanceToThresholdNm > 12 ? "EXTENDED CENTRELINE"
      : "APPROACH"
  };
}

export function createFlightSessionSnapshot(state = {}, metadata = {}) {
  const timestamp = finite(metadata.timestamp, Date.now());
  return {
    schemaVersion: 1,
    savedAt: new Date(timestamp).toISOString(),
    airportIdent: String(metadata.airportIdent || "").slice(0, 12),
    aircraftType: String(state.aircraftType || "cessna152").slice(0, 32),
    position: {
      latitude: clamp(finite(state.latitude), -85, 85),
      longitude: ((finite(state.longitude) + 180) % 360 + 360) % 360 - 180,
      altitudeM: clamp(finite(state.altitude), -500, 30000),
      headingDeg: normalizeHeading(degrees(finite(state.heading)))
    },
    systems: {
      fuelRemaining: clamp(finite(state.fuelRemaining, 100), 0, 100),
      gearDown: state.gearDown !== false,
      flaps: clamp(finite(state.flaps), 0, 1),
      parkingBrake: state.parkingBrake !== false,
      navLights: state.navLights === true,
      beaconLights: state.beaconLights === true,
      strobeLights: state.strobeLights === true,
      landingLights: state.landingLights === true
    }
  };
}

export function validateFlightSessionSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || snapshot.schemaVersion !== 1) return false;
  const position = snapshot.position;
  if (!position || !["latitude", "longitude", "altitudeM", "headingDeg"].every(key =>
    Number.isFinite(Number(position[key]))
  )) return false;
  if (Number(position.latitude) < -85 || Number(position.latitude) > 85) return false;
  if (Number(position.longitude) < -180 || Number(position.longitude) > 180) return false;
  return typeof snapshot.aircraftType === "string" && snapshot.aircraftType.length <= 32;
}

export function readFlightSessionSlots(storage, key = "flightSimSavedSessions") {
  try {
    const value = JSON.parse(storage?.getItem(key) || "[]");
    if (!Array.isArray(value)) return [];
    return value.slice(0, 3).map((slot, index) => ({
      slot: index + 1,
      snapshot: validateFlightSessionSnapshot(slot) ? slot : null
    }));
  } catch (_) {
    return [];
  }
}

export function writeFlightSessionSlot(storage, slot, snapshot, key = "flightSimSavedSessions") {
  const slotIndex = Math.round(finite(slot, 1)) - 1;
  if (!storage || slotIndex < 0 || slotIndex > 2 || !validateFlightSessionSnapshot(snapshot)) return false;
  const slots = Array.from({ length: 3 }, (_, index) => readFlightSessionSlots(storage, key)[index]?.snapshot || null);
  slots[slotIndex] = snapshot;
  try {
    storage.setItem(key, JSON.stringify(slots));
    return true;
  } catch (_) {
    return false;
  }
}

export function readFlightSessionSlot(storage, slot, key = "flightSimSavedSessions") {
  const slotIndex = Math.round(finite(slot, 1)) - 1;
  if (!storage || slotIndex < 0 || slotIndex > 2) return null;
  try {
    const slots = JSON.parse(storage.getItem(key) || "[]");
    const snapshot = Array.isArray(slots) ? slots[slotIndex] : null;
    return validateFlightSessionSnapshot(snapshot) ? snapshot : null;
  } catch (_) {
    return null;
  }
}
