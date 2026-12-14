import test from "node:test";
import assert from "node:assert/strict";
import { computeAircraftForces } from "../games/open-world/flight-physics.mjs";

const config = {
  stallSpeed: 24,
  criticalAoA: 0.28,
  wingArea: 16.2,
  aspectRatio: 7.5,
  cl0: 0.42,
  clSlope: 4.7,
  clMax: 1.9,
  maxThrust: 2000,
  cd0: 0.032
};

function input(overrides = {}) {
  return {
    position: { x: 0, y: 100, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: 1 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    mass: 1110,
    throttle: 0,
    pitchInput: 0,
    rollInput: 0,
    yawInput: 0,
    config,
    ...overrides
  };
}

test("throttle produces forward engine thrust", () => {
  const result = computeAircraftForces(input({ throttle: 1 }));
  assert.ok(Number.isFinite(result.force.z));
  assert.ok(result.force.z > 1900);
});

test("wing lift increases with airspeed", () => {
  const slow = computeAircraftForces(input({ velocity: { x: 0, y: 0, z: 20 } }));
  const fast = computeAircraftForces(input({ velocity: { x: 0, y: 0, z: 38 } }));
  assert.ok(fast.force.y > slow.force.y);
});

test("excess angle of attack produces a stall warning", () => {
  const result = computeAircraftForces(input({
    velocity: { x: 0, y: -9, z: 23 }
  }));
  assert.equal(result.stalled, true);
  assert.equal(result.stallWarning, true);
});

test("pitch, roll and yaw inputs generate finite control torque", () => {
  const result = computeAircraftForces(input({
    velocity: { x: 0, y: 0, z: 32 },
    pitchInput: 0.7,
    rollInput: -0.8,
    yawInput: 0.35
  }));
  for (const axis of ["x", "y", "z"]) {
    assert.ok(Number.isFinite(result.torque[axis]));
  }
  assert.ok(Math.hypot(result.torque.x, result.torque.y, result.torque.z) > 0);
});
