// Low-cost geographical clouds and precipitation for the existing MapLibre Three.js layer.
// The module deliberately creates no renderer or animation loop of its own.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const radians = degrees => degrees * Math.PI / 180;
const wrapLongitude = value => ((value + 180) % 360 + 360) % 360 - 180;
const signedLongitudeDelta = value => ((value + 540) % 360) - 180;
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash32 = value => {
  let hash = 2166136261;
  for (let i = 0; i < String(value).length; i++) {
    hash ^= String(value).charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash += hash << 13; hash ^= hash >>> 7;
  hash += hash << 3; hash ^= hash >>> 17;
  hash += hash << 5;
  return hash >>> 0;
};
const hashUnit = value => hash32(value) / 4294967295;

const CLOUD_TYPES = ["cirrus", "cumulus", "stratocumulus", "stratus", "altostratus", "cumulonimbus"];
const CLOUD_TYPE_SET = new Set(CLOUD_TYPES.concat("mixed"));

export function getWindAtAltitude(profile, altitudeM, fallback = { x: 0, z: 0 }) {
  const levels = Array.isArray(profile)
    ? profile.filter(level => Number.isFinite(level?.altitudeM) &&
      Number.isFinite(level?.speedMps) && Number.isFinite(level?.directionDeg))
      .slice(0, 8).sort((a, b) => a.altitudeM - b.altitudeM)
    : [];
  const toVector = level => {
    const direction = radians(level.directionDeg);
    return { x: Math.sin(direction) * level.speedMps, z: Math.cos(direction) * level.speedMps };
  };
  if (!levels.length) return { x: Number(fallback.x) || 0, z: Number(fallback.z) || 0 };
  if (altitudeM <= levels[0].altitudeM) return toVector(levels[0]);
  const last = levels[levels.length - 1];
  if (altitudeM >= last.altitudeM) return toVector(last);
  for (let i = 1; i < levels.length; i++) {
    const upper = levels[i];
    if (altitudeM > upper.altitudeM) continue;
    const lower = levels[i - 1];
    const fraction = clamp(
      (altitudeM - lower.altitudeM) / Math.max(1, upper.altitudeM - lower.altitudeM),
      0, 1
    );
    const a = toVector(lower), b = toVector(upper);
    return {
      x: a.x + (b.x - a.x) * fraction,
      z: a.z + (b.z - a.z) * fraction
    };
  }
  return toVector(last);
}

export function calculateCloudExposure(clouds, latitude, longitude, altitudeM) {
  if (!Array.isArray(clouds) || !clouds.length) return 0;
  const cosine = Math.max(0.15, Math.cos(radians(latitude)));
  let exposure = 0;
  for (const cloud of clouds) {
    const east = signedLongitudeDelta(cloud.longitude - longitude) * 111320 * cosine;
    const north = (cloud.latitude - latitude) * 111320;
    const horizontal = Math.hypot(east, north) / Math.max(100, cloud.radiusM || 100);
    const horizontalFactor = 1 - smoothstep(0.42, 1.12, horizontal);
    if (horizontalFactor <= 0) continue;
    const base = Number(cloud.baseM) || 0;
    const top = Math.max(base + 1, Number(cloud.topM) || base + 1);
    let verticalFactor = 1;
    if (altitudeM < base) {
      verticalFactor = 1 - smoothstep(0, Math.max(250, (top - base) * 0.2), base - altitudeM);
    } else if (altitudeM > top) {
      verticalFactor = 1 - smoothstep(0, Math.max(300, (top - base) * 0.22), altitudeM - top);
    }
    exposure = Math.max(exposure, horizontalFactor * verticalFactor);
    if (exposure >= 0.995) return 1;
  }
  return clamp(exposure, 0, 1);
}

export function stepPrecipitationParticle(particle, deltaSeconds, wind, kind, random = 0.5) {
  const dt = clamp(Number(deltaSeconds) || 0, 0, 0.25);
  const isSnow = kind === "snow";
  const fallSpeed = isSnow ? particle.fallSpeed : 55;
  particle.x += (Number(wind?.x) || 0) * dt;
  particle.z += (Number(wind?.z) || 0) * dt;
  particle.y -= fallSpeed * dt;
  if (isSnow) {
    particle.x += Math.sin((particle.phase || 0) + particle.y * 0.012) * 1.8 * dt;
    particle.z += Math.cos((particle.phase || 0) + particle.y * 0.009) * 1.5 * dt;
  }
  let respawned = false;
  if (particle.y < 8) {
    particle.y = 160 + clamp(random, 0, 1) * 180;
    particle.x = (clamp(random * 1.71, 0, 1) * 2 - 1) * 850;
    particle.z = (clamp(random * 2.13, 0, 1) * 2 - 1) * 850;
    respawned = true;
  }
  const limit = 950;
  if (Math.abs(particle.x) > limit) particle.x *= -0.82;
  if (Math.abs(particle.z) > limit) particle.z *= -0.82;
  return { particle, respawned };
}

function makePuffs(seed, type, radiusM, depthM) {
  const count = type === "cumulonimbus" ? 6 : type === "cirrus" ? 3 : 4;
  const puffs = [];
  for (let i = 0; i < count; i++) {
    const a = hashUnit(seed + ":a:" + i);
    const b = hashUnit(seed + ":b:" + i);
    const c = hashUnit(seed + ":c:" + i);
    let dx, dy, dz, sx, sy, sz;
    if (type === "cirrus") {
      dx = (i - 1) * radiusM * 0.43;
      dz = (a - 0.5) * radiusM * 0.16;
      dy = (b * 0.18 + 0.72) * depthM;
      sx = radiusM * (0.34 + c * 0.2);
      sy = 28 + a * 42;
      sz = radiusM * (0.08 + b * 0.07);
    } else if (type === "stratus" || type === "altostratus" || type === "stratocumulus") {
      dx = (a - 0.5) * radiusM * 1.15;
      dz = (b - 0.5) * radiusM * 0.85;
      dy = (0.3 + c * 0.3) * depthM;
      sx = radiusM * (0.48 + a * 0.24);
      sy = type === "stratus" ? 95 + c * 45 : 145 + c * 90;
      sz = radiusM * (0.42 + b * 0.22);
    } else if (type === "cumulonimbus") {
      const column = i / Math.max(1, count - 1);
      dx = (a - 0.5) * radiusM * (0.62 + column * 0.48);
      dz = (b - 0.5) * radiusM * (0.62 + column * 0.48);
      dy = (0.08 + column * 0.82) * depthM;
      sx = radiusM * (0.42 + c * 0.25) * (1 - column * 0.28);
      sy = 210 + a * 140;
      sz = radiusM * (0.4 + b * 0.25) * (1 - column * 0.24);
    } else {
      dx = (a - 0.5) * radiusM * 0.9;
      dz = (b - 0.5) * radiusM * 0.8;
      dy = (0.12 + c * 0.54) * depthM;
      sx = radiusM * (0.38 + a * 0.24);
      sy = 160 + b * 130;
      sz = radiusM * (0.36 + c * 0.2);
    }
    puffs.push({ dx, dy, dz, sx, sy, sz });
  }
  return puffs;
}

function createCloud(seed, latitude, longitude, settings) {
  const typeIndex = Math.floor(hashUnit(seed + ":type") * CLOUD_TYPES.length);
  const requestedType = CLOUD_TYPE_SET.has(settings.cloudType) ? settings.cloudType : "mixed";
  const type = requestedType === "mixed" ? CLOUD_TYPES[typeIndex] : requestedType;
  const radiusM = type === "cirrus" ? 1500 + hashUnit(seed + ":radius") * 1100
    : 520 + hashUnit(seed + ":radius") * 700;
  let baseM = Math.max(120, settings.cloudBaseM + (hashUnit(seed + ":base") - 0.5) * 420);
  if (type === "cirrus") baseM = Math.max(baseM, 7200 + hashUnit(seed + ":high-base") * 1800);
  else if (type === "altostratus") baseM = Math.max(baseM, 2600);
  else if (type === "stratus") baseM = Math.min(baseM, 1400);
  else if (type === "cumulonimbus") baseM = Math.min(baseM, 2000);
  const typeMinimumDepth = type === "cumulonimbus" ? 6500 : type === "cirrus" ? 1700
    : type === "altostratus" ? 1400 : type === "stratus" ? 240 : 180;
  const defaultTop = Math.max(settings.cloudTopM, baseM + typeMinimumDepth);
  const topM = Math.max(baseM + 180, defaultTop + (hashUnit(seed + ":top") - 0.5) * 480);
  return {
    key: String(seed),
    latitude,
    longitude: wrapLongitude(longitude),
    baseM,
    topM,
    radiusM,
    type,
    puffs: makePuffs(seed, type, radiusM, topM - baseM)
  };
}

function makeCloudField(latitude, longitude, settings, maxClouds, existing) {
  const cellLatitude = 0.045;
  const longitudeCell = cellLatitude / Math.max(0.18, Math.cos(radians(latitude)));
  const row = Math.floor(latitude / cellLatitude);
  const column = Math.floor(longitude / longitudeCell);
  const next = new Map(existing || []);
  const candidates = [];
  for (let y = -4; y <= 4; y++) {
    for (let x = -4; x <= 4; x++) {
      const cellRow = row + y;
      const cellColumn = column + x;
      const key = cellRow + ":" + cellColumn;
      const chance = hashUnit(key + ":cover");
      if (chance > settings.cloudCoveragePct / 100) continue;
      const seed = hash32(key);
      const jitterLat = (hashUnit(key + ":lat") - 0.5) * cellLatitude * 0.65;
      const jitterLon = (hashUnit(key + ":lon") - 0.5) * longitudeCell * 0.65;
      const cloudLat = (cellRow + 0.5) * cellLatitude + jitterLat;
      const cloudLon = (cellColumn + 0.5) * longitudeCell + jitterLon;
      let cloud = next.get(key);
      if (!cloud) cloud = createCloud(seed, cloudLat, cloudLon, settings);
      candidates.push(cloud);
      next.set(key, cloud);
    }
  }
  candidates.sort((a, b) => {
    const da = Math.hypot((a.latitude - latitude) * 111320, signedLongitudeDelta(a.longitude - longitude) * 111320 * Math.cos(radians(latitude)));
    const db = Math.hypot((b.latitude - latitude) * 111320, signedLongitudeDelta(b.longitude - longitude) * 111320 * Math.cos(radians(latitude)));
    return da - db;
  });
  const selected = candidates.slice(0, maxClouds);
  const selectedKeys = new Set(selected.map(cloud => cloud.key));
  for (const key of next.keys()) if (!selectedKeys.has(key)) next.delete(key);
  return { clouds: selected, cache: next, row, column };
}

function normalizeOptions(options = {}) {
  const quality = ["saver", "balanced", "high"].includes(options.quality) ? options.quality : "saver";
  return {
    quality,
    cloudsEnabled: options.cloudsEnabled !== false,
    precipitationEnabled: options.precipitationEnabled !== false,
    maxClouds: quality === "high" ? 36 : quality === "balanced" ? 26 : 18,
    maxRain: quality === "high" ? 220 : quality === "balanced" ? 150 : 96,
    maxSnow: quality === "high" ? 180 : quality === "balanced" ? 120 : 72
  };
}

export function createFlightWeatherRenderer(THREE, initialOptions = {}) {
  const group = new THREE.Group();
  group.name = "Geographical cloud and precipitation field";
  const options = normalizeOptions(initialOptions);
  // The particle buffers are fixed at construction. A later quality-profile
  // change may lower budgets, but must never index beyond these allocations.
  const fixedCapacity = {
    maxClouds: options.maxClouds,
    maxRain: options.maxRain,
    maxSnow: options.maxSnow
  };
  const cloudGeometry = new THREE.SphereGeometry(1, 8, 6);
  const cloudMaterial = new THREE.MeshLambertMaterial({
    color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, options.maxClouds * 6);
  cloudMesh.name = "Instanced geographical cloud volumes";
  cloudMesh.frustumCulled = false;
  cloudMesh.count = 0;
  group.add(cloudMesh);

  const rainGeometry = new THREE.BoxGeometry(0.55, 12, 0.55);
  const rainMaterial = new THREE.MeshBasicMaterial({
    color: 0xa9c9dc, transparent: true, opacity: 0.52, depthWrite: false
  });
  const rainMesh = new THREE.InstancedMesh(rainGeometry, rainMaterial, options.maxRain);
  rainMesh.name = "Instanced rain streaks";
  rainMesh.frustumCulled = false;
  rainMesh.count = 0;
  rainMesh.visible = false;
  group.add(rainMesh);

  const snowGeometry = new THREE.SphereGeometry(1, 5, 4);
  const snowMaterial = new THREE.MeshBasicMaterial({
    color: 0xf4f8fb, transparent: true, opacity: 0.84, depthWrite: false
  });
  const snowMesh = new THREE.InstancedMesh(snowGeometry, snowMaterial, options.maxSnow);
  snowMesh.name = "Instanced snow particles";
  snowMesh.frustumCulled = false;
  snowMesh.count = 0;
  snowMesh.visible = false;
  group.add(snowMesh);

  const dummy = new THREE.Object3D();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const rainDirection = new THREE.Vector3();
  const rainQuaternion = new THREE.Quaternion();
  const cloudColors = {
    cirrus: new THREE.Color(0xeaf4fa),
    cumulus: new THREE.Color(0xf1f5f7),
    stratocumulus: new THREE.Color(0xdfe8ed),
    stratus: new THREE.Color(0xcbd6dd),
    altostratus: new THREE.Color(0xd7e1e8),
    cumulonimbus: new THREE.Color(0x87939f)
  };
  const stormTint = new THREE.Color(0x46515f);
  const stormShade = new THREE.Color();
  let clouds = [];
  let cloudCache = new Map();
  let fieldRow = NaN, fieldColumn = NaN;
  let lastLatitude = NaN, lastLongitude = NaN;
  let lastInstanceUpdate = -Infinity;
  let lastParticleUpdate = -Infinity;
  let particleAccumulator = 0;
  let exposure = 0;
  let renderOriginAltitudeM = 0;
  let disposed = false;

  const rainParticles = Array.from({ length: options.maxRain }, (_, index) => ({
    x: (hashUnit("rain-x-" + index) * 2 - 1) * 850,
    y: 20 + hashUnit("rain-y-" + index) * 300,
    z: (hashUnit("rain-z-" + index) * 2 - 1) * 850,
    fallSpeed: 55,
    phase: hashUnit("rain-phase-" + index) * Math.PI * 2
  }));
  const snowParticles = Array.from({ length: options.maxSnow }, (_, index) => ({
    x: (hashUnit("snow-x-" + index) * 2 - 1) * 850,
    y: 20 + hashUnit("snow-y-" + index) * 300,
    z: (hashUnit("snow-z-" + index) * 2 - 1) * 850,
    fallSpeed: 2 + hashUnit("snow-speed-" + index) * 5,
    phase: hashUnit("snow-phase-" + index) * Math.PI * 2,
    size: 0.7 + hashUnit("snow-size-" + index) * 1.5
  }));

  function setOptions(next = {}) {
    Object.assign(options, normalizeOptions({ ...options, ...next }));
    options.maxClouds = Math.min(options.maxClouds, fixedCapacity.maxClouds);
    options.maxRain = Math.min(options.maxRain, fixedCapacity.maxRain);
    options.maxSnow = Math.min(options.maxSnow, fixedCapacity.maxSnow);
    if (rainMesh.count > options.maxRain) rainMesh.count = options.maxRain;
    if (snowMesh.count > options.maxSnow) snowMesh.count = options.maxSnow;
    if (cloudMesh.count > options.maxClouds * 6) cloudMesh.count = options.maxClouds * 6;
    fieldRow = NaN;
    fieldColumn = NaN;
  }

  function updateCloudField(environment, latitude, longitude) {
    const base = clamp(Number(environment.cloudBaseM) || 1800, 120, 20000);
    const top = clamp(Number(environment.cloudTopM) || 6000, base + 180, 30000);
    const requestedType = CLOUD_TYPE_SET.has(environment.cloudType) ? environment.cloudType : "mixed";
    const coverage = clamp(Number(environment.cloudCoveragePct) || 0, 0, 100);
    const settings = {
      cloudBaseM: base, cloudTopM: top, cloudType: requestedType, cloudCoveragePct: coverage
    };
    const cellLatitude = 0.045;
    const longitudeCell = cellLatitude / Math.max(0.18, Math.cos(radians(latitude)));
    const row = Math.floor(latitude / cellLatitude);
    const column = Math.floor(longitude / longitudeCell);
    const settingsKey = [coverage, base, top, requestedType].join(":");
    if (row === fieldRow && column === fieldColumn && settingsKey === updateCloudField.settingsKey) return;
    if (updateCloudField.settingsKey !== undefined && settingsKey !== updateCloudField.settingsKey) {
      // Keep the geography and wind-drifted centre of each cloud while rebuilding
      // its form/altitude when the player changes the weather controls.
      const rebuilt = new Map();
      for (const [key, oldCloud] of cloudCache) {
        const replacementCloud = createCloud(hash32(key), oldCloud.latitude, oldCloud.longitude, settings);
        rebuilt.set(key, replacementCloud);
      }
      cloudCache = rebuilt;
    }
    const generated = makeCloudField(latitude, longitude, settings, options.maxClouds, cloudCache);
    clouds = generated.clouds;
    cloudCache = generated.cache;
    fieldRow = generated.row;
    fieldColumn = generated.column;
    updateCloudField.settingsKey = settingsKey;
    if (!options.cloudsEnabled || coverage <= 0) clouds = [];
  }

  function updateCloudInstances(latitude, longitude, originAltitudeM, environment) {
    const cosine = Math.max(0.15, Math.cos(radians(latitude)));
    let instanceIndex = 0;
    for (const cloud of clouds) {
      const east = signedLongitudeDelta(cloud.longitude - longitude) * 111320 * cosine;
      const north = (cloud.latitude - latitude) * 111320;
      const isStorm = cloud.type === "cumulonimbus";
      const baseShade = cloudColors[cloud.type] || cloudColors.cumulus;
      const stormActivity = clamp(Number(environment.stormActivityPct) || 0, 0, 100) / 100;
      const shade = isStorm
        ? stormShade.copy(baseShade).lerp(stormTint, stormActivity * 0.58)
        : baseShade;
      for (const puff of cloud.puffs) {
        if (instanceIndex >= cloudMesh.instanceMatrix.count) break;
        dummy.position.set(east + puff.dx, cloud.baseM + puff.dy - originAltitudeM, north + puff.dz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(puff.sx, puff.sy, puff.sz);
        dummy.updateMatrix();
        cloudMesh.setMatrixAt(instanceIndex, dummy.matrix);
        if (cloudMesh.setColorAt) {
          cloudMesh.setColorAt(instanceIndex, shade);
        }
        instanceIndex++;
      }
    }
    cloudMesh.count = instanceIndex;
    cloudMesh.instanceMatrix.needsUpdate = true;
    if (cloudMesh.instanceColor) cloudMesh.instanceColor.needsUpdate = true;
  }

  function updateParticles(particles, mesh, kind, count, wind, deltaSeconds, intensity) {
    const step = clamp(deltaSeconds, 0, 0.2);
    const activeCount = Math.round(count * clamp(intensity, 0, 1));
    const isSnow = kind === "snow";
    mesh.visible = activeCount > 0;
    mesh.count = activeCount;
    if (!activeCount) return;
    for (let i = 0; i < activeCount; i++) {
      const particle = particles[i];
      stepPrecipitationParticle(particle, step, wind, kind, hashUnit(kind + ":respawn:" + i + ":" + Math.floor(lastParticleUpdate)));
      dummy.position.set(particle.x, particle.y, particle.z);
      dummy.rotation.set(0, 0, 0);
      if (isSnow) {
        const size = particle.size || 1;
        dummy.scale.set(size, size, size);
      } else {
        rainDirection.set((wind.x || 0) * 0.035, -1, (wind.z || 0) * 0.035).normalize();
        rainQuaternion.setFromUnitVectors(worldUp, rainDirection);
        dummy.quaternion.copy(rainQuaternion);
        dummy.scale.set(1, 1, 0.8 + hashUnit("rain-length:" + i) * 0.65);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function update(frame = {}) {
    if (disposed) return { exposure, cloudCount: 0, rainCount: 0, snowCount: 0 };
    const environment = frame.environment || {};
    const latitude = clamp(Number(frame.latitude) || 0, -89.9, 89.9);
    const longitude = wrapLongitude(Number(frame.longitude) || 0);
    const altitudeM = Number(frame.altitudeM) || 0;
    renderOriginAltitudeM = Number.isFinite(frame.originAltitudeM) ? frame.originAltitudeM : altitudeM;
    const dt = clamp(Number(frame.deltaSeconds) || 0, 0, 0.2);
    particleAccumulator = Math.min(0.2, particleAccumulator + dt);
    const now = Number.isFinite(frame.elapsedSeconds) ? frame.elapsedSeconds : lastInstanceUpdate + dt;
    if (frame.options) setOptions(frame.options);
    if (options.cloudsEnabled) updateCloudField(environment, latitude, longitude);
    else clouds = [];

    // Wind shear is interpolated at each cloud's own altitude. Coordinates stay
    // geographic as the aircraft moves; only the local render offsets are rebased.
    for (const cloud of clouds) {
      const wind = getWindAtAltitude(environment.windAltitudeProfile, (cloud.baseM + cloud.topM) * 0.5, environment.windVector || {});
      cloud.longitude = wrapLongitude(cloud.longitude + (wind.x * dt) /
        (111320 * Math.max(0.15, Math.cos(radians(cloud.latitude)))));
      cloud.latitude = clamp(cloud.latitude + (wind.z * dt) / 111320, -89.9, 89.9);
    }

    const targetExposure = options.cloudsEnabled
      ? calculateCloudExposure(clouds, latitude, longitude, altitudeM) : 0;
    exposure += (targetExposure - exposure) * (1 - Math.exp(-2.1 * Math.max(0.01, dt)));
    exposure = clamp(exposure, 0, 1);

    if (now - lastInstanceUpdate >= 0.09 || lastInstanceUpdate === -Infinity) {
      updateCloudInstances(latitude, longitude, renderOriginAltitudeM, environment);
      lastInstanceUpdate = now;
    }

    const precipitation = options.precipitationEnabled ? environment.precipitation : "none";
    const intensity = clamp(Number(environment.weatherIntensity) || 0, 0, 1);
    const rainActive = (precipitation === "rain" || precipitation === "mixed") && intensity > 0;
    const snowActive = (precipitation === "snow" || precipitation === "mixed") && intensity > 0;
    const wind = getWindAtAltitude(environment.windAltitudeProfile, altitudeM, environment.windVector || {});
    if (now - lastParticleUpdate >= 0.045 || lastParticleUpdate === -Infinity) {
      rainMaterial.opacity = 0.28 + intensity * 0.28;
      snowMaterial.opacity = 0.48 + intensity * 0.32;
      const particleDelta = particleAccumulator;
      particleAccumulator = 0;
      updateParticles(rainParticles, rainMesh, "rain", options.maxRain, wind, particleDelta, rainActive ? intensity : 0);
      updateParticles(snowParticles, snowMesh, "snow", options.maxSnow, wind, particleDelta, snowActive ? intensity : 0);
      lastParticleUpdate = now;
    }
    rainMesh.visible = rainActive && rainMesh.count > 0;
    snowMesh.visible = snowActive && snowMesh.count > 0;
    cloudMesh.visible = options.cloudsEnabled && clouds.length > 0;
    lastLatitude = latitude;
    lastLongitude = longitude;
    return {
      exposure,
      cloudCount: clouds.length,
      cloudPuffCount: cloudMesh.count,
      rainCount: rainMesh.visible ? rainMesh.count : 0,
      snowCount: snowMesh.visible ? snowMesh.count : 0
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.remove(cloudMesh, rainMesh, snowMesh);
    cloudGeometry.dispose(); cloudMaterial.dispose();
    rainGeometry.dispose(); rainMaterial.dispose();
    snowGeometry.dispose(); snowMaterial.dispose();
    clouds = [];
    cloudCache.clear();
  }

  return {
    group,
    setOptions,
    update,
    dispose,
    getDiagnostics: () => ({
      cloudCount: clouds.length,
      cloudPuffCount: cloudMesh.count,
      rainCount: rainMesh.visible ? rainMesh.count : 0,
      snowCount: snowMesh.visible ? snowMesh.count : 0,
      cloudExposure: exposure,
      quality: options.quality
    })
  };
}
