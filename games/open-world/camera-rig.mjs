// Shared, frame-rate-independent camera pose damping for the browser simulator.
// Inputs and outputs are plain XYZ records so this module is testable without WebGL.

const DEFAULT_POSITION_TIME = 0.16;
const DEFAULT_TARGET_TIME = 0.11;
const MAX_FRAME_DELTA = 0.1;

/**
 * Build MapLibre camera options that keep a fixed zoom while the focus point
 * follows the aircraft's actual elevation above the rendered ground.
 */
export function createWorldFollowCameraOptions({
  longitude,
  latitude,
  groundElevation = 0,
  aircraftAGL = 0,
  zoom,
  bearing,
  pitch
} = {}) {
  const values = [longitude, latitude, groundElevation, aircraftAGL, zoom, bearing, pitch];
  if (!values.every(Number.isFinite)) {
    throw new TypeError('World-follow camera options must contain finite numeric values.');
  }
  return {
    center: [longitude, latitude],
    elevation: groundElevation + Math.max(0, aircraftAGL),
    zoom,
    bearing,
    pitch
  };
}

function isVector3(value) {
  return value !== null && typeof value === 'object' &&
    Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
}

function copyVector3(value) {
  return { x: value.x, y: value.y, z: value.z };
}

function timeConstant(value, fallback) {
  return Number.isFinite(value) ? Math.max(0.01, Math.min(1.0, value)) : fallback;
}

function dampVector(current, target, alpha) {
  return {
    x: current.x + (target.x - current.x) * alpha,
    y: current.y + (target.y - current.y) * alpha,
    z: current.z + (target.z - current.z) * alpha
  };
}

/** Create persistent state for one independently smoothed camera. */
export function createCameraDampingState() {
  return {
    initialized: false,
    position: { x: 0, y: 0, z: 0 },
    target: { x: 0, y: 0, z: 0 }
  };
}

/**
 * Smooth a desired camera position and look target using exponential damping.
 * The first pose is initialized immediately; subsequent poses are independent
 * of render frame rate and safely clamp long frame stalls.
 */
export function dampCameraPose(state, desiredPosition, desiredTarget, deltaSeconds, options = {}) {
  if (!state || typeof state !== 'object') throw new TypeError('A camera damping state is required.');
  if (!isVector3(desiredPosition) || !isVector3(desiredTarget)) {
    throw new TypeError('Camera position and target must contain finite x, y and z values.');
  }

  const dt = Number.isFinite(deltaSeconds)
    ? Math.max(0, Math.min(MAX_FRAME_DELTA, deltaSeconds))
    : 0;
  const positionTime = timeConstant(options.positionTimeConstant, DEFAULT_POSITION_TIME);
  const targetTime = timeConstant(options.targetTimeConstant, DEFAULT_TARGET_TIME);

  if (!state.initialized) {
    state.position = copyVector3(desiredPosition);
    state.target = copyVector3(desiredTarget);
    state.initialized = true;
  } else if (dt > 0) {
    const positionAlpha = 1 - Math.exp(-dt / positionTime);
    const targetAlpha = 1 - Math.exp(-dt / targetTime);
    state.position = dampVector(state.position, desiredPosition, positionAlpha);
    state.target = dampVector(state.target, desiredTarget, targetAlpha);
  }

  return { position: copyVector3(state.position), target: copyVector3(state.target) };
}
