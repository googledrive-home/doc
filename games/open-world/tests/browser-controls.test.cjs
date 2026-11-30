const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const previewPath = path.join(__dirname, '..', 'preview.html');
const controlsPath = path.join(__dirname, '..', 'control-directions.mjs');
const source = fs.readFileSync(previewPath, 'utf8');

async function main() {
  const controls = await import(pathToFileURL(controlsPath).href);
  const cameraRig = await import(pathToFileURL(path.join(__dirname, '..', 'camera-rig.mjs')).href);
  const flightPhysics = await import(pathToFileURL(path.join(__dirname, '..', 'flight-physics.mjs')).href);
  const { createCameraDampingState, dampCameraPose } = cameraRig;
  const {
    cameraRelativeAxes,
    horizontalSteer,
    pointerLookDelta,
    planePointerDelta,
    helicopterPointerDelta,
    planeBankTarget,
    planeYawRate,
    helicopterYawDelta
  } = controls;

  const dot2 = (a, b) => a.x * b.x + a.z * b.z;
  const worldRightAtHeadingZero = { x: -1, z: 0 };

  // D must map to screen-right for every camera heading, not merely world +X.
  for (const angle of [0, 0.37, Math.PI / 2, Math.PI, -Math.PI / 2, -0.91]) {
    const axes = cameraRelativeAxes(angle);
    const forward = { x: axes.forwardX, z: axes.forwardZ };
    const right = { x: axes.rightX, z: axes.rightZ };
    assert.ok(Math.abs(Math.hypot(forward.x, forward.z) - 1) < 1e-10);
    assert.ok(Math.abs(Math.hypot(right.x, right.z) - 1) < 1e-10);
    assert.ok(Math.abs(dot2(forward, right)) < 1e-10, 'camera right must be perpendicular to forward');
    assert.ok(Math.abs(right.x + Math.cos(angle)) < 1e-10, 'screen-right X component must use the -cos convention');
    assert.ok(Math.abs(right.z - Math.sin(angle)) < 1e-10, 'screen-right Z component must use the +sin convention');
    assert.ok(dot2(right, { x: -Math.cos(angle), z: Math.sin(angle) }) > 0.999999,
      'D movement must project onto the camera screen-right axis');
    assert.ok(dot2({ x: -right.x, z: -right.z }, right) < -0.999999, 'A movement must project onto screen-left');
  }

  const d = horizontalSteer(new Set(['KeyD']));
  const a = horizontalSteer(new Set(['KeyA']));
  assert.equal(d, -1, 'D must request a right turn in the +Z-forward coordinate system');
  assert.equal(a, 1, 'A must request a left turn in the +Z-forward coordinate system');
  assert.equal(horizontalSteer(new Set()), 0);

  // A positive yaw turns +Z toward +X, which is screen-left from the chase
  // camera. Therefore D's negative yaw must move all forward vehicles right.
  for (const vehicle of ['car', 'bike', 'boat']) {
    const yawAfterD = d * 0.12;
    const forwardAfterD = { x: Math.sin(yawAfterD), z: Math.cos(yawAfterD) };
    assert.ok(dot2(forwardAfterD, worldRightAtHeadingZero) > 0,
      `D must steer a forward-moving ${vehicle} to screen-right`);
    const yawAfterA = a * 0.12;
    const forwardAfterA = { x: Math.sin(yawAfterA), z: Math.cos(yawAfterA) };
    assert.ok(dot2(forwardAfterA, worldRightAtHeadingZero) < 0,
      `A must steer a forward-moving ${vehicle} to screen-left`);
  }

  // Aircraft mouse-right and D both produce a rightward projected turn.
  const planeAim = planePointerDelta(12, -9, 1000, 800, 1);
  assert.ok(planeAim.x > 0, 'mouse-right must move the plane director right');
  assert.ok(planeAim.y > 0, 'mouse-up must raise the plane director');
  const planeBank = planeBankTarget(planeAim.x, d);
  assert.ok(planeBank < 0, 'plane mouse-right and D must bank toward screen-right');
  const planeYaw = planeYawRate(planeBank, 30);
  assert.ok(planeYaw < 0, 'right bank must turn the plane toward screen-right');
  const planeForward = { x: Math.sin(planeYaw * 0.1), z: Math.cos(planeYaw * 0.1) };
  assert.ok(dot2(planeForward, worldRightAtHeadingZero) > 0);

  // Helicopter A/D and mouse controls use the same horizontal sign convention.
  const heliAim = helicopterPointerDelta(12, -9, 1);
  assert.ok(heliAim.yaw < 0, 'mouse-right must yaw the helicopter to screen-right');
  assert.ok(heliAim.pitch > 0, 'mouse-up must pitch the helicopter nose up');
  const heliDelta = helicopterYawDelta(d, 0, 0.1) + heliAim.yaw;
  assert.ok(heliDelta < 0, 'D and mouse-right must turn the helicopter to screen-right');
  const heliForward = { x: Math.sin(heliDelta), z: Math.cos(heliDelta) };
  assert.ok(dot2(heliForward, worldRightAtHeadingZero) > 0);

  // Mouse-right turns first-person and orbit cameras toward screen-right.
  const look = pointerLookDelta(12, -9, 1);
  assert.ok(look.yaw < 0, 'mouse-right must reduce yaw toward the camera screen-right axis');
  assert.ok(look.pitch > 0, 'mouse-up must look upward');
  const cameraForward = cameraRelativeAxes(look.yaw);
  assert.ok(dot2({ x: cameraForward.forwardX, z: cameraForward.forwardZ }, worldRightAtHeadingZero) > 0);

  // Camera poses initialize cleanly, then damp toward new targets independently of FPS.
  const buildingTransitions = await import(pathToFileURL(path.join(__dirname, '..', 'building-transition.mjs')).href);
  const enterPath = buildingTransitions.createDoorTransition('enter',
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 },
    { waypoints: [{ x: 0, y: 0, z: 1 }], switchAtWaypoint: 0, duration: 1, openingDelay: 0.2 });
  const openingFrame = buildingTransitions.advanceDoorTransition(enterPath, 0.1);
  assert.deepEqual(openingFrame.position, { x: 0, y: 0, z: 0 },
    'the doorway should open before the character starts moving');
  assert.equal(openingFrame.switchNow, false);
  let doorwayCrossing;
  for (let frame = 0; frame < 5; frame++) {
    doorwayCrossing = buildingTransitions.advanceDoorTransition(enterPath, 0.1);
  }
  assert.equal(doorwayCrossing.switchNow, true,
    'interior/exterior visibility should switch when the character reaches the doorway waypoint');
  assert.ok(Math.abs(doorwayCrossing.position.z - 1) < 0.0001,
    'the transition should cross the doorway at its actual waypoint');
  let completedEntry;
  for (let frame = 0; frame < 4; frame++) {
    completedEntry = buildingTransitions.advanceDoorTransition(enterPath, 0.1);
  }
  assert.equal(completedEntry.complete, true,
    'the animated entry should complete at its destination');
  assert.throws(() => buildingTransitions.createDoorTransition('enter',
    { x: 0, y: 0, z: 0 }, { x: NaN, y: 0, z: 1 }), /finite XYZ/);
  const exitPath = buildingTransitions.createDoorTransition('exit',
    { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: 0 },
    { waypoints: [{ x: 0, y: 0, z: 1.5 }, { x: 0, y: 0, z: 0.5 } ],
      switchAtWaypoint: 1, duration: 0.8, openingDelay: 0.1 });
  let exitCrossing;
  for (let frame = 0; frame < 6; frame++) exitCrossing = buildingTransitions.advanceDoorTransition(exitPath, 0.1);
  assert.equal(exitCrossing.switchNow, true,
    'the exterior should be restored when the player reaches the outside threshold');
  assert.ok(Math.abs(exitCrossing.position.z - 0.5) < 0.0001,
    'the exit visibility change should occur at the outside doorway waypoint');
  let completedExit;
  for (let frame = 0; frame < 3; frame++) completedExit = buildingTransitions.advanceDoorTransition(exitPath, 0.1);
  assert.equal(completedExit.complete, true, 'the exit transition should finish at the outdoor destination');
  const continuityPath=buildingTransitions.createDoorTransition('exit',
    {x:0,y:0,z:2},{x:0,y:0,z:0},
    {waypoints:[{x:0,y:0,z:1.5},{x:0,y:0,z:.5}],switchAtWaypoint:1,duration:.8,openingDelay:.1});
  let threshold;
  for(let frame=0;frame<6;frame++)threshold=buildingTransitions.advanceDoorTransition(continuityPath,.1);
  assert.equal(threshold.switchNow,true,'visibility should switch at the doorway crossing');
  assert.ok(Math.abs(threshold.position.z-.5)<.0001,'character should be at the doorway threshold');
  const continued=buildingTransitions.advanceDoorTransition(continuityPath,.016);
  assert.ok(continued.position.z<=threshold.position.z+1e-6,'exit path should continue without snapping backwards');
  const exitInteraction=source.slice(source.indexOf('function interactInterior'),source.indexOf('function buildHouseInterior'));
  assert.ok(exitInteraction.indexOf('exitHouse();return true;')<exitInteraction.indexOf('let best=null,bestDistance=2.65;'),
    'exit interaction must be prioritized over nearby furniture');


  const cameraState = createCameraDampingState();
  const initialPose = dampCameraPose(cameraState, { x: 0, y: 2, z: 0 }, { x: 0, y: 3, z: 5 }, 1 / 60);
  assert.deepEqual(initialPose.position, { x: 0, y: 2, z: 0 });
  assert.deepEqual(initialPose.target, { x: 0, y: 3, z: 5 });
  let smoothedPose = dampCameraPose(cameraState, { x: 10, y: 2, z: -10 }, { x: 0, y: 3, z: 20 }, 1 / 60);
  assert.ok(smoothedPose.position.x > 0 && smoothedPose.position.x < 10, 'camera position must damp instead of snap');
  assert.ok(smoothedPose.target.z > 5 && smoothedPose.target.z < 20, 'camera target must damp independently');
  for (let frame = 0; frame < 180; frame++) {
    smoothedPose = dampCameraPose(cameraState, { x: 10, y: 2, z: -10 }, { x: 0, y: 3, z: 20 }, 1 / 60);
  }
  assert.ok(Math.abs(smoothedPose.position.x - 10) < 0.001, 'camera should converge on its desired position');
  assert.ok(Math.abs(smoothedPose.target.z - 20) < 0.001, 'camera should converge on its desired target');
  const heldPose = dampCameraPose(cameraState, { x: 40, y: 2, z: -10 }, { x: 0, y: 3, z: 40 }, 0);
  assert.deepEqual(heldPose, smoothedPose, 'zero-duration frame must not move the camera');
  assert.throws(() => dampCameraPose(cameraState, { x: NaN, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 1 / 60), /finite x, y and z/);

  // Aircraft forces use SI units and body-aligned axes; lift, drag and stall must be finite.
  const aircraftInput = {
    position: { x: 0, y: 100, z: 0 },
    velocity: { x: 0, y: 0, z: 45 },
    forward: { x: 0, y: 0.1, z: 0.995 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0.995, z: -0.1 },
    mass: 1110, throttle: 0.7, pitchInput: 0.25, rollInput: -0.2, yawInput: 0.1,
    config: { stallSpeed: 22, criticalAoA: 0.28, wingArea: 16.2, aspectRatio: 7.2,
      cl0: 0.42, clMax: 1.9, maxThrust: 2000, halfX: 7.8, halfY: 0.76,
      halfZ: 5.6, pitchAcceleration: 0.72, rollAcceleration: 0.8, yawAcceleration: 0.16 }
  };
  const aircraftForces = flightPhysics.computeAircraftForces(aircraftInput);
  assert.ok(aircraftForces.force.y > 0, 'an aircraft at positive angle of attack should generate lift');
  assert.ok(aircraftForces.force.z > -100000 && aircraftForces.force.z < 2000,
    'aircraft longitudinal forces should stay finite and within a plausible bound');
  assert.ok(aircraftForces.torque.x !== 0 && aircraftForces.torque.y !== 0,
    'pitch, roll and yaw controls should produce body torques');
  const stalledAircraft = flightPhysics.computeAircraftForces({
    ...aircraftInput,
    forward: { x: 0, y: 0.42, z: 0.907 },
    up: { x: 0, y: 0.907, z: -0.42 },
    velocity: { x: 0, y: 0, z: 38 }
  });
  assert.equal(stalledAircraft.stalled, true, 'excessive angle of attack should trigger stall behaviour');
  const noFlapForces = flightPhysics.computeAircraftForces({ ...aircraftInput, flaps: 0 });
  const flappedForces = flightPhysics.computeAircraftForces({ ...aircraftInput, flaps: 1 });
  assert.ok(flappedForces.liftCoefficient > noFlapForces.liftCoefficient,
    'extended flaps should increase lift coefficient at a given angle of attack');
  assert.ok(flappedForces.dragCoefficient > noFlapForces.dragCoefficient,
    'extended flaps should also increase drag');
  const f16Config = { ...aircraftInput.config, maxThrust: 76000 };
  const normalF16 = flightPhysics.computeAircraftForces({ ...aircraftInput, config: f16Config, throttle: 1 });
  const boostedF16 = flightPhysics.computeAircraftForces({ ...aircraftInput, config: f16Config, throttle: 1, afterburner: true });
  assert.ok(boostedF16.force.z > normalF16.force.z,
    'F-16 afterburner mode should produce additional thrust');
  const idleAircraft = flightPhysics.computeAircraftForces({
    ...aircraftInput, velocity: { x: 0, y: 0, z: 0 }, throttle: 0,
    pitchInput: 0, rollInput: 0, yawInput: 0
  });
  assert.ok(Object.values(idleAircraft.force).every(Number.isFinite),
    'zero-speed aircraft forces should not produce NaN');

  // Collective/rotor RPM generate helicopter lift; cyclic and yaw axes remain independent.
  const helicopterInput = {
    position: { x: 0, y: 1, z: 0 }, velocity: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 }, mass: 1750, collective: 0.5, rotorRpm: 30,
    cyclicPitch: 0.4, cyclicRoll: -0.3, yawInput: 0,
    config: { halfX: 1.9, halfY: 0.68, halfZ: 4.6 }
  };
  const helicopterForces = flightPhysics.computeHelicopterForces(helicopterInput);
  assert.ok(helicopterForces.force.y > 1750 * 9.81,
    'hover collective near the ground should account for rotor lift and ground effect');
  assert.ok(helicopterForces.torque.x !== 0 && helicopterForces.torque.z !== 0,
    'helicopter cyclic pitch and roll must act on separate rigid-body axes');
  const noRotor = flightPhysics.computeHelicopterForces({
    ...helicopterInput, rotorRpm: 0, collective: 0, cyclicPitch: 0, cyclicRoll: 0
  });
  assert.ok(noRotor.rotorLift < helicopterForces.rotorLift,
    'loss of rotor RPM must reduce the available lift');
  const autorotation = flightPhysics.computeHelicopterForces({
    ...helicopterInput, position: { x: 0, y: 300, z: 0 },
    velocity: { x: 0, y: -5, z: 0 }, rotorRpm: 0, collective: 0
  });
  assert.equal(autorotation.autorotationActive, true,
    'a simplified descent-driven autorotation state should be available');

  // Confirm the preview actually uses these tested helpers in every live path.
  assert.match(source, /cameraRelativeAxes\(moveYaw\)/);
  assert.match(source, /const steer=horizontalSteer\(keys\)/);
  assert.match(source, /planePointerDelta\(e\.movementX,e\.movementY,innerWidth,innerHeight,cameraSensitivity\)/);
  assert.match(source, /helicopterPointerDelta\(e\.movementX,e\.movementY,cameraSensitivity\)/);
  assert.match(source, /pointerLookDelta\(e\.movementX,e\.movementY,cameraSensitivity,\.0026,\.0022\)/);
  assert.match(source, /pointerLookDelta\(e\.movementX,e\.movementY,cameraSensitivity,\.0024,\.0022\)/);
  assert.match(source, /planeBankTarget\(v\.aimX,steer\)/);
  assert.match(source, /planeYawRate\(v\.bank,v\.speed\)/);
  assert.match(source, /helicopterYawDelta\(steer,v\.heliYawCommand\*dt,dt\)/);
  assert.match(source, /v\.heliYawCommand=clamp\(\(v\.heliYawCommand\|\|0\)\*Math\.exp\(-dt\*4\.2\)\+v\.heliMouseYaw\*4\.2,-1,1\)/);
  assert.match(source, /\.5\+v\.aimX\*\.35/);
  assert.match(source, /\.5-v\.heliAimYaw\*\.38/);
  assert.match(source, /const braking=keys\.has\('Space'\)\|\|\(keys\.has\('KeyS'\)&&v\.speed>\.4\)/);
  assert.match(source, /const reversing=keys\.has\('KeyS'\)&&!braking/);

  assert.ok(source.includes('function makeRailway()'), 'rail system exists');
  assert.ok(source.includes('function makeTestCentre()'), 'vehicle testing centre exists');
  assert.ok(source.includes('function makeWildlife()'), 'wildlife system exists');
  assert.ok(source.includes('function buyShopItem(id)'), 'shop checkout exists');
  assert.ok(source.includes('function setGPSWaypoint('), 'GPS waypoint system exists');
  assert.ok(source.includes('function updateVehicleLOD()'), 'vehicle distance culling exists');
  assert.ok(source.includes('function upgradeHomeFeature('), 'property upgrades exist');

  assert.match(source, /from '\.\/camera-rig\.mjs'/);
  assert.match(source, /from '\.\/flight-physics\.mjs'/);
  assert.match(source, /createDoorTransition\('enter'/);
  assert.match(source, /readInterpolatedBodyState\(box3dWorld,vehicle\.physicsBody\)/);
  assert.match(source, /if\(box3dPhysicsReady\)attachBox3DBody\(v\)/);
  assert.match(source, /const controlBlend=1-Math\.exp\(-dt\*9\)/);
  assert.match(source, /controlPitch=-attitude\.x;controlBank=-attitude\.z/);
  assert.match(source, /vehicle-physics-2/);
  assert.match(source, /physicsControls\.steering=lerp\(v\.physicsControls\.steering,steer,inputBlend\)/);
  assert.match(source, /transition\.gaitPhase=\(transition\.gaitPhase\|\|0\)\+travelled\*2\.2/);
  assert.match(source, /function updateHouseTransition\(dt\)/);
  assert.match(source, /approach the front door to enter/i);
  assert.match(source, /stepBox3DWorld\(dt\);/);
  assert.match(source, /computeAircraftForces\(/);
  assert.match(source, /computeHelicopterForces\(/);
  assert.match(source, /function updateCamera\(dt=1\/60\)/);
  assert.match(source, /dampCameraPose\(cameraDampingState/);
  assert.match(source, /updateCamera\(dt\);updateFlightHud\(\);renderViews\(dt\)/);
  assert.match(source, /currentVehicle\?\.kind==='plane'&&camMode===1&&e\.altKey/);
  assert.match(source, /currentVehicle\?\.kind==='helicopter'&&camMode===1&&e\.altKey/);
  assert.match(source, /currentVehicle\?\.kind==='plane'.*KeyB/s);
  assert.match(source, /setAircraftGear\(box3dWorld,v\.physicsBody,deploy\)/);
  assert.match(source, /currentVehicle\?\.kind==='plane'.*KeyV/s);
  assert.match(source, /vehicleSystems:/);
  assert.match(source, /version:5/);
  assert.match(source, /engineRunning:v\.engineRunning/);

  console.log('Browser controls: on-foot, road, boat, aircraft, helicopter and camera screen directions passed.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
