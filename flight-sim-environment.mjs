// Shared, low-cost environment state for the browser flight simulator.
// Celestial positions are approximate; local time is explicitly local mean solar time.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const radians = degrees => degrees * Math.PI / 180;
const degrees = radiansValue => radiansValue * 180 / Math.PI;
const wrapDegrees = value => ((value % 360) + 360) % 360;
const wrapLongitude = value => ((value + 180) % 360 + 360) % 360 - 180;
const signedDegrees = value => ((value + 540) % 360) - 180;
const pad2 = value => String(value).padStart(2, "0");

function formatTime(date) {
  return [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()].map(pad2).join(":");
}

function formatDate(date) {
  return [date.getUTCFullYear(), pad2(date.getUTCMonth() + 1), pad2(date.getUTCDate())].join("-");
}

function dayOfYear(date) {
  return Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
    Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000);
}

function getSeason(timestamp, latitude) {
  const month = new Date(timestamp).getUTCMonth() + 1;
  let season = month <= 2 || month === 12 ? "winter"
    : month <= 5 ? "spring"
    : month <= 8 ? "summer" : "autumn";
  return latitude < 0
    ? ({ spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" })[season]
    : season;
}

function horizontalPosition(latitude, declination, hourAngle) {
  const lat = radians(latitude);
  const dec = radians(declination);
  const hour = radians(hourAngle);
  const sinAltitude = clamp(
    Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hour),
    -1, 1
  );
  const altitude = degrees(Math.asin(sinAltitude));
  const azimuth = wrapDegrees(degrees(Math.atan2(
    Math.sin(hour),
    Math.cos(hour) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)
  )) + 180);
  return { altitude, azimuth };
}

function calculateSun(timestamp, latitude, longitude) {
  const date = new Date(timestamp);
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const gamma = (2 * Math.PI / 365) * (dayOfYear(date) - 1 + (hour - 12) / 24);
  const equationOfTime = 229.18 * (
    0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) -
    0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
  );
  const declination = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const solarMinutes = ((hour * 60 + equationOfTime + 4 * longitude) % 1440 + 1440) % 1440;
  const hourAngle = solarMinutes / 4 - 180;
  const position = horizontalPosition(latitude, degrees(declination), hourAngle);
  const julianDay = timestamp / 86400000 + 2440587.5;
  const daysSinceJ2000 = julianDay - 2451545;
  const eclipticLongitude = wrapDegrees(280.46646 + 0.98564736 * daysSinceJ2000);
  return {
    ...position,
    declination: degrees(declination),
    hourAngle,
    eclipticLongitude,
    elevationFactor: Math.max(0, Math.sin(radians(position.altitude)))
  };
}

