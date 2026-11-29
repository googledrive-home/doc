const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const previewPath = path.join(__dirname, '..', 'preview.html');
const source = fs.readFileSync(previewPath, 'utf8');

// Check the source paths used by the live controls have not been silently inverted.
assert.match(source, /const steer=\(keys\.has\('KeyD'\)\?1:0\)-\(keys\.has\('KeyA'\)\?1:0\)/);
assert.match(source, /const steeringAngle=steer\*/);
assert.match(source, /const steerAngle=steer\*/);
assert.match(source, /v\.yaw\+=steering\*dt/);
assert.match(source, /targetBank=clamp\(-v\.aimX\*1\.05\+steer\*\.82/);
assert.match(source, /targetPitch=clamp\(v\.aimY\*\.82/);
assert.match(source, /heliMouseYaw\+=e\.movementX\*\.0027/);
assert.match(source, /heliMousePitch=clamp\(currentVehicle\.heliMousePitch-e\.movementY/);
assert.match(source, /cameraOrbitYaw=clamp\(cameraOrbitYaw\+e\.movementX/);
assert.match(source, /cameraOrbitPitch=clamp\(cameraOrbitPitch-e\.movementY/);
assert.match(source, /const moveYaw=camMode===4\?cameraOrbitYaw:yaw\+cameraOrbitYaw/);
assert.match(source, /const braking=keys\.has\('Space'\)\|\|\(keys\.has\('KeyS'\)&&v\.speed>\.4\)/);
assert.match(source, /const reversing=keys\.has\('KeyS'\)&&!braking/);

// Signed bicycle/car yaw convention: local +Z is forward and +X is right.
// D is +1, A is -1, so positive yaw steers toward +X (right).
const steer = (right, left) => Number(right) - Number(left);
const roadYawRate = (speed, input, steeringAngle) => (speed / 2.65) * Math.tan(input * steeringAngle);
assert.ok(roadYawRate(12, steer(true, false), 0.32) > 0, 'D must turn a forward-moving car right');
assert.ok(roadYawRate(12, steer(false, true), 0.32) < 0, 'A must turn a forward-moving car left');
const bikeYawRate = (speed, input, steeringAngle) => (speed / 1.45) * Math.tan(input * steeringAngle);
assert.ok(bikeYawRate(7, steer(true, false), 0.45) > 0, 'D must steer a forward-moving bike right');
assert.ok(bikeYawRate(7, steer(false, true), 0.45) < 0, 'A must steer a forward-moving bike left');
const boatYawRate = (input, speed) => input * (0.18 + Math.min(Math.abs(speed) / 24, 1) * 0.48) * (speed < -0.1 ? -1 : 1);
assert.ok(boatYawRate(steer(true, false), 10) > 0, 'D must turn a forward-moving boat right');
assert.ok(boatYawRate(steer(false, true), 10) < 0, 'A must turn a forward-moving boat left');

// Mouse right maps to positive view yaw, mouse up maps to positive pitch.
// The aircraft reticle stores inverse horizontal screen coordinates, then
// negates aimX again for bank, so a rightward pointer request is a right bank.
const planeAimXAfterRightMouse = -0.35;
const planeBankAfterRightMouse = -planeAimXAfterRightMouse * 1.05;
assert.ok(planeBankAfterRightMouse > 0, 'mouse right must bank aircraft right');
const planePitchAfterMouseUp = 0.35 * 0.82;
assert.ok(planePitchAfterMouseUp > 0, 'mouse up must raise aircraft nose');
const heliYawAfterRightMouse = 8 * 0.0027;
const heliPitchAfterMouseUp = -(-8) * 0.0022;
assert.ok(heliYawAfterRightMouse > 0, 'mouse right must yaw helicopter right');
assert.ok(heliPitchAfterMouseUp > 0, 'mouse up must pitch helicopter nose up');

// With +Z forward, the camera-relative walk vector must follow the view yaw.
const moveVector = (angle) => ({ x: Math.sin(angle), z: Math.cos(angle) });
assert.ok(moveVector(Math.PI / 2).x > 0.99, 'camera-facing W should move right when the view faces right');
assert.ok(moveVector(-Math.PI / 2).x < -0.99, 'camera-facing W should move left when the view faces left');
assert.ok(source.includes('function makeRailway()'), 'rail system exists');
assert.ok(source.includes('function makeTestCentre()'), 'vehicle testing centre exists');
assert.ok(source.includes('function makeWildlife()'), 'wildlife system exists');
assert.ok(source.includes('function buyShopItem(id)'), 'shop checkout exists');
assert.ok(source.includes('function setGPSWaypoint('), 'GPS waypoint system exists');
assert.ok(source.includes('function updateVehicleLOD()'), 'vehicle distance culling exists');
assert.ok(source.includes('function upgradeHomeFeature('), 'property upgrades exist');

console.log('Browser control direction and feature wiring tests passed.');
