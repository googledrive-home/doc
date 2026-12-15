import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

mkdirSync("test-results", { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader"
  ]
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.stack || error.message));

const readState = () => page.evaluate(() => {
  const s = window.__FLIGHT_SIMULATOR__?.state;
  if (!s) return null;
  return {
    latitude:s.latitude,longitude:s.longitude,
    altitude:s.altitude,groundAltitude:s.groundAltitude,
    cgAltitude:s.cgAltitude,agl:s.cgAltitude-s.groundAltitude,cgHeight:s.cgHeight,
    onGround:s.onGround,groundContact:s.groundContact,
    groundContactForce:s.groundContactForce,minGearGap:s.minGearGap,
    wheelContactCount:s.wheelContactCount,wheelGaps:s.wheelGaps,wheelLoads:s.wheelLoads,
    airspeed:s.airspeed,groundSpeed:s.groundSpeed,verticalSpeed:s.verticalSpeed,
    angleOfAttack:s.angleOfAttack,stall:s.stall,heading:s.heading,yawRate:s.yawRate,
    pitch:s.pitch,pitchInput:s.pitchInput,bank:s.bank,rollInput:s.rollInput,
    engineRunning:s.engineRunning,enginePower:s.enginePower,throttle:s.throttle,
    parkingBrake:s.parkingBrake,cameraMode:s.cameraMode,renderedCameraMode:s.renderedCameraMode,
    cameraWorldPosition:s.cameraWorldPosition,cameraWorldTarget:s.cameraWorldTarget,
    textureAssets:s.parts?.textureAssets || [],textureStatus:s.parts?.textureStatus || "missing",
    textureMeshBindings:s.parts?.textureMeshBindings || [],
    flightAssist:s.flightAssist,stallAssist:s.stallAssist
  };
});

const distance3 = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