function calculateMoon(timestamp, latitude, longitude, sunLongitude) {
  // Low-precision orbital elements are sufficient for a visually useful moon direction.
  const julianDay = timestamp / 86400000 + 2440587.5;
  const d = julianDay - 2451543.5;
  const node = radians(125.1228 - 0.0529538083 * d);
  const inclination = radians(5.1454);
  const argument = radians(318.0634 + 0.1643573223 * d);
  const eccentricity = 0.0549;
  const meanAnomaly = radians(wrapDegrees(115.3654 + 13.0649929509 * d));
  let eccentricAnomaly = meanAnomaly;
  for (let i = 0; i < 3; i++) {
    eccentricAnomaly -= (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly) /
      (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  const xv = Math.cos(eccentricAnomaly) - eccentricity;
  const yv = Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomaly);
  const trueAnomaly = Math.atan2(yv, xv);
  const radius = Math.hypot(xv, yv);
  const longitudeFromNode = trueAnomaly + argument;
  const x = radius * (
    Math.cos(node) * Math.cos(longitudeFromNode) -
    Math.sin(node) * Math.sin(longitudeFromNode) * Math.cos(inclination)
  );
  const y = radius * (
    Math.sin(node) * Math.cos(longitudeFromNode) +
    Math.cos(node) * Math.sin(longitudeFromNode) * Math.cos(inclination)
  );
  const z = radius * Math.sin(longitudeFromNode) * Math.sin(inclination);
  const eclipticLongitude = wrapDegrees(degrees(Math.atan2(y, x)));
  const eclipticLatitude = degrees(Math.atan2(z, Math.hypot(x, y)));
  const obliquity = radians(23.4393 - 3.563e-7 * d);
  const lon = radians(eclipticLongitude);
  const lat = radians(eclipticLatitude);
  const rightAscension = wrapDegrees(degrees(Math.atan2(
    Math.sin(lon) * Math.cos(obliquity) - Math.tan(lat) * Math.sin(obliquity),
    Math.cos(lon)
  )));
  const declination = degrees(Math.asin(clamp(
    Math.sin(lat) * Math.cos(obliquity) + Math.cos(lat) * Math.sin(obliquity) * Math.sin(lon),
    -1, 1
  )));
  const t = (julianDay - 2451545) / 36525;
  const sidereal = wrapDegrees(
    280.46061837 + 360.98564736629 * (julianDay - 2451545) +
    0.000387933 * t * t - t * t * t / 38710000
  );
  const hourAngle = signedDegrees(sidereal + longitude - rightAscension);
  const position = horizontalPosition(latitude, declination, hourAngle);
  const elongation = signedDegrees(eclipticLongitude - sunLongitude);
  return {
    ...position,
    declination,
    hourAngle,
    phaseAngle: Math.abs(elongation),
    illumination: clamp((1 - Math.cos(radians(elongation))) / 2, 0, 1),
    eclipticLongitude
  };
}

function formatSolarZone(offsetMinutes) {
  const sign = offsetMinutes < 0 ? "-" : "+";
  const absolute = Math.abs(offsetMinutes);
  return "UTC" + sign + pad2(Math.floor(absolute / 60)) + ":" + pad2(absolute % 60) +
    " (local mean solar time)";
}

function cleanWindProfile(profile, fallback) {
  if (!Array.isArray(profile)) return fallback;
  return profile.slice(0, 8).map(level => ({
    altitudeM: clamp(finite(level?.altitudeM, 0), 0, 30000),
    speedMps: clamp(finite(level?.speedMps, 0), 0, 150),
    directionDeg: wrapDegrees(finite(level?.directionDeg, 0))
  })).sort((a, b) => a.altitudeM - b.altitudeM);
}

export function createFlightEnvironment(initial = {}) {
  const data = {
    latitude: clamp(finite(initial.latitude, 47.4438), -90, 90),
    longitude: wrapLongitude(finite(initial.longitude, -122.3088)),
    altitudeM: finite(initial.altitudeM, 0),
    timestamp: finite(initial.timestamp, Date.now()),
    timeMode: initial.timeMode === "manual" ? "manual" : "realtime",
    paused: Boolean(initial.paused),
    timeScale: clamp(finite(initial.timeScale, 1), 0, 120),
    worldDate: "",
    localDate: "",
    localTime: "",
    utcTime: "",
    timeZone: "",
    timeZoneOffsetMinutes: 0,
    season: "winter",
    seasonMode: "auto",
    sun: { altitude: 0, azimuth: 0, declination: 0, hourAngle: 0, elevationFactor: 0 },
    moon: { altitude: 0, azimuth: 0, declination: 0, hourAngle: 0, phaseAngle: 0, illumination: 0 },
    condition: "clear",
    windSpeedMps: 0,
    windSpeedKnots: 0,
    windDirectionDeg: 270,
    windVector: { x: 0, y: 0, z: 0 },
    windAltitudeProfile: [],
    temperatureC: 15,
    pressureHpa: 1013.25,
    humidityPct: 50,
    visibilityKm: 70,
    cloudCoveragePct: 35,
    cloudType: "mixed",
    cloudBaseM: 2000,
    cloudTopM: 6000,
    cloudMovement: { x: 0, y: 0, z: 0 },
    precipitation: "none",
    precipitationMode: "none",
    weatherIntensity: 0,
    stormActivityPct: 0,
    turbulence: 0
  };

  function recalculateTimeAndSky() {
    const utc = new Date(data.timestamp);
    if (!Number.isFinite(utc.getTime())) data.timestamp = Date.now();
    const validUtc = new Date(data.timestamp);
    data.worldDate = formatDate(validUtc);
    data.utcTime = formatTime(validUtc);
    data.timeZoneOffsetMinutes = Math.round(data.longitude * 4);
    const localSolarDate = new Date(data.timestamp + data.timeZoneOffsetMinutes * 60000);
    data.localDate = formatDate(localSolarDate);
    data.localTime = formatTime(localSolarDate);
    data.timeZone = formatSolarZone(data.timeZoneOffsetMinutes);
    if (data.seasonMode === "auto") data.season = getSeason(data.timestamp, data.latitude);
    data.sun = calculateSun(data.timestamp, data.latitude, data.longitude);
    data.moon = calculateMoon(data.timestamp, data.latitude, data.longitude, data.sun.eclipticLongitude);
  }

  function snapshot() {
    return {
      ...data,
      sun: { ...data.sun },
      moon: { ...data.moon },
      windVector: { ...data.windVector },
      windAltitudeProfile: data.windAltitudeProfile.map(level => ({ ...level })),
      cloudMovement: { ...data.cloudMovement }
    };
  }

  function updateLocation(patch = {}) {
    data.latitude = clamp(finite(patch.latitude, data.latitude), -90, 90);
    data.longitude = wrapLongitude(finite(patch.longitude, data.longitude));
    data.altitudeM = finite(patch.altitudeM, data.altitudeM);
    recalculateTimeAndSky();
    return snapshot();
  }

  function updateTime(patch = {}) {
    if (Object.prototype.hasOwnProperty.call(patch, "timestamp")) {
      const value = patch.timestamp instanceof Date ? patch.timestamp.getTime() : Number(patch.timestamp);
      if (Number.isFinite(value)) data.timestamp = value;
    }
    if (patch.mode === "manual" || patch.mode === "realtime") data.timeMode = patch.mode;
    if (Object.prototype.hasOwnProperty.call(patch, "paused")) data.paused = Boolean(patch.paused);
    if (Object.prototype.hasOwnProperty.call(patch, "timeScale")) {
      data.timeScale = clamp(finite(patch.timeScale, data.timeScale), 0, 120);
    }
    recalculateTimeAndSky();
    return snapshot();
  }

  function advanceTime(deltaSeconds = 1) {
    const delta = clamp(finite(deltaSeconds, 0), 0, 60);
    if (data.timeMode === "realtime") data.timestamp = Date.now();
    else if (!data.paused && delta > 0) data.timestamp += delta * data.timeScale * 1000;
    recalculateTimeAndSky();
    return snapshot();
  }

  function updateWeather(patch = {}) {
    if (typeof patch.condition === "string") data.condition = patch.condition.slice(0, 40);
    if (Object.prototype.hasOwnProperty.call(patch, "windSpeedKnots")) {
      data.windSpeedKnots = clamp(finite(patch.windSpeedKnots, data.windSpeedKnots), 0, 300);
      data.windSpeedMps = data.windSpeedKnots * 0.514444;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "windSpeedMps")) {
      data.windSpeedMps = clamp(finite(patch.windSpeedMps, data.windSpeedMps), 0, 150);
      data.windSpeedKnots = data.windSpeedMps / 0.514444;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "windDirectionDeg")) {
      data.windDirectionDeg = wrapDegrees(finite(patch.windDirectionDeg, data.windDirectionDeg));
    }
    if (Object.prototype.hasOwnProperty.call(patch, "turbulence")) {
      data.turbulence = clamp(finite(patch.turbulence, data.turbulence), 0, 1);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cloudCoveragePct")) {
      data.cloudCoveragePct = clamp(finite(patch.cloudCoveragePct, data.cloudCoveragePct), 0, 100);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cloudType") &&
        ["mixed", "cirrus", "cumulus", "stratocumulus", "stratus", "altostratus", "cumulonimbus"].includes(patch.cloudType)) {
      data.cloudType = patch.cloudType;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cloudBaseM")) {
      data.cloudBaseM = clamp(finite(patch.cloudBaseM, data.cloudBaseM), 0, 20000);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cloudTopM")) {
      data.cloudTopM = clamp(finite(patch.cloudTopM, data.cloudTopM), data.cloudBaseM, 30000);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "visibilityKm")) {
      data.visibilityKm = clamp(finite(patch.visibilityKm, data.visibilityKm), 0.05, 100);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "precipitation") &&
        ["none", "auto", "rain", "snow", "mixed"].includes(patch.precipitation)) {
      data.precipitationMode = patch.precipitation;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "weatherIntensity")) {
      data.weatherIntensity = clamp(finite(patch.weatherIntensity, data.weatherIntensity), 0, 1);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "stormActivityPct")) {
      data.stormActivityPct = clamp(finite(patch.stormActivityPct, data.stormActivityPct), 0, 100);
    }
    data.precipitation = data.precipitationMode === "auto"
      ? (data.temperatureC <= 1 ? "snow" : "rain")
      : data.precipitationMode;
    const direction = radians(data.windDirectionDeg);
    data.windVector = {
      x: Math.sin(direction) * data.windSpeedMps,
      y: 0,
      z: Math.cos(direction) * data.windSpeedMps
    };
    data.windAltitudeProfile = cleanWindProfile(patch.windAltitudeProfile, [
      { altitudeM: 0, speedMps: data.windSpeedMps, directionDeg: data.windDirectionDeg },
      { altitudeM: 3000, speedMps: data.windSpeedMps, directionDeg: data.windDirectionDeg },
      { altitudeM: 6000, speedMps: data.windSpeedMps, directionDeg: data.windDirectionDeg }
    ]);
    data.cloudMovement = { ...data.windVector };
    return snapshot();
  }

  function updateAtmosphere(patch = {}) {
    if (Object.prototype.hasOwnProperty.call(patch, "temperatureC")) {
      data.temperatureC = clamp(finite(patch.temperatureC, data.temperatureC), -100, 60);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "pressureHpa")) {
      data.pressureHpa = clamp(finite(patch.pressureHpa, data.pressureHpa), 100, 1100);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "humidityPct")) {
      data.humidityPct = clamp(finite(patch.humidityPct, data.humidityPct), 0, 100);
    }
    if (data.precipitationMode === "auto") data.precipitation = data.temperatureC <= 1 ? "snow" : "rain";
    if (Object.prototype.hasOwnProperty.call(patch, "visibilityKm")) {
      data.visibilityKm = clamp(finite(patch.visibilityKm, data.visibilityKm), 0.05, 100);
    }
    return snapshot();
  }

  function updateSeason(season = "auto") {
    if (season === "auto" || season == null) {
      data.seasonMode = "auto";
      data.season = getSeason(data.timestamp, data.latitude);
    } else if (["spring", "summer", "autumn", "winter"].includes(season)) {
      data.seasonMode = "manual";
      data.season = season;
    }
    return snapshot();
  }

  recalculateTimeAndSky();
  updateWeather({});
  return {
    getCurrentEnvironment: snapshot,
    updateLocation,
    updateTime,
    updateWeather,
    updateAtmosphere,
    updateSeason,
    advanceTime
  };
}
