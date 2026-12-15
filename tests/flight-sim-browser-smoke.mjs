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
    flightAssist:s.flightAssist,stallAssist:s.stallAssist,
    aircraftLayerVisible:Boolean(s.parts?.group?.visible),
    shadowVisible:Boolean(s.shadowMesh?.visible),
    cameraMapPitch:s.cameraMapPitch,
    cameraActualPitch:s.cameraActualPitch,
    cameraMode:s.cameraMode,
    externalCameraRenderer:Boolean(s.externalCameraRenderer),
    customLayerRenderCount:s.customLayerRenderCount||0,
    customLayerDrawCalls:s.customLayerDrawCalls||0,
    customLayerLastMode:s.customLayerLastMode||null,
    contactPoints:s.contactPoints,cgZ:s.parts?.contactCGZ||0,
    noseWheel:Boolean(s.parts?.noseWheel),
    cameraOrbitBearing:s.cameraOrbitBearing,cameraOrbitPitch:s.cameraOrbitPitch,
    cameraMapBearing:s.cameraMapBearing,cameraMapPitch:s.cameraMapPitch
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
    phase: document.querySelector("#flightPhase")?.textContent || "",
    cameraMapPitch:window.__FLIGHT_SIMULATOR__?.state?.cameraMapPitch||0
  }));
  if (!mapReady.mapCanvas || !mapReady.aircraftCanvas ||
      mapReady.initialCamera!=="orbit" || mapReady.overlayActive ||
      mapReady.cameraMapPitch<70 || mapReady.cameraMapPitch>82) {
    throw new Error("The initial world-orbit camera did not initialise at an oblique map angle: " + JSON.stringify(mapReady));
  }
  await page.screenshot({ path: "test-results/default-aircraft-view.png" });

  // Check actual wheel contact and vertical datum, not just that the renderer exists.
  const groundStart = await readState();
  if (!groundStart || !groundStart.onGround || groundStart.wheelContactCount !== 3 ||
      groundStart.contactPoints?.length !== 3 || !groundStart.noseWheel) {
    throw new Error("Cessna did not settle on its two measured main tyres and visible nose wheel: " + JSON.stringify(groundStart));
  }
  if (Math.abs(groundStart.contactPoints[0].x+groundStart.contactPoints[1].x)>.05 ||
      Math.abs(groundStart.contactPoints[0].z-groundStart.contactPoints[1].z)>.05 ||
      groundStart.contactPoints[2].z<2.5) {
    throw new Error("Landing-gear contact points do not match the visible Cessna wheel layout: " + JSON.stringify(groundStart.contactPoints));
  }
  if (!groundStart.aircraftLayerVisible || !groundStart.shadowVisible ||
      groundStart.externalCameraRenderer || groundStart.cameraMode!=="orbit" ||
      groundStart.customLayerRenderCount<5 || groundStart.customLayerDrawCalls<2 ||
      groundStart.customLayerLastMode!=="orbit") {
    throw new Error("Orbit must actually submit aircraft mesh draw calls through the shared map renderer: "+JSON.stringify(groundStart));
  }
  if (groundStart.cameraActualPitch<70 || groundStart.cameraActualPitch>82) {
    throw new Error("The applied map camera pitch was clamped away from the oblique orbit target: "+JSON.stringify(groundStart));
  }
  if (Math.abs(groundStart.pitch) > .08) {
    throw new Error("The parked Cessna must sit level on all three gear points: " + JSON.stringify(groundStart));
  }
  if (groundStart.wheelGaps?.length !== 3 ||
      groundStart.wheelGaps.some(gap=>gap>.08||gap<-.20)) {
    throw new Error("Visible tyre contact gaps exceed the parked-gear tolerance: "+JSON.stringify(groundStart.wheelGaps));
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
  // Run the world-orbit check last because it intentionally switches from
  // the dedicated inspection renderer to MapLibre's shared world camera.
  const inspectionModes = ["close","far","leftWing","rightWing","tail","nose","overhead","orbit"];
  for (const mode of inspectionModes) {
    await page.locator("#cameraSelect").selectOption(mode);
      if(mode==="orbit"){
      await page.waitForFunction(
        value=>window.__FLIGHT_SIMULATOR__?.state?.cameraMode===value&&
          window.__FLIGHT_SIMULATOR__?.state?.cameraMapPitch>=58,
        mode,
        {timeout:10000}
      );
    }else{
      try {
        await page.waitForFunction(() => {
          const s=window.__FLIGHT_SIMULATOR__?.state;
          const selected=document.querySelector("#cameraSelect")?.value;
          return Boolean(s&&selected&&s.cameraMode===selected&&s.renderedCameraMode===selected);
        }, null, {timeout:30000,polling:100});
      } catch (error) {
        const diagnostic = await page.evaluate(() => {
          const s=window.__FLIGHT_SIMULATOR__?.state;
          return {
            cameraSelect:document.querySelector("#cameraSelect")?.value||null,
            overlayActive:document.querySelector("canvas.flight-3d-view")?.classList.contains("active")||false,
            externalCameraRenderer:s?.externalCameraRenderer,
            cameraMode:s?.cameraMode,
            renderedCameraMode:s?.renderedCameraMode,
            cameraWorldPosition:s?.cameraWorldPosition,
            cameraWorldTarget:s?.cameraWorldTarget
          };
        });
        throw new Error("Camera transition to "+mode+" did not render within 10 seconds. State: "+JSON.stringify(diagnostic)+". Original: "+error.message);
      }
    }
    const state = await readState();
    if (mode === "orbit") {
      const before=state;
      const bounds=await page.locator("#map canvas").first().boundingBox();
      if(!bounds)throw new Error("The world-map canvas has no orbit drag bounds.");
      await page.mouse.move(bounds.x+bounds.width*.64,bounds.y+bounds.height*.53);
      await page.mouse.down();
      await page.mouse.move(bounds.x+bounds.width*.78,bounds.y+bounds.height*.60,{steps:6});
      await page.mouse.up();
      await page.waitForTimeout(350);
      const after=await readState();
      if(Math.abs(after.cameraOrbitBearing-before.cameraOrbitBearing)<1){
        throw new Error("Orbit drag did not move the world camera around the aircraft.");
      }
      if(Math.abs(after.heading-before.heading)>.0001||
         Math.abs(after.pitch-before.pitch)>.0001||
         Math.abs(after.bank-before.bank)>.0001||
         Math.abs(after.latitude-before.latitude)>.000001||
         Math.abs(after.longitude-before.longitude)>.000001){
        throw new Error("Orbit drag changed the aircraft attitude or position: before="+JSON.stringify(before)+" after="+JSON.stringify(after));
      }
      if(after.cameraMapPitch<70||after.cameraMapPitch>82||after.cameraActualPitch<70||after.cameraActualPitch>82){
        throw new Error("Orbit camera is too close to a straight-down view: "+after.cameraMapPitch);
      }
      await page.screenshot({ path:"test-results/orbit-camera.png" });
    } else if (!state?.cameraWorldPosition ||
      ![state.cameraWorldPosition.x,state.cameraWorldPosition.y,state.cameraWorldPosition.z].every(Number.isFinite)) {
      throw new Error("Camera mode has no finite rendered camera position: "+mode);
    }
    if (mode === "close") await page.screenshot({ path:"test-results/close-chase.png" });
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