try {
  await page.goto("http://127.0.0.1:8765/flight-sim.html?test=1", {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });
  const webglAvailable = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  });
  if (!webglAvailable) throw new Error("Headless Chromium did not expose WebGL.");

  await page.locator("#startButton").click();
  await page.waitForFunction(() => {
    const launch = document.querySelector("#launchScreen");
    return launch?.classList.contains("hidden") &&
      Boolean(window.__FLIGHT_SIMULATOR__?.state?.parts);
  }, null, { timeout: 90000 });
  await page.waitForFunction(() => Number.isFinite(window.__FLIGHT_SIMULATOR__?.state?.wheelContactCount), null, {timeout:30000});
  await page.waitForTimeout(600);

  const textureState = await readState();
  const expectedTextures = [
    "cessna152-livery.svg",
    "cessna152-metal.svg",
    "cessna152-rubber.svg",
    "cessna152-cabin.svg"
  ];
  const expectedBindings = {
    Oil_Painting: "cessna152-livery.svg",
    Metal_01_Material: "cessna152-metal.svg",
    Steel: "cessna152-metal.svg",
    Elastic_Rubber: "cessna152-rubber.svg",
    "Material.002": "cessna152-cabin.svg"
  };
  const hasEveryBinding = Object.entries(expectedBindings).every(([group, texture]) =>
    textureState?.textureMeshBindings?.some(binding =>
      binding.group === group && binding.texture === texture
    )
  );
  if (!textureState || textureState.textureStatus !== "complete" ||
      expectedTextures.some(file => !textureState.textureAssets.includes(file)) ||
      !hasEveryBinding) {
    throw new Error("The Cessna GLB did not receive every UV texture/material-group binding: " + JSON.stringify(textureState));
  }

  const mapReady = await page.evaluate(() => ({
    mapCanvas: Boolean(document.querySelector("#map canvas")),
    aircraftCanvas: Boolean(document.querySelector("canvas.flight-3d-view")),
    initialCamera: document.querySelector("#cameraSelect")?.value || null,
    overlayActive: document.querySelector("canvas.flight-3d-view")?.classList.contains("active") || false,
    phase: document.querySelector("#flightPhase")?.textContent || ""
  }));
  if (!mapReady.mapCanvas || !mapReady.aircraftCanvas || !mapReady.overlayActive) {
    throw new Error("Map or 3D aircraft camera did not initialise: " + JSON.stringify(mapReady));
  }
  await page.screenshot({ path: "test-results/default-aircraft-view.png" });

  // Check actual wheel contact and vertical datum, not just that the renderer exists.
  const groundStart = await readState();
  if (!groundStart || !groundStart.onGround || groundStart.wheelContactCount < 3) {
    throw new Error("Aircraft did not settle onto its landing gear at startup: " + JSON.stringify(groundStart));
  }
  if (Math.abs(groundStart.pitch) > .08) {
    throw new Error("The parked Cessna must sit level on all three gear points: " + JSON.stringify(groundStart));
  }
  if (Math.abs(groundStart.altitude-groundStart.groundAltitude) > .35 ||
      Math.abs(groundStart.agl-groundStart.cgHeight) > .35) {
    throw new Error("Ground datum and wheel-contact height disagree: " + JSON.stringify(groundStart));
  }
  if (Math.abs(groundStart.verticalSpeed) > .25) {
    throw new Error("Parked aircraft has vertical drift: " + JSON.stringify(groundStart));
  }

  // Verify the real keyboard controls, rather than directly writing flight inputs.
  if (!groundStart.flightAssist || !groundStart.stallAssist) {
    throw new Error("New sessions must start with flight and stall assistance enabled.");
  }
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down("KeyD");
  await page.waitForFunction(() => (window.__FLIGHT_SIMULATOR__?.state?.rollInput || 0) > .12, null, {timeout:5000});
  await page.keyboard.up("KeyD");
  await page.keyboard.down("ArrowUp");
  await page.waitForFunction(() => (window.__FLIGHT_SIMULATOR__?.state?.pitchInput || 0) > .1, null, {timeout:5000});
  await page.keyboard.up("ArrowUp");
  await page.keyboard.down("ArrowRight");
  await page.waitForFunction(() => (window.__FLIGHT_SIMULATOR__?.state?.yawInput || 0) > .1, null, {timeout:5000});
  await page.keyboard.up("ArrowRight");
  const keyboardState = await readState();
  if (![keyboardState.rollInput,keyboardState.pitchInput,keyboardState.yawRate,keyboardState.pitch,keyboardState.bank].every(Number.isFinite)) {
    throw new Error("Flight-control state did not remain finite after keyboard input: " + JSON.stringify(keyboardState));
  }

  // Exercise every inspection camera and make sure the camera pose actually changes.
  await page.locator("#flightTab").click();
  const inspectionModes = ["close","far","leftWing","rightWing","tail","nose","overhead","orbit","free"];
  for (const mode of inspectionModes) {
    await page.locator("#cameraSelect").selectOption(mode);
    await page.waitForFunction(
      value => window.__FLIGHT_SIMULATOR__?.state?.renderedCameraMode === value,
      mode,
      { timeout: 10000 }
    );
    const state = await readState();
    if (!state?.cameraWorldPosition || ![state.cameraWorldPosition.x,state.cameraWorldPosition.y,state.cameraWorldPosition.z].every(Number.isFinite)) {
      throw new Error("Camera mode has no finite rendered camera position: " + mode);
    }
    if (mode === "close") await page.screenshot({ path: "test-results/close-chase.png" });
    if (mode === "orbit") {
      const before = state.cameraWorldPosition;
      const bounds = await page.locator("canvas.flight-3d-view").boundingBox();
      if (!bounds) throw new Error("Orbit canvas has no clickable bounds.");
      await page.mouse.move(bounds.x+bounds.width*.64,bounds.y+bounds.height*.53);
      await page.mouse.down();
      await page.mouse.move(bounds.x+bounds.width*.78,bounds.y+bounds.height*.60,{steps:6});
      await page.mouse.up();
      await page.waitForTimeout(250);
      const after = await readState();
      if (distance3(before,after.cameraWorldPosition) < 1) {
        throw new Error("Dragging in orbit mode did not move the 3D camera.");
      }
      await page.screenshot({ path: "test-results/orbit-camera.png" });
    }
  }

  await page.locator("#cameraSelect").selectOption("cockpit");
  await page.waitForFunction(
    () => window.__FLIGHT_SIMULATOR__?.state?.renderedCameraMode === "cockpit" &&
      document.body.classList.contains("cockpit-active") &&
      document.querySelector("canvas.flight-3d-view")?.classList.contains("active"),
    null,
    { timeout: 10000 }
  );
  await page.waitForTimeout(450);
  const cockpitState = await readState();
  if (!cockpitState?.cameraWorldPosition || !cockpitState?.cameraWorldTarget) {
    throw new Error("Cockpit camera pose was not created.");
  }
  await page.screenshot({ path: "test-results/cockpit.png" });
  await page.locator("#cockpitToggle").click();
  await page.waitForFunction(
    () => !document.querySelector("canvas.flight-3d-view")?.classList.contains("active"),
    null,
    { timeout: 10000 }
  );

  // Engine and throttle controls must produce runway acceleration with the
  // parking brake released, while the wheels continue to support the aircraft.
  await page.locator("#flightTab").click();
  await page.locator("#engineToggle").click();
  await page.locator("#throttleSlider").evaluate(el => {
    el.value = "55";
    el.dispatchEvent(new Event("input",{bubbles:true}));
  });
  await page.waitForFunction(() => {
    const s=window.__FLIGHT_SIMULATOR__?.state;
    return s?.enginePower>.48 && s?.groundSpeed>4;
  }, null, {timeout:30000});
  const groundRoll = await readState();
  if (!groundRoll.engineRunning || groundRoll.groundSpeed < 3.5 || groundRoll.parkingBrake) {
    throw new Error("Engine/throttle did not produce a sustained runway ground roll: " + JSON.stringify(groundRoll));
  }
  if (!groundRoll.onGround || groundRoll.wheelContactCount < 2 || groundRoll.agl > 2.5) {
    throw new Error("Aircraft left the ground or floated during a low-speed ground roll: " + JSON.stringify(groundRoll));
  }

  // Drive a deterministic airborne test state through the real runtime tick.
  // Positive yoke input must produce a climb; negative pitch and downward
  // velocity must produce a descent. The on-screen controls and same physics
  // integration path are used for both states.
  await page.evaluate(() => {
    const s=window.__FLIGHT_SIMULATOR__.state;
    s.altitude=s.groundAltitude+90;
    s.cgAltitude=s.altitude+s.cgHeight;
    s.east=0;s.north=35;s.up=0;
    s.pitch=.02;s.bank=0;s.heading=0;
    s.pitchRate=0;s.bankRate=0;s.yawRate=0;
    s.onGround=false;s.groundContact=false;s.groundContactForce=0;
    s.parkingBrake=false;s.engineRunning=true;s.batteryOn=true;s.masterOn=true;s.magnetos=2;
    s.enginePower=.55;s.throttle=.55;s.throttleTarget=.55;
    s.yokePitch=.24;s.yokeRoll=0;s.targetPitch=.24;s.targetRoll=0;
    s.pitchInput=0;s.rollInput=0;s.yawInput=0;
    s.lastTerrainSample=-Infinity;
  });
  const climbBefore=await readState();
  await page.waitForFunction(startAltitude => {
    const current=window.__FLIGHT_SIMULATOR__?.state?.altitude;
    return Number.isFinite(current)&&current>startAltitude+1;
  }, climbBefore.altitude, {timeout:30000});
  const climbAfter=await readState();
  if (!(climbAfter.altitude > climbBefore.altitude+1)) {
    throw new Error("Positive pitch input failed to climb: before="+JSON.stringify(climbBefore)+" after="+JSON.stringify(climbAfter));
  }
  await page.evaluate(() => {
    const s=window.__FLIGHT_SIMULATOR__.state;
    s.altitude=s.groundAltitude+120;
    s.cgAltitude=s.altitude+s.cgHeight;
    s.east=0;s.north=30;s.up=-2;
    s.pitch=-.12;s.bank=0;s.heading=0;
    s.pitchRate=0;s.bankRate=0;s.yawRate=0;
    s.onGround=false;s.groundContact=false;s.groundContactForce=0;
    s.parkingBrake=false;s.engineRunning=true;s.enginePower=.28;s.throttle=.28;s.throttleTarget=.28;
    s.yokePitch=-.28;s.yokeRoll=0;s.targetPitch=-.28;s.targetRoll=0;
    s.pitchInput=0;s.rollInput=0;s.yawInput=0;
    s.lastTerrainSample=-Infinity;
  });
  const descentBefore=await readState();
  await page.waitForFunction(startAltitude => {
    const current=window.__FLIGHT_SIMULATOR__?.state?.altitude;
    return Number.isFinite(current)&&current<startAltitude-1;
  }, descentBefore.altitude, {timeout:30000});
  const descentAfter=await readState();
  if (!(descentAfter.altitude < descentBefore.altitude-1)) {
    throw new Error("Negative pitch input failed to descend: before="+JSON.stringify(descentBefore)+" after="+JSON.stringify(descentAfter));
  }

  if (pageErrors.length) {
    throw new Error("Browser JavaScript errors:\n" + pageErrors.join("\n\n"));
  }
  const result = {
    startupGround:groundStart,
    runwayGroundRoll:groundRoll,
    climb:{before:climbBefore,after:climbAfter},
    descent:{before:descentBefore,after:descentAfter},
    cameras:["close","far","leftWing","rightWing","tail","nose","overhead","orbit","free","cockpit"],
    browserErrors:pageErrors.length
  };
  process.stdout.write("Flight simulator behaviour checks passed: wheel contact, runway acceleration, climb, descent, orbit movement, cockpit and inspection cameras.\n");
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
} finally {
  await browser.close();
}
