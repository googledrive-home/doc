// Shared, low-cost atmosphere calculations and scene effects for Parts 5–9.
// All geographic fields are deterministic and sampled at a bounded cadence.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const radians = degrees => degrees * Math.PI / 180;
const smoothstep = (a, b, value) => {
  const t = clamp((value - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrapLongitude = value => ((value + 540) % 360) - 180;
const hash = value => {
  const text = String(value);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
};

export function calculateThunderDelay(distanceKm) {
  return clamp((Number(distanceKm) || 0) * 2.9, 0, 12);
}

export function calculateStormEffects(environment = {}, latitude = 0, longitude = 0, altitudeM = 0, timestamp = 0) {
  const explicit = clamp(Number(environment.stormActivityPct) || 0, 0, 100) / 100;
  const condition = String(environment.condition || "").toLowerCase();
  const implied = condition.includes("thunder") || condition.includes("storm")
    ? 0.65 : environment.cloudType === "cumulonimbus" ? 0.35 : 0;
  const activity = Math.max(explicit, implied);
  if (activity < 0.015) {
    return { intensity: 0, turbulence: 0, distanceKm: Infinity, gust: { x: 0, y: 0, z: 0 }, centreOffsetEastM: 0, centreOffsetNorthM: 0 };
  }

  // Stable 0.18-degree cells keep storm locations geographically anchored.
  // Their gentle advection follows the shared wind vector rather than the camera.
  const cellSize = 0.18;
  const row = Math.floor(latitude / cellSize);
  const column = Math.floor(longitude / cellSize);
  const wind = environment.windVector || { x: 0, z: 0 };
  const eastWind = Number(wind.x) || 0;
  const northWind = Number(wind.z) || 0;
  const phaseSeconds = ((Number(timestamp) || 0) / 1000) % 2400 - 1200;
  const cosine = Math.max(0.15, Math.cos(radians(latitude)));
  let best = null;

  for (let north = -1; north <= 1; north++) {
    for (let east = -1; east <= 1; east++) {
      const cellRow = row + north;
      const cellColumn = column + east;
      const seed = hash("storm:" + cellRow + ":" + cellColumn);
      if (seed > 0.12 + activity * 0.87) continue;
      const strength = 0.58 + hash(seed + ":strength") * 0.42;
      let centreLat = (cellRow + 0.18 + hash(seed + ":lat") * 0.64) * cellSize;
      let centreLon = (cellColumn + 0.18 + hash(seed + ":lon") * 0.64) * cellSize;
      centreLat += northWind * phaseSeconds / 111320;
      centreLon += eastWind * phaseSeconds / (111320 * cosine);
      const deltaNorth = (centreLat - latitude) * 111320;
      const deltaEast = wrapLongitude(centreLon - longitude) * 111320 * cosine;
      const distanceKm = Math.hypot(deltaEast, deltaNorth) / 1000;
      const radiusKm = 6 + activity * 15;
      const horizontal = Math.exp(-Math.pow(distanceKm / radiusKm, 2));
      const vertical = 0.38 + 0.62 * Math.exp(-Math.pow((altitudeM - 6500) / 6500, 2));
      const influence = activity * strength * horizontal * vertical;
      if (!best || influence > best.influence) {
        best = {
          influence, distanceKm, strength, seed,
          centreOffsetEastM: deltaEast,
          centreOffsetNorthM: deltaNorth
        };
      }
    }
  }

  if (!best || best.influence < 0.008) {
    return { intensity: 0, turbulence: 0, distanceKm: best?.distanceKm ?? Infinity, gust: { x: 0, y: 0, z: 0 }, centreOffsetEastM: 0, centreOffsetNorthM: 0 };
  }
  const intensity = clamp(best.influence * 1.35, 0, 1);
  const time = (Number(timestamp) || 0) / 1000;
  const phase = best.seed * Math.PI * 2;
  const gust = {
    x: Math.sin(time * 0.73 + phase) * intensity * 9.5,
    y: Math.sin(time * 1.11 + phase * 0.7) * intensity * 3.8,
    z: Math.cos(time * 0.61 + phase * 1.3) * intensity * 8.2
  };
  return {
    intensity,
    turbulence: clamp(intensity * 0.82, 0, 0.82),
    distanceKm: best.distanceKm,
    gust,
    centreOffsetEastM: best.centreOffsetEastM,
    centreOffsetNorthM: best.centreOffsetNorthM
  };
}

export function calculateFogState(environment = {}, options = {}) {
  const altitudeAGL = Math.max(0, Number(options.altitudeAGL) || 0);
  const terrainTrap = clamp(Number(options.terrainTrap) || 0, 0, 1);
  const cloudExposure = clamp(Number(options.cloudExposure) || 0, 0, 1);
  const visibilityKm = clamp(Number(environment.visibilityKm) || 70, 0.05, 100);
  const humidity = clamp(Number(environment.humidityPct) || 0, 0, 100);
  const temperature = Number.isFinite(Number(environment.temperatureC)) ? Number(environment.temperatureC) : 15;
  const dewpointDepression = Math.max(0, (100 - humidity) * 0.16);
  const nearGround = 1 - smoothstep(250, 1900, altitudeAGL);
  const moisture = smoothstep(76, 98, humidity) * (1 - smoothstep(1.5, 8, dewpointDepression));
  const nightSupport = 0.55 + 0.45 * (1 - smoothstep(-2, 12, Number(environment.sun?.altitude) || 0));
  const surfaceFog = moisture * nearGround * (0.28 + terrainTrap * 0.72) * nightSupport;
  const visibilityFog = 1 - smoothstep(3, 28, visibilityKm);
  const precipitationFog = environment.precipitation && environment.precipitation !== "none"
    ? clamp(Number(environment.weatherIntensity) || 0, 0, 1) * 0.52 : 0;
  const amount = clamp(Math.max(surfaceFog, visibilityFog, precipitationFog, cloudExposure * 0.78), 0, 1);
  const effectiveVisibilityKm = clamp(
    Math.min(visibilityKm, visibilityKm * (1 - amount * 0.84)),
    0.08, 100
  );
  return {
    amount,
    surfaceFog,
    terrainTrap,
    effectiveVisibilityKm,
    horizonBlend: clamp(0.12 + amount * 0.74, 0.12, 0.92),
    rangeFar: clamp(effectiveVisibilityKm / 7.5, 0.8, 40)
  };
}

export const SOLAR_LIGHTING_PROFILES = Object.freeze({
  "clear-golden-sunrise": { sun: "#ffe0a3", sky: "#597c9a", horizon: "#e9a875" },
  "pink-purple-sunrise": { sun: "#ffd1b5", sky: "#53617f", horizon: "#d58ca9" },
  "soft-peach-sunrise": { sun: "#ffdbb2", sky: "#6e8196", horizon: "#e8b294" },
  "high-altitude-sunrise": { sun: "#ffe8c4", sky: "#537b9e", horizon: "#e6a98a" },
  "misty-horizon-sunrise": { sun: "#f6d4b0", sky: "#657d8e", horizon: "#d7a18d" },
  "golden-summer-sunset": { sun: "#ffd08a", sky: "#394f70", horizon: "#e99a5a" },
  "deep-orange-sunset": { sun: "#ffb46f", sky: "#303f62", horizon: "#d66e43" },
  "pink-cloudy-sunset": { sun: "#f8c0bd", sky: "#414a70", horizon: "#c77c9c" },
  "purple-twilight": { sun: "#c4b8f0", sky: "#1d2b50", horizon: "#9a78ad" },
  "dramatic-hazy-sunset": { sun: "#ffbd86", sky: "#3a4a60", horizon: "#c47b58" },
  "clear-day": { sun: "#fff2d4", sky: "#78a9d3", horizon: "#b9d7e8" },
  "overcast-day": { sun: "#d5dce2", sky: "#758797", horizon: "#aebdc7" },
  "hazy-day": { sun: "#f3dfc3", sky: "#879cae", horizon: "#c7b7a4" },
  "high-altitude-day": { sun: "#fff5df", sky: "#5f96c0", horizon: "#b8d8eb" },
  "deep-night": { sun: "#a9bbdc", sky: "#071326", horizon: "#1a2942" }
});

function blendHex(first, second, amount) {
  const a = Number.parseInt(first.slice(1), 16);
  const b = Number.parseInt(second.slice(1), 16);
  const t = clamp(amount, 0, 1);
  const channels = [16, 8, 0].map(shift => {
    const av = (a >> shift) & 255;
    const bv = (b >> shift) & 255;
    return Math.round(av + (bv - av) * t);
  });
  return "#" + channels.map(value => value.toString(16).padStart(2, "0")).join("");
}

function blendPalette(first, second, amount) {
  return {
    sun: blendHex(first.sun, second.sun, amount),
    sky: blendHex(first.sky, second.sky, amount),
    horizon: blendHex(first.horizon, second.horizon, amount)
  };
}

export function calculateSolarLighting(environment = {}) {
  const sun = environment.sun || {};
  const altitude = Number(sun.altitude) || 0;
  const azimuth = Number(sun.azimuth) || 0;
  const dayFactor = smoothstep(-6, 10, altitude);
  const twilightFactor = Math.exp(-Math.pow((altitude - 1.5) / 7.5, 2));
  const nightFactor = 1 - dayFactor;
  const cloud = clamp(Number(environment.cloudCoveragePct) || 0, 0, 100) / 100;
  const humidity = clamp(Number(environment.humidityPct) || 0, 0, 100);
  const visibility = clamp(Number(environment.visibilityKm) || 70, 0.05, 100);
  const season = environment.season || "spring";
  const morning = Number(sun.hourAngle) < 0;
  const deepNight = SOLAR_LIGHTING_PROFILES["deep-night"];
  const twilight = SOLAR_LIGHTING_PROFILES["purple-twilight"];
  const dayProfile = cloud > 0.66
    ? "overcast-day"
    : visibility < 12 ? "hazy-day"
    : (Number(environment.altitudeM) || 0) > 2200 ? "high-altitude-day"
    : "clear-day";
  let dawnProfile = "clear-golden-sunrise";
  if (morning) {
    if (cloud > 0.58) dawnProfile = "pink-purple-sunrise";
    else if (humidity > 82) dawnProfile = "misty-horizon-sunrise";
    else if ((Number(environment.altitudeM) || 0) > 1300) dawnProfile = "high-altitude-sunrise";
    else if (season === "summer") dawnProfile = "soft-peach-sunrise";
  } else if (cloud > 0.58) dawnProfile = "pink-cloudy-sunset";
  else if (visibility < 12) dawnProfile = "dramatic-hazy-sunset";
  else if (season === "summer") dawnProfile = "golden-summer-sunset";
  else if (humidity > 72) dawnProfile = "soft-peach-sunrise";
  else dawnProfile = "deep-orange-sunset";

  let profile;
  let palette;
  const dawn = SOLAR_LIGHTING_PROFILES[dawnProfile];
  const day = SOLAR_LIGHTING_PROFILES[dayProfile];
  if (altitude <= -15) {
    profile = "deep-night";
    palette = deepNight;
  } else if (altitude < -6) {
    profile = "purple-twilight";
    palette = blendPalette(deepNight, twilight, smoothstep(-15, -6, altitude));
  } else if (altitude < 2) {
    profile = dawnProfile;
    palette = blendPalette(twilight, dawn, smoothstep(-6, 2, altitude));
  } else if (altitude < 14) {
    profile = dawnProfile;
    palette = blendPalette(dawn, day, smoothstep(2, 14, altitude));
  } else {
    profile = dayProfile;
    palette = day;
  }
  const sunIntensity = clamp(dayFactor * (1.12 - cloud * 0.42) + twilightFactor * 0.22, 0, 1.25);
  const hemisphereIntensity = clamp(0.12 + dayFactor * 1.28 + twilightFactor * 0.18, 0.08, 1.6);
  const moonFactor = clamp(Number(environment.moon?.illumination) || 0, 0, 1) *
    smoothstep(-1, 8, Number(environment.moon?.altitude) || 0);
  const moonIntensity = clamp(nightFactor * moonFactor * 0.28, 0, 0.28);
  const exposure = clamp(0.56 + dayFactor * 0.5 + twilightFactor * 0.08 - nightFactor * 0.2, 0.34, 1.15);
  return {
    profile,
    dayFactor,
    twilightFactor,
    nightFactor,
    sunIntensity,
    hemisphereIntensity,
    moonIntensity,
    exposure,
    starOpacity: clamp(nightFactor * (1 - cloud * 0.72) * 0.92, 0, 0.92),
    airportLightOpacity: smoothstep(0.12, 0.88, nightFactor),
    sunColor: palette.sun,
    skyColor: palette.sky,
    horizonColor: palette.horizon,
    sunDirection: {
      x: Math.sin(radians(azimuth)) * Math.cos(radians(altitude)),
      y: Math.sin(radians(altitude)),
      z: Math.cos(radians(azimuth)) * Math.cos(radians(altitude))
    }
  };
}

export function createFlightSkyEffects(THREE) {
  const group = new THREE.Group();
  group.name = "Sky, moon and lightning effects";
  const random = (() => {
    let seed = 0x71f1a;
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  })();

  const starPositions = new Float32Array(144 * 3);
  for (let i = 0; i < 144; i++) {
    const angle = random() * Math.PI * 2;
    const elevation = 0.08 + random() * 0.92;
    const horizontal = Math.sqrt(1 - elevation * elevation);
    starPositions[i * 3] = Math.cos(angle) * horizontal * 22000;
    starPositions[i * 3 + 1] = elevation * 22000;
    starPositions[i * 3 + 2] = Math.sin(angle) * horizontal * 22000;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xeaf4ff, size: 2.0, sizeAttenuation: false,
    transparent: true, opacity: 0, depthWrite: false
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.name = "Low-cost night stars";
  stars.frustumCulled = false;
  group.add(stars);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(95, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xe8efff, transparent: true, opacity: 0.9, depthWrite: false })
  );
  moon.name = "Approximate moon disc";
  moon.frustumCulled = false;
  group.add(moon);

  const moonLight = new THREE.DirectionalLight(0xb9c9e8, 0);
  moonLight.position.set(0, 1, 0);
  group.add(moonLight);

  const lightningLight = new THREE.PointLight(0xb9d9ff, 0, 19000, 2);
  lightningLight.name = "Nearby lightning illumination";
  group.add(lightningLight);

  const boltPositions = new Float32Array(18 * 3);
  const boltGeometry = new THREE.BufferGeometry();
  boltGeometry.setAttribute("position", new THREE.BufferAttribute(boltPositions, 3));
  const boltMaterial = new THREE.LineBasicMaterial({ color: 0xdcecff, transparent: true, opacity: 0.95 });
  const bolt = new THREE.LineSegments(boltGeometry, boltMaterial);
  bolt.name = "Reusable lightning bolt";
  bolt.visible = false;
  bolt.frustumCulled = false;
  group.add(bolt);

  let flashRemaining = 0;
  let flashIntensity = 0;
  let flashTimer = 2 + random() * 5;
  let thunderAudioContext = null;
  let thunderBuffer = null;
  let disposed = false;

  function makeThunderBuffer(context) {
    if (thunderBuffer) return thunderBuffer;
    const length = Math.floor(context.sampleRate * 2.2);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const channel = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const noise = random() * 2 - 1;
      low = low * 0.965 + noise * 0.035;
      const time = i / context.sampleRate;
      const envelope = Math.exp(-time * 1.45) * (0.55 + 0.45 * Math.sin(time * 7.1) ** 2);
      channel[i] = low * envelope;
    }
    thunderBuffer = buffer;
    return buffer;
  }

  function playThunder(distanceKm, intensity) {
    if (typeof window === "undefined") return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!thunderAudioContext) thunderAudioContext = new AudioContextClass();
      const context = thunderAudioContext;
      const resume = context.resume?.();
      if (resume?.catch) void resume.catch(() => {});
      const buffer = makeThunderBuffer(context);
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      source.buffer = buffer;
      filter.type = "lowpass";
      filter.frequency.value = clamp(900 - distanceKm * 45, 120, 900);
      gain.gain.value = clamp(intensity * 0.17, 0, 0.17);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      const delay = calculateThunderDelay(distanceKm);
      const startAt = context.currentTime + delay;
      source.start(startAt);
      source.stop(startAt + 2.25);
    } catch (_) {
      // Audio is optional; visual lightning remains available when browser policy blocks sound.
    }
  }

  function updateBolt(east, north, intensity) {
    const segments = 18;
    let x = east, z = north, y = 12500;
    const step = 650 + random() * 180;
    for (let i = 0; i < segments; i++) {
      const index = i * 3;
      boltPositions[index] = x;
      boltPositions[index + 1] = y;
      boltPositions[index + 2] = z;
      const nextX = x + (random() - 0.5) * 450 * intensity;
      const nextY = y - step;
      const nextZ = z + (random() - 0.5) * 450 * intensity;
      boltPositions[index + 3] = nextX;
      boltPositions[index + 4] = nextY;
      boltPositions[index + 5] = nextZ;
      x = nextX; y = nextY; z = nextZ;
    }
    boltGeometry.attributes.position.needsUpdate = true;
    boltGeometry.computeBoundingSphere();
  }

  function update(input = {}) {
    if (disposed) return { flash: false, starOpacity: 0 };
    const environment = input.environment || {};
    const lighting = input.lighting || calculateSolarLighting(environment);
    const storm = input.stormEffects || { intensity: 0, distanceKm: Infinity };
    const delta = clamp(Number(input.deltaSeconds) || 0, 0, 0.2);
    starMaterial.opacity = lighting.starOpacity;
    stars.visible = lighting.starOpacity > 0.015;
    const moonPosition = environment.moon || {};
    const moonAltitude = Number(moonPosition.altitude) || -90;
    const moonAzimuth = radians(Number(moonPosition.azimuth) || 0);
    const moonAltitudeRad = radians(moonAltitude);
    const moonDirection = new THREE.Vector3(
      Math.sin(moonAzimuth) * Math.cos(moonAltitudeRad),
      Math.sin(moonAltitudeRad),
      Math.cos(moonAzimuth) * Math.cos(moonAltitudeRad)
    );
    moon.position.copy(moonDirection).multiplyScalar(16500);
    moon.visible = moonAltitude > -4 && (Number(moonPosition.illumination) || 0) > 0.04;
    moonLight.position.copy(moonDirection).multiplyScalar(11000);
    moonLight.intensity = lighting.moonIntensity;
    moonMaterialOpacity();
    flashTimer -= delta;
    flashRemaining = Math.max(0, flashRemaining - delta);
    if (flashRemaining <= 0) {
      lightningLight.intensity = 0;
      bolt.visible = false;
      flashIntensity = 0;
    }
    let flashed = false;
    if (Number(storm.intensity) > 0.12 && flashTimer <= 0) {
      flashIntensity = clamp(Number(storm.intensity) * (0.55 + random() * 0.65), 0.08, 1);
      flashRemaining = 0.055 + random() * 0.07;
      lightningLight.intensity = 8.5 * flashIntensity;
      lightningLight.position.set(
        Number(storm.centreOffsetEastM) || 0,
        10500,
        Number(storm.centreOffsetNorthM) || 0
      );
      updateBolt(
        Number(storm.centreOffsetEastM) || 0,
        Number(storm.centreOffsetNorthM) || 0,
        flashIntensity
      );
      bolt.visible = true;
      flashTimer = 2.4 + random() * (8 - Number(storm.intensity) * 4);
      playThunder(Number(storm.distanceKm) || 0, flashIntensity);
      flashed = true;
    } else if (flashRemaining > 0) {
      lightningLight.intensity = 8.5 * flashIntensity * (0.45 + 0.55 * Math.sin((flashRemaining / 0.13) * Math.PI));
    }
    return {
      flash: flashed || flashRemaining > 0,
      flashIntensity,
      starOpacity: starMaterial.opacity,
      moonVisible: moon.visible
    };
  }

  function moonMaterialOpacity() {
    moon.material.opacity = clamp(Number(moonPositionIllumination()) * 0.55 + 0.18, 0.18, 0.75);
  }
  function moonPositionIllumination() {
    return clamp(Number(lastMoonIllumination) || 0, 0, 1);
  }
  let lastMoonIllumination = 0;

  function updateWithMoon(input = {}) {
    lastMoonIllumination = Number(input.environment?.moon?.illumination) || 0;
    return update(input);
  }

  function dispose() {
    disposed = true;
    starGeometry.dispose();
    starMaterial.dispose();
    moon.geometry.dispose();
    moon.material.dispose();
    boltGeometry.dispose();
    boltMaterial.dispose();
    if (thunderAudioContext) {
      try { thunderAudioContext.close(); } catch (_) {}
      thunderAudioContext = null;
    }
  }

  return { group, stars, moon, moonLight, lightningLight, bolt, update: updateWithMoon, dispose };
}
