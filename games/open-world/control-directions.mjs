// One coordinate contract for every controllable object.
// The player and vehicle models face local +Z. In Three.js, when the camera
// looks along +Z, screen-right is world -X (not +X). Keep that handedness here.
export function cameraRelativeAxes(viewYaw) {
  return {
    forwardX: Math.sin(viewYaw),
    forwardZ: Math.cos(viewYaw),
    rightX: -Math.cos(viewYaw),
    rightZ: Math.sin(viewYaw)
  };
}

export function horizontalSteer(keys) {
  // D turns toward screen-right; A turns toward screen-left.
  return (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0);
}

export function pointerLookDelta(movementX, movementY, sensitivity = 1, horizontalScale = 0.0024, verticalScale = 0.0022) {
  // Mouse right turns the view toward its screen-right vector.
  return {
    yaw: -movementX * horizontalScale * sensitivity,
    pitch: -movementY * verticalScale * sensitivity
  };
}

export function planePointerDelta(movementX, movementY, width, height, sensitivity = 1) {
  return {
    x: (movementX / Math.max(width, 1)) * 2.35 * sensitivity,
    y: (-movementY / Math.max(height, 1)) * 2.35 * sensitivity
  };
}

export function helicopterPointerDelta(movementX, movementY, sensitivity = 1) {
  return {
    yaw: -movementX * 0.0027 * sensitivity,
    pitch: -movementY * 0.0022 * sensitivity
  };
}

export function planeBankTarget(aimX, steer) {
  return -aimX * 1.05 + steer * 0.82;
}

export function planeYawRate(bank, speed) {
  return 9.81 * Math.tan(bank) / Math.max(speed, 14);
}

export function helicopterYawDelta(steer, mouseYaw, dt) {
  return steer * 0.86 * dt + mouseYaw;
}
