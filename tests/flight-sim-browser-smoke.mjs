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
// Keep airport labels deterministic in headless CI. Production still uses the
// live OurAirports CSV; tests use a small standards-compatible fixture so a
// transient external data outage cannot masquerade as a Radar rendering bug.
await page.route("https://davidmegginson.github.io/ourairports-data/airports.csv",route=>route.fulfill({
  status:200,
  headers:{"access-control-allow-origin":"*"},
  contentType:"text/csv; charset=utf-8",
  body:[
    "id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,gps_code,iata_code,local_code,home_link,wikipedia_link,keywords",
    "1,KJFK,large_airport,John F Kennedy International Airport,40.6413,-73.7781,13,NA,US,US-NY,New York,KJFK,JFK,JFK,,,",
    "2,EGLL,large_airport,London Heathrow Airport,51.47,-0.4543,83,EU,GB,GB-ENG,London,EGLL,LHR,LHR,,,",
    "3,EGPH,medium_airport,Edinburgh Airport,55.95,-3.3725,135,EU,GB,GB-SCT,Edinburgh,EGPH,EDI,EDI,,,",
    "4,EGPR,small_airport,Barra Airport,57.025,-7.443,5,EU,GB,GB-SCT,Barra,EGPR,BRR,BRR,,,"
  ].join("\n")+"\n"
}));
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.stack || error.message));

const readState = () => page.evaluate(() => {
  const s = window.__FLIGHT_SIMULATOR__?.state;
  if (!s) return null;
  return {
    latitude:s.latitude,longitude:s.longitude,
    altitude:s.altitude,groundAltitude:s.groundAltitude,
    simulationTime:s.time,up:s.up,enginePower:s.enginePower,throttle:s.throttle,
    cgAltitude:s.cgAltitude,agl:s.cgAltitude-s.groundAltitude,cgHeight:s.cgHeight,
    onGround:s.onGround,groundContact:s.groundContact,
    groundContactForce:s.groundContactForce,minGearGap:s.minGearGap,
    wheelContactCount:s.wheelContactCount,wheelGaps:s.wheelGaps,wheelLoads:s.wheelLoads,
    airspeed:s.airspeed,groundSpeed:s.groundSpeed,verticalSpeed:s.verticalSpeed,
    angleOfAttack:s.angleOfAttack,stall:s.stall,heading:s.heading,yawRate:s.yawRate,
    pitch:s.pitch,pitchInput:s.pitchInput,bank:s.bank,rollInput:s.rollInput,
    targetPitch:s.targetPitch,targetRoll:s.targetRoll,targetYaw:s.targetYaw,
    engineRunning:s.engineRunning,enginePower:s.enginePower,throttle:s.throttle,
    parkingBrake:s.parkingBrake,cameraMode:s.cameraMode,renderedCameraMode:s.renderedCameraMode,
    cameraWorldPosition:s.cameraWorldPosition,cameraWorldTarget:s.cameraWorldTarget,
    cockpitRigReady:Boolean(s.cockpitRigReady),
    cockpitRendererReady:Boolean(s.cockpitRendererReady),
    cockpitBodyActive:document.body.classList.contains("cockpit-active"),
    cockpitCanvasActive:Boolean(document.querySelector("canvas.flight-3d-view")?.classList.contains("active")),
    cockpitRenderCount:s.cockpitRenderCount||0,
    textureAssets:s.parts?.textureAssets || [],textureStatus:s.parts?.textureStatus || "missing",
    textureMeshBindings:s.parts?.textureMeshBindings || [],
    flightAssist:s.flightAssist,stallAssist:s.stallAssist,
    contactPoints:s.contactPoints,cgZ:s.parts?.contactCGZ||0,
    noseWheel:Boolean(s.parts?.noseWheel),
    cameraOrbitBearing:s.cameraOrbitBearing,cameraOrbitPitch:s.cameraOrbitPitch,
    cameraMapBearing:s.cameraMapBearing,cameraMapPitch:s.cameraMapPitch,
    cameraFollowOffset:s.cameraFollowOffset||null,
    cameraFollowDiagnostics:s.cameraFollowDiagnostics||null,
    mapMaxPitch:window.__FLIGHT_SIM_MAP__?.getMaxPitch?.()||62,
    overlayActive:document.querySelector("canvas.flight-3d-view")?.classList.contains("active")||false,
    startPinVisible:Boolean(document.querySelector("#map .maplibregl-marker")),
    externalCameraRenderer:s.externalCameraRenderer,
    mapLayerRenderCount:s.mapLayerRenderCount,
    renderedAircraftWorldScale:s.renderedAircraftWorldScale,
    renderedAircraftWorldSpan:s.renderedAircraftWorldSpan,
    renderedAircraftNdc:s.renderedAircraftNdc,
    renderedAircraftScreenBounds:s.renderedAircraftScreenBounds||null,
    mapProjection:window.__FLIGHT_SIM_MAP__?.getProjection?.()?.type||null,
    customLayerRegistered:s.customLayerRegistered,
    customLayerOnAdd:s.customLayerOnAdd,
    customLayerRenderInvocations:s.customLayerRenderInvocations||0,
    customLayerRendererReady:s.customLayerRendererReady,
    customLayerLastExitReason:s.customLayerLastExitReason,
    mapHasAircraftLayer:Boolean(window.__FLIGHT_SIM_MAP__?.getLayer?.("flight-aircraft-3d")),
    rendererReady:Boolean(s.renderer),
    cameraMapPitch:s.cameraMapPitch,cameraMapMaxPitch:s.cameraMapMaxPitch,
    cameraMapZoom:s.cameraMapZoom,cameraAltitudeZoom:s.cameraAltitudeZoom||0,cameraTargetElevation:s.cameraTargetElevation,
    cameraCenterElevation:window.__FLIGHT_SIM_MAP__?.getCenterElevation?.(),
    cameraCenterClampedToGround:window.__FLIGHT_SIM_MAP__?.getCenterClampedToGround?.(),
    mapCenter:(()=>{const c=window.__FLIGHT_SIM_MAP__?.getCenter?.();return c?{lat:c.lat,lng:c.lng}:null;})(),
    renderedAircraftNdc:s.renderedAircraftNdc||null,
    mapGroundElevation:s.mapGroundElevation,
    renderedAircraftAGL:s.renderedAircraftAGL,
    renderedAircraftBaseElevation:s.renderedAircraftBaseElevation,
    renderedMapDiagnostics:s.renderedMapDiagnostics||null,
    rendererDrawCalls:s.renderer?.info?.render?.calls||0,
    rendererTriangles:s.renderer?.info?.render?.triangles||0,
    modelGroupVisible:Boolean(s.parts?.group?.visible),
    modelSceneAttached:s.parts?.group?.parent===s.scene,
    modelMeshCount:(()=>{let count=0;s.parts?.group?.traverse?.(o=>{if(o.isMesh)count++;});return count;})(),
    testMode:new URLSearchParams(window.location.search).get("test")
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

  const shellState=await page.evaluate(()=>({
    mapButton:Boolean(document.querySelector("#mapTab")),
    radarButton:Boolean(document.querySelector("#miniMapTab")),
    radarCanvas:Boolean(document.querySelector("#miniMapWorld canvas")),
    radarSearch:Boolean(document.querySelector("#airportRadarSearch")),
    aircraftCardCount:document.querySelectorAll(".aircraft-card").length,
    aircraftPreviewCount:document.querySelectorAll(".aircraft-card .aircraft-preview svg").length,
    hudRadius:getComputedStyle(document.querySelector(".flight-hud")).borderRadius
  }));
  if(shellState.mapButton||!shellState.radarButton||shellState.radarCanvas||
     !shellState.radarSearch||shellState.aircraftCardCount<3||
     shellState.aircraftPreviewCount!==shellState.aircraftCardCount||
     shellState.hudRadius!=="3px"){
    throw new Error("The new flight-deck shell or lazy Radar did not initialise correctly: "+JSON.stringify(shellState));
  }
  await page.locator("#miniMapTab").click();
  await page.waitForFunction(()=>Boolean(document.querySelector("#miniMapWorld canvas")),null,{timeout:20000});
  await page.waitForFunction(()=>{
    const radar=window.__FLIGHT_SIMULATOR__?.getMiniMap?.();
    return Boolean(radar?.getLayer?.("flight-mini-airport-large-labels")&&
      radar?.getLayer?.("flight-mini-airport-medium-labels")&&
      radar?.getLayer?.("flight-mini-airport-small-labels"));
  },null,{timeout:45000});
  const radarState=await page.evaluate(()=>{
    const radar=window.__FLIGHT_SIMULATOR__?.getMiniMap?.();
    return {
      airportLabels:Boolean(radar?.getLayer?.("flight-mini-airport-large-labels")&&
        radar?.getLayer?.("flight-mini-airport-medium-labels")&&radar?.getLayer?.("flight-mini-airport-small-labels")),
      airportMarkers:Boolean(radar?.getLayer?.("flight-mini-airport-large")&&radar?.getLayer?.("flight-mini-airport-medium")&&radar?.getLayer?.("flight-mini-airport-small")),
      routeAction:Boolean(document.querySelector("#setAirportRoute")),
      teleportAction:Boolean(document.querySelector("#teleportSelectedAirport")),
      airportSearch:Boolean(document.querySelector("#airportRadarSearch"))
    };
  });
  if(!radarState.airportLabels||!radarState.airportMarkers||
     !radarState.routeAction||!radarState.teleportAction||!radarState.airportSearch){
    throw new Error("Airport Radar labels and selection actions were not installed: "+JSON.stringify(radarState));
  }
  const radarMapBeforeClose=await page.evaluate(()=>{
    window.__RADAR_MAP_BEFORE_CLOSE__=window.__FLIGHT_SIMULATOR__?.getMiniMap?.();
    return Boolean(window.__RADAR_MAP_BEFORE_CLOSE__);
  });
  if(!radarMapBeforeClose)throw new Error("Airport Radar map instance was not available before closing.");
  await page.locator("#closeMiniMap").click();
  await page.waitForFunction(()=>Boolean(document.querySelector("#miniMapPanel")?.hidden),null,{timeout:10000});
  const radarAfterClose=await page.evaluate(()=>({
    mapRetained:window.__FLIGHT_SIMULATOR__?.getMiniMap?.()===window.__RADAR_MAP_BEFORE_CLOSE__,
    canvasRetained:Boolean(document.querySelector("#miniMapWorld canvas")),
    bodyClassCleared:!document.body.classList.contains("radar-active")
  }));
  if(!radarAfterClose.mapRetained||!radarAfterClose.canvasRetained||!radarAfterClose.bodyClassCleared){
    throw new Error("Closing Radar should hide and retain its map for fast reopen: "+JSON.stringify(radarAfterClose));
  }
  await page.locator("#miniMapTab").click();
  await page.waitForFunction(()=>!document.querySelector("#miniMapPanel")?.hidden &&
    window.__FLIGHT_SIMULATOR__?.getMiniMap?.()===window.__RADAR_MAP_BEFORE_CLOSE__,null,{timeout:10000});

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

  try {
    await page.waitForFunction(() => {
      const s=window.__FLIGHT_SIMULATOR__?.state;
      return Boolean(s&&s.customLayerOnAdd&&s.customLayerRendererReady&&s.customLayerRenderInvocations>0);
    },null,{timeout:15000,polling:100});
  } catch(error) {
    const lifecycle=await readState();
    throw new Error("MapLibre did not initialise and invoke the aircraft custom layer: "+JSON.stringify(lifecycle)+". "+error.message);
  }
  const mapReady = await page.evaluate(() => ({
    mapCanvas: Boolean(document.querySelector("#map canvas")),
    aircraftCanvas: Boolean(document.querySelector("canvas.flight-3d-view")),
    initialCamera: document.querySelector("#cameraSelect")?.value || null,
    overlayActive: document.querySelector("canvas.flight-3d-view")?.classList.contains("active") || false,
    startPinVisible:Boolean(document.querySelector("#map .maplibregl-marker")),
    phase: document.querySelector("#flightPhase")?.textContent || "",
    cameraMapPitch:window.__FLIGHT_SIMULATOR__?.state?.cameraMapPitch||0,
    customLayerRegistered:window.__FLIGHT_SIMULATOR__?.state?.customLayerRegistered,
    customLayerOnAdd:window.__FLIGHT_SIMULATOR__?.state?.customLayerOnAdd,
    customLayerRenderInvocations:window.__FLIGHT_SIMULATOR__?.state?.customLayerRenderInvocations||0,
    customLayerRendererReady:window.__FLIGHT_SIMULATOR__?.state?.customLayerRendererReady,
    customLayerLastExitReason:window.__FLIGHT_SIMULATOR__?.state?.customLayerLastExitReason,
    mapHasAircraftLayer:Boolean(window.__FLIGHT_SIM_MAP__?.getLayer?.("flight-aircraft-3d")),
    rendererReady:Boolean(window.__FLIGHT_SIMULATOR__?.state?.renderer),
    externalCameraRenderer:window.__FLIGHT_SIMULATOR__?.state?.externalCameraRenderer,
    mapLayerRenderCount:window.__FLIGHT_SIMULATOR__?.state?.mapLayerRenderCount||0,
    worldScale:window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftWorldScale||0,
    worldSpan:window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftWorldSpan||0,
    aircraftNdc:window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftNdc||null,
    mapGroundElevation:window.__FLIGHT_SIMULATOR__?.state?.mapGroundElevation,
    mapProjection:window.__FLIGHT_SIM_MAP__?.getProjection?.()?.type||null,
    cameraCenterClampedToGround:window.__FLIGHT_SIM_MAP__?.getCenterClampedToGround?.(),
    cameraCenterElevation:window.__FLIGHT_SIM_MAP__?.getCenterElevation?.(),
    mapZoom:window.__FLIGHT_SIM_MAP__?.getZoom?.()||0,
    mapPitch:window.__FLIGHT_SIM_MAP__?.getPitch?.()||0,
    mapMaxPitch:window.__FLIGHT_SIM_MAP__?.getMaxPitch?.()||0,
    aircraftScreenBounds:window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftScreenBounds||null,
    rendererDrawCalls:window.__FLIGHT_SIMULATOR__?.state?.renderer?.info?.render?.calls||0,
    rendererTriangles:window.__FLIGHT_SIMULATOR__?.state?.renderer?.info?.render?.triangles||0,
    modelGroupVisible:Boolean(window.__FLIGHT_SIMULATOR__?.state?.parts?.group?.visible),
    modelSceneAttached:window.__FLIGHT_SIMULATOR__?.state?.parts?.group?.parent===window.__FLIGHT_SIMULATOR__?.state?.scene,
    modelMeshCount:(()=>{let count=0;window.__FLIGHT_SIMULATOR__?.state?.parts?.group?.traverse?.(o=>{if(o.isMesh)count++;});return count;})(),
    aircraftAGL:window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftAGL,
    renderedBaseElevation:window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftBaseElevation,
    cameraFollowOffset:window.__FLIGHT_SIMULATOR__?.state?.cameraFollowOffset||null,
    cameraFollowDiagnostics:window.__FLIGHT_SIMULATOR__?.state?.cameraFollowDiagnostics||null,
    mapCenter:(()=>{const c=window.__FLIGHT_SIM_MAP__?.getCenter?.();return c?{lat:c.lat,lng:c.lng}:null;})()
  }));
  if (!mapReady.mapCanvas || mapReady.aircraftCanvas ||
      mapReady.initialCamera!=="chase" || mapReady.overlayActive || mapReady.startPinVisible ||
      mapReady.externalCameraRenderer || mapReady.mapProjection!=="mercator" ||
      mapReady.cameraCenterClampedToGround!==false ||
      mapReady.mapZoom<18.3 || mapReady.mapPitch<68 || mapReady.mapPitch>82 ||
      mapReady.mapMaxPitch<72 || mapReady.mapLayerRenderCount<1 ||
      !(mapReady.worldScale>0&&mapReady.worldSpan>0) ||
      mapReady.cameraMapPitch<68 || mapReady.cameraMapPitch>82 ||
      !mapReady.aircraftNdc ||
      ![mapReady.aircraftNdc.x,mapReady.aircraftNdc.y,mapReady.aircraftNdc.z].every(Number.isFinite) ||
      Math.abs(mapReady.aircraftNdc.x)>.9 || Math.abs(mapReady.aircraftNdc.y)>.9 ||
      !mapReady.aircraftScreenBounds || mapReady.aircraftScreenBounds.width<90 ||
      mapReady.aircraftScreenBounds.height<20 ||
      !mapReady.aircraftScreenBounds.inFront ||
      mapReady.aircraftScreenBounds.left<0 || mapReady.aircraftScreenBounds.top<0 ||
      mapReady.aircraftScreenBounds.right>1440 || mapReady.aircraftScreenBounds.bottom>900 ||
      !mapReady.modelGroupVisible || !mapReady.modelSceneAttached ||
      // The current UV model is consolidated into fewer, larger mesh objects;
      // triangle count and on-screen bounds are the meaningful render checks.
      mapReady.modelMeshCount<20 || mapReady.rendererDrawCalls<20 ||
      mapReady.rendererTriangles<20000 ||
      !Number.isFinite(mapReady.mapGroundElevation) ||
      Math.abs(mapReady.renderedBaseElevation-mapReady.mapGroundElevation-mapReady.aircraftAGL)>.01) {
    throw new Error("The initial world-orbit camera did not initialise at an oblique map angle: " + JSON.stringify(mapReady));
  }
  console.log("Aircraft world-render diagnostics:",JSON.stringify(await readState()));
  await page.screenshot({ path: "test-results/default-aircraft-view.png" });

  // Part 10: keep the same DEM source and aircraft ground datum while the map
  // crosses from the regional Mercator view to the elevated global globe.
  const terrainBefore = await page.evaluate(() => {
    const map=window.__FLIGHT_SIM_MAP__;
    const simulator=window.__FLIGHT_SIMULATOR__;
    const source=map?.getSource?.("elevation");
    if(source)window.__PART10_TERRAIN_SOURCE__=source;
    window.__PART10_GROUND_DATUM__={
      altitude:simulator?.state?.altitude,
      groundAltitude:simulator?.state?.groundAltitude
    };
    simulator?.setCameraMode?.("map");
    map?.jumpTo({zoom:3.2,pitch:0});
    return {hasSource:Boolean(source),projection:map?.getProjection?.()?.type||null};
  });
  if(!terrainBefore.hasSource)throw new Error("The regional view did not start with an active elevation source.");
  await page.waitForFunction(()=>{
    const map=window.__FLIGHT_SIM_MAP__;
    return Boolean(map?.getProjection?.()?.type==="globe"&&
      map.getSource?.("elevation")===window.__PART10_TERRAIN_SOURCE__);
  },null,{timeout:20000,polling:100});
  await page.waitForFunction(()=>{
    const map=window.__FLIGHT_SIM_MAP__;
    const centre=map?.getCenter?.();
    return Boolean(centre&&Number.isFinite(map.queryTerrainElevation?.([centre.lng,centre.lat])));
  },null,{timeout:20000,polling:200});
  const globalTerrain=await page.evaluate(()=>{
    const map=window.__FLIGHT_SIM_MAP__;
    const state=window.__FLIGHT_SIMULATOR__?.state;
    const centre=map.getCenter();
    return {
      projection:map.getProjection?.()?.type||null,
      sameSource:map.getSource("elevation")===window.__PART10_TERRAIN_SOURCE__,
      elevation:map.queryTerrainElevation([centre.lng,centre.lat]),
      altitude:state?.altitude,groundAltitude:state?.groundAltitude
    };
  });
  if(globalTerrain.projection!=="globe"||!globalTerrain.sameSource||
     !Number.isFinite(globalTerrain.elevation)){
    throw new Error("Global Globe view lost its DEM terrain source: "+JSON.stringify(globalTerrain));
  }
  await page.evaluate(()=>window.__FLIGHT_SIM_MAP__?.jumpTo({zoom:18.5,pitch:68}));
  await page.waitForFunction(()=>{
    const map=window.__FLIGHT_SIM_MAP__;
    return Boolean(map?.getProjection?.()?.type==="mercator"&&
      map.getSource?.("elevation")===window.__PART10_TERRAIN_SOURCE__);
  },null,{timeout:20000,polling:100});
  const regionalTerrain=await page.evaluate(()=>{
    const map=window.__FLIGHT_SIM_MAP__;
    const simulator=window.__FLIGHT_SIMULATOR__;
    const state=simulator?.state;
    const centre=map.getCenter();
    simulator?.setCameraMode?.("chase");
    simulator?.updateCamera?.();
    return {
      projection:map.getProjection?.()?.type||null,
      sameSource:map.getSource("elevation")===window.__PART10_TERRAIN_SOURCE__,
      elevation:map.queryTerrainElevation([centre.lng,centre.lat]),
      altitude:state?.altitude,groundAltitude:state?.groundAltitude,
      startAltitude:window.__PART10_GROUND_DATUM__?.altitude,
      startGroundAltitude:window.__PART10_GROUND_DATUM__?.groundAltitude,
      terrainZeroFallbackCount:state?.terrainZeroFallbackCount||0,
      terrainDiscontinuityFallbackCount:state?.terrainDiscontinuityFallbackCount||0
    };
  });
  if(regionalTerrain.projection!=="mercator"||!regionalTerrain.sameSource||
     !(regionalTerrain.elevation>10)||
     Math.abs(regionalTerrain.altitude-regionalTerrain.startAltitude)>2||
     Math.abs(regionalTerrain.groundAltitude-regionalTerrain.startGroundAltitude)>2){
    throw new Error("Regional terrain reattachment changed the aircraft ground datum: "+JSON.stringify(regionalTerrain));
  }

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
  // Focus the actual map canvas with Playwright's locator before every key.
  // Using key names (for example "d") ensures Chromium emits code "KeyD",
  // which is what the simulator listens for.
  const flightCanvas=page.locator("#map canvas").first();
  await flightCanvas.evaluate(canvas=>{if(!canvas.hasAttribute("tabindex"))canvas.tabIndex=0;});
  await page.bringToFront();
  await flightCanvas.focus();
  await page.keyboard.down("d");
  try{
    await page.waitForFunction(() => {
      const s=window.__FLIGHT_SIMULATOR__?.state;
      return Boolean(s&&s.targetRoll>.4&&s.rollInput>.05);
    }, null, {timeout:10000});
  }finally{
    await page.keyboard.up("d");
  }
  await flightCanvas.focus();
  await page.keyboard.down("ArrowUp");
  try{
    await page.waitForFunction(() => {
      const s=window.__FLIGHT_SIMULATOR__?.state;
      return Boolean(s&&s.targetPitch>.3&&s.pitchInput>.05);
    }, null, {timeout:10000});
  }finally{
    await page.keyboard.up("ArrowUp");
  }
  await flightCanvas.focus();
  await page.keyboard.down("ArrowRight");
  try{
    await page.waitForFunction(() => {
      const s=window.__FLIGHT_SIMULATOR__?.state;
      return Boolean(s&&s.targetYaw>.9&&s.yawInput>.05);
    }, null, {timeout:10000});
  }catch(error){
    const current=await readState();
    const focus=await page.evaluate(()=>({
      tag:document.activeElement?.tagName||null,
      id:document.activeElement?.id||null,
      className:document.activeElement?.className||""
    }));
    throw new Error("ArrowRight keyboard input was not observed: "+
      JSON.stringify({targetYaw:current.targetYaw,yawInput:current.yawInput,focus,error:error.message}));
  }finally{
    await page.keyboard.up("ArrowRight");
  }
  const keyboardState = await readState();
  if (![keyboardState.rollInput,keyboardState.pitchInput,keyboardState.yawRate,keyboardState.pitch,keyboardState.bank].every(Number.isFinite)) {
    throw new Error("Flight-control state did not remain finite after keyboard input: " + JSON.stringify(keyboardState));
  }

  // Every exterior mode must use the same world-scaled renderer as the runway.
  // This catches the previous defect: the airplane was drawn on a separate,
  // metre-unaware overlay and looked enormous/airborne above the satellite map.
  // Exercise every inspection camera and ensure the world layer keeps rendering.
  await page.locator("#flightTab").click();
  // All exterior views now share the MapLibre world camera.
  const inspectionModes = ["close","far","leftWing","rightWing","tail","nose","overhead","orbit","free"];
  for (const mode of inspectionModes) {
    const renderCountBefore= (await readState()).mapLayerRenderCount;
    await page.locator("#cameraSelect").selectOption(mode);
    try{
      // renderedCameraMode is written inside the MapLibre custom-layer render
      // callback itself. Requiring its updated value plus a non-zero world-scale
      // model proves the selected camera was actually rendered; a strict frame
      // counter delta is brittle while MapLibre temporarily reports style loading.
      await page.waitForFunction(({selectedMode}) => {
        const s=window.__FLIGHT_SIMULATOR__?.state;
        const overlay=document.querySelector("canvas.flight-3d-view")?.classList.contains("active")||false;
        const minPitch=selectedMode==="overhead"?0:40;
        return Boolean(s&&s.cameraMode===selectedMode&&s.renderedCameraMode===selectedMode&&
          !s.externalCameraRenderer&&!overlay&&s.renderedAircraftWorldScale>0&&
          s.renderedAircraftWorldSpan>0&&s.cameraMapPitch>=minPitch);
      },{selectedMode:mode},{timeout:20000,polling:100});
    }catch(error){
      const diagnostics=await page.evaluate(()=>({
        state:window.__FLIGHT_SIMULATOR__?.state?{
          cameraMode:window.__FLIGHT_SIMULATOR__.state.cameraMode,
          renderedCameraMode:window.__FLIGHT_SIMULATOR__.state.renderedCameraMode,
          externalCameraRenderer:window.__FLIGHT_SIMULATOR__.state.externalCameraRenderer,
          mapLayerRenderCount:window.__FLIGHT_SIMULATOR__.state.mapLayerRenderCount,
          renderedAircraftWorldScale:window.__FLIGHT_SIMULATOR__.state.renderedAircraftWorldScale,
          renderedAircraftWorldSpan:window.__FLIGHT_SIMULATOR__.state.renderedAircraftWorldSpan,
          cameraMapPitch:window.__FLIGHT_SIMULATOR__.state.cameraMapPitch,
          customLayerLastExitReason:window.__FLIGHT_SIMULATOR__.state.customLayerLastExitReason
        }:null,
        map:window.__FLIGHT_SIM_MAP__?{
          projection:window.__FLIGHT_SIM_MAP__.getProjection?.()?.type,
          zoom:window.__FLIGHT_SIM_MAP__.getZoom?.(),
          pitch:window.__FLIGHT_SIM_MAP__.getPitch?.(),
          maxPitch:window.__FLIGHT_SIM_MAP__.getMaxPitch?.(),
          styleLoaded:window.__FLIGHT_SIM_MAP__.isStyleLoaded?.(),
          hasElevation:Boolean(window.__FLIGHT_SIM_MAP__.getSource?.("elevation"))
        }:null,
        overlay:document.querySelector("canvas.flight-3d-view")?.classList.contains("active")||false
      }));
      throw new Error("Exterior camera "+mode+" did not resume world rendering: "+
        JSON.stringify({renderCountBefore,diagnostics,error:error.message}));
    }
    const state = await readState();
    if(state.externalCameraRenderer||state.overlayActive||
       state.renderedCameraMode!==mode||
       !(state.renderedAircraftWorldScale>0&&state.renderedAircraftWorldSpan>0)){
      throw new Error("Exterior camera "+mode+" left world-scale map rendering: "+JSON.stringify(state));
    }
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
      // Fixed-step ground-contact settling continues during the 350 ms drag;
      // allow tiny attitude integration noise while still rejecting a real
      // aircraft response to orbit-camera input.
      if(Math.abs(after.heading-before.heading)>.01||
         Math.abs(after.pitch-before.pitch)>.01||
         Math.abs(after.bank-before.bank)>.01||
         Math.abs(after.latitude-before.latitude)>.000001||
         Math.abs(after.longitude-before.longitude)>.000001){
        throw new Error("Orbit drag changed the aircraft attitude or position: before="+JSON.stringify(before)+" after="+JSON.stringify(after));
      }
      if(after.cameraMapPitch<5||after.cameraMapPitch>82){
        throw new Error("Orbit camera pitch is outside its available range: "+after.cameraMapPitch);
      }
    }
    if(mode==="free"){
      const beforeAxes=await readState();
      const setRange=async(id,value)=>page.locator("#"+id).evaluate((el,nextValue)=>{
        el.value=String(nextValue);
        el.dispatchEvent(new Event("input",{bubbles:true}));
      },value);
      await setRange("cameraLookX",35);
      await setRange("cameraLookY",-18);
      await setRange("cameraLookZ",-4);
      await page.waitForFunction(()=>{
        const current=window.__FLIGHT_SIMULATOR__?.state;
        return current?.cameraLookX===35&&current?.cameraLookY===-18&&current?.cameraLookZ===-4;
      },null,{timeout:5000});
      await page.waitForTimeout(180);
      const afterAxes=await readState();
      const bearingDelta=((afterAxes.cameraMapBearing-beforeAxes.cameraMapBearing+540)%360)-180;
      if(Math.abs(bearingDelta-35)>3||
         afterAxes.cameraMapPitch>beforeAxes.cameraMapPitch-14||
         afterAxes.cameraMapZoom>beforeAxes.cameraMapZoom-1.5){
        throw new Error("FREE ORBIT X/Y/Z sliders did not move the view as expected: before="+
          JSON.stringify(beforeAxes)+" after="+JSON.stringify(afterAxes));
      }
      await page.locator("#cameraAxisReset").evaluate(el=>el.click());
      await page.waitForFunction(()=>{
        const current=window.__FLIGHT_SIMULATOR__?.state;
        return current?.cameraLookX===0&&current?.cameraLookY===0&&current?.cameraLookZ===-2;
      },null,{timeout:5000});
    }
    // Default exterior screenshot above already captures the same world-scale renderer.
    // Avoid a second full-page WebGL capture after orbit drags; state/render checks
    // above still cover the Close preset without the expensive duplicate readback.
  }

  // Camera selection lives inside the FLIGHT tab; re-open that panel after
  // the orbit drag test, then wait for the control to be genuinely actionable.
  await page.locator("#flightTab").click();
  // Use the dedicated cockpit button for this mode transition. The camera
  // select is exercised for every exterior mode above; the topbar button is
  // the primary, always-visible cockpit entry control.
  await page.locator("#cockpitToggle").evaluate(el=>el.click());
  try {
    // Wait only on simulator state here. DOM classes are checked separately
    // below, so one transient layout read cannot mask a successfully rendered frame.
    await page.waitForFunction(() => {
      const s=window.__FLIGHT_SIMULATOR__?.state;
      return s?.cameraMode === "cockpit" &&
        s?.renderedCameraMode === "cockpit" &&
        s?.externalCameraRenderer === true &&
        s?.cockpitRendererReady === true &&
        s?.cockpitRigReady === true &&
        s?.cockpitRenderCount > 0 &&
        Boolean(s?.cameraWorldPosition && s?.cameraWorldTarget);
    },null,{timeout:20000,polling:100});
  } catch(error) {
    throw new Error("Cockpit renderer did not produce a frame: "+
      JSON.stringify(await readState())+" original="+error.message);
  }
  await page.waitForTimeout(450);
  const cockpitState = await readState();
  if (!cockpitState?.cameraWorldPosition || !cockpitState?.cameraWorldTarget ||
      !cockpitState.cockpitBodyActive || !cockpitState.cockpitCanvasActive) {
    throw new Error("Cockpit frame rendered but its UI/overlay state was not active: "+JSON.stringify(cockpitState));
  }

  await page.locator("#cockpitToggle").evaluate(el=>el.click());
  await page.waitForFunction(
    () => !document.querySelector("canvas.flight-3d-view")?.classList.contains("active") &&
      !document.body.classList.contains("cockpit-active") &&
      !document.querySelector("#gameDock")?.hidden,
    null,
    { timeout: 10000 }
  );

  // FLIGHT was opened before the camera sequence and remains the selected
  // dock tab. Verify that cockpit exit restores the panel instead of clicking
  // the topbar a second time while the WebGL/map scene is repainting.
  if(!await page.locator("#dock-flight").evaluate(el=>el.classList.contains("active"))){
    throw new Error("Leaving cockpit mode did not restore the Flight controls panel.");
  }

  // Engine and throttle controls must produce runway acceleration with the
  // parking brake released, while the wheels continue to support the aircraft.
  // Use the actual button's click handler without a pointer action: the
  // WebGL map and the transparent world canvas can intercept physical clicks
  // even after cockpit mode has been closed.
  await page.locator("#engineToggle").evaluate(el=>el.click());
  await page.locator("#throttleSlider").evaluate(el => {
    el.value = "55";
    el.dispatchEvent(new Event("input",{bubbles:true}));
  });
  try {
    await page.waitForFunction(() => {
      const s=window.__FLIGHT_SIMULATOR__?.state;
      return s?.engineRunning===true&&s?.enginePower>.48&&s?.groundSpeed>3.0;
    }, null, {timeout:30000});
  } catch(error) {
    throw new Error("Engine/throttle did not produce runway acceleration: "+
      JSON.stringify(await readState())+" browserErrors="+JSON.stringify(pageErrors)+
      " original="+error.message);
  }
  const groundRoll = await readState();
  if (!groundRoll.engineRunning || groundRoll.groundSpeed < 3.0 || groundRoll.parkingBrake) {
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
    // Start with a stable, powered climb-entry condition (above the
    // trainer's stall margin) so this checks the live integration loop rather
    // than asking a low-power, near-minimum-speed aircraft to climb instantly.
    s.east=0;s.north=38;s.up=0;
    s.pitch=.08;s.bank=0;s.heading=0;
    s.pitchRate=0;s.bankRate=0;s.yawRate=0;
    s.onGround=false;s.groundContact=false;s.groundContactForce=0;
    s.parkingBrake=false;s.engineRunning=true;s.batteryOn=true;s.masterOn=true;s.magnetos=2;
    s.enginePower=.9;s.throttle=.9;s.throttleTarget=.9;
    s.yokePitch=.30;s.yokeRoll=0;s.targetPitch=.30;s.targetRoll=0;
    s.pitchInput=0;s.rollInput=0;s.yawInput=0;
    s.lastTerrainSample=-Infinity;
  });
  const climbBefore=await readState();
  try {
    await page.waitForFunction(startAltitude => {
      const current=window.__FLIGHT_SIMULATOR__?.state?.altitude;
      return Number.isFinite(current)&&current>startAltitude+1;
    }, climbBefore.altitude, {timeout:30000});
  } catch(error) {
    const climbDebug=await readState();
    throw new Error("Climb test timed out. before="+JSON.stringify(climbBefore)+
      " after="+JSON.stringify(climbDebug)+" browserErrors="+JSON.stringify(pageErrors)+
      " original="+error.message);
  }
  const climbAfter=await readState();
  if (!(climbAfter.altitude > climbBefore.altitude+1)) {
    throw new Error("Positive pitch input failed to climb: before="+JSON.stringify(climbBefore)+" after="+JSON.stringify(climbAfter));
  }
  const cameraPositionError=climbAfter.mapCenter
    ?Math.hypot((climbAfter.mapCenter.lng-climbAfter.longitude)*111320*Math.cos(climbAfter.latitude*Math.PI/180),
                (climbAfter.mapCenter.lat-climbAfter.latitude)*111320)
    :Infinity;
  if(!(Math.abs(climbAfter.cameraMapZoom-climbBefore.cameraMapZoom)<.05&&
       climbAfter.cameraTargetElevation>climbBefore.cameraTargetElevation+1&&
       Math.abs(climbAfter.cameraCenterElevation-climbAfter.cameraTargetElevation)<.5&&
       climbAfter.cameraAltitudeZoom===0&&cameraPositionError<4&&
       climbAfter.cameraCenterClampedToGround===false)){
    throw new Error("The chase camera did not stay locked to aircraft position/elevation at fixed zoom: before="+JSON.stringify(climbBefore)+" after="+JSON.stringify(climbAfter));
  }
  if(!climbAfter.renderedAircraftNdc||
     Math.abs(climbAfter.renderedAircraftNdc.x)>.55||
     Math.abs(climbAfter.renderedAircraftNdc.y)>.55){
    throw new Error("The aircraft did not stay near the chase-camera aim point: "+JSON.stringify(climbAfter));
  }
  try {
    await page.waitForFunction(() => {
      const b=window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftScreenBounds;
      return Boolean(b&&b.inFront&&b.left>=0&&b.right<=innerWidth&&
        b.top>=0&&b.bottom<=innerHeight);
    },null,{timeout:10000,polling:100});
  } catch(error) {
    throw new Error("The world camera did not keep the climbing Cessna in frame: "+
      JSON.stringify(await readState())+" original="+error.message);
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
  try {
    await page.waitForFunction(() => {
      const b=window.__FLIGHT_SIMULATOR__?.state?.renderedAircraftScreenBounds;
      return Boolean(b&&b.inFront&&b.left>=0&&b.right<=innerWidth&&
        b.top>=0&&b.bottom<=innerHeight);
    },null,{timeout:10000,polling:100});
  } catch(error) {
    throw new Error("The world camera did not keep the descending Cessna in frame: "+
      JSON.stringify(await readState())+" original="+error.message);
  }

  const descentBefore=await readState();
  try{
    await page.waitForFunction(startAltitude => {
      const current=window.__FLIGHT_SIMULATOR__?.state?.altitude;
      return Number.isFinite(current)&&current<startAltitude-1;
    }, descentBefore.altitude, {timeout:30000});
  }catch(error){
    const descentDebug=await readState();
    throw new Error("Descent test timed out. before="+JSON.stringify(descentBefore)+
      " after="+JSON.stringify(descentDebug)+" browserErrors="+JSON.stringify(pageErrors)+
      " original="+error.message);
  }
  const descentAfter=await readState();
  if (!(descentAfter.altitude < descentBefore.altitude-1)) {
    throw new Error("Negative pitch input failed to descend: before="+JSON.stringify(descentBefore)+" after="+JSON.stringify(descentAfter));
  }

  // Select the user's converted A380 only after the rest of the core
  // simulator checks have exercised the existing aircraft and cameras.
  await page.locator("#aircraftTab").click();
  await page.locator('[data-aircraft="airbusA380"]').click();
  try{
    await page.waitForFunction(()=>{
      const current=window.__FLIGHT_SIMULATOR__?.state;
      return current?.aircraftType==="airbusA380"&&
        current?.parts?.group?.userData?.aircraftType==="airbusA380"&&
        current?.parts?.modelSource?.includes("supplied A380");
    },null,{timeout:60000,polling:100});
  }catch(error){
    throw new Error("The supplied A380 GLB was not loaded as the selected flight model: "+
      JSON.stringify(await readState())+" browserErrors="+JSON.stringify(pageErrors)+
      " original="+error.message);
  }
  const a380State=await page.evaluate(()=>{
    const current=window.__FLIGHT_SIMULATOR__?.state;
    const parts=current?.parts;
    let meshCount=0,triangles=0;
    parts?.group?.traverse?.(object=>{
      if(!object.isMesh)return;
      meshCount++;
      const geometry=object.geometry;
      const indices=geometry?.index?.count;
      const vertices=geometry?.getAttribute?.("position")?.count||0;
      triangles+=Math.floor((indices||vertices)/3);
    });
    return {
      modelType:parts?.group?.userData?.aircraftType||null,
      modelSource:parts?.modelSource||null,
      dimensions:parts?.measuredDimensionsMetres||null,
      sourceAnimationTracks:parts?.group?.userData?.sourceAnimationTracks,
      proceduralAnimations:parts?.group?.userData?.proceduralAnimations,
      contactCount:parts?.contactPoints?.length||0,
      meshCount,triangles,
      gearNodeCount:parts?.animation?.gearNodeCount||0,
      flapNodeCount:parts?.animation?.flapNodeCount||0,
      engineFanCount:parts?.animation?.engineFanCount||0,
      textureStatus:parts?.textureStatus||null,
      hasElevator:Boolean(parts?.group?.getObjectByName?.("A380 animated elevator")),
      hasRudder:Boolean(parts?.group?.getObjectByName?.("A380 animated rudder")),
      engineFanRotation:parts?.engineFans?.[0]?.rotation?.z||0,
      fallbackGearCount:parts?.fallbackGearAssemblies?.length||0,
      fallbackWheelCount:parts?.fallbackWheelNodes?.length||0,
      fallbackGearTravel:parts?.fallbackGearAssemblies?.[0]?.position?.y||0,
      fallbackFlapCount:parts?.fallbackFlapPivots?.length||0,
      fallbackFlapRotation:parts?.fallbackFlapPivots?.[0]?.rotation?.x||0,
      animation:{...parts?.animation}
    };
  });
  if(a380State.modelType!=="airbusA380"||
     !a380State.modelSource?.includes("supplied")||
     a380State.contactCount!==5||a380State.meshCount<15||a380State.triangles<100000||
     a380State.gearNodeCount<2||a380State.flapNodeCount<1||a380State.engineFanCount<2||
     (a380State.fallbackGearCount>0&&a380State.fallbackWheelCount<20)||
     (a380State.fallbackGearCount===0&&a380State.gearNodeCount<2)||
     (a380State.fallbackFlapCount===0&&a380State.flapNodeCount<1)||
     !a380State.proceduralAnimations||!a380State.hasElevator||!a380State.hasRudder||
     !a380State.textureStatus?.fuselage||!a380State.textureStatus?.engine||
     !a380State.textureStatus?.flaps||!a380State.textureStatus?.doors||
     !a380State.dimensions||Math.abs(a380State.dimensions.wingspan-79.75)>.01||
     Math.abs(a380State.dimensions.length-72.72)>.01){
    throw new Error("The imported A380 geometry, scale, gear or controls are incomplete: "+JSON.stringify(a380State));
  }
  await page.evaluate(()=>{
    const parts=window.__FLIGHT_SIMULATOR__.state.parts;
    parts.update(.05,{
      enginePower:.8,engineRunning:true,gearDown:false,groundSpeed:25,
      surfaces:{roll:.45,pitch:.3,yaw:.2,flaps:1}
    });
  });
  const a380Animated=await page.evaluate(()=>{
    const parts=window.__FLIGHT_SIMULATOR__?.state?.parts;
    return {
      gearBlend:parts?.animation?.gearBlend,
      flapBlend:parts?.animation?.flapBlend,
      fanAngle:parts?.animation?.fanAngle,
      engineFanRotation:parts?.engineFans?.[0]?.rotation?.z,
      elevatorPitch:parts?.group?.getObjectByName?.("A380 animated elevator")?.rotation?.x,
      rudderYaw:parts?.group?.getObjectByName?.("A380 animated rudder")?.rotation?.y,
      fallbackGearTravel:parts?.fallbackGearAssemblies?.[0]?.position?.y||0,
      fallbackGearNodeY:parts?.gearNodes?.[0]?.position?.y||0,
      fallbackFlapRotation:parts?.fallbackFlapPivots?.[0]?.rotation?.x||0,
      sourceFlapRotation:parts?.flapNodes?.[0]?.rotation?.x||0
    };
  });
  if(!(a380Animated.gearBlend<1&&a380Animated.flapBlend>.05&&
       a380Animated.fanAngle>0&&a380Animated.engineFanRotation!==a380State.engineFanRotation&&
       Math.abs(a380Animated.elevatorPitch)>.01&&Math.abs(a380Animated.rudderYaw)>.01&&
       (a380State.fallbackGearCount===0||a380Animated.fallbackGearTravel>.01)&&
       (a380State.fallbackFlapCount===0
         ?Math.abs(a380Animated.sourceFlapRotation)>.01
         :Math.abs(a380Animated.fallbackFlapRotation)>.01))){
    throw new Error("A380 engine, landing gear, flaps or flight controls did not animate: "+
      JSON.stringify({before:a380State,after:a380Animated}));
  }
  await page.screenshot({path:"test-results/a380-loaded-view.png"});
  // Verify the F-16 flight-test aircraft can be selected and its unarmed
  // afterburner, retractable gear and flight controls animate in-browser.
  await page.locator("#aircraftTab").evaluate(el=>el.click());
  await page.locator('[data-aircraft="f16"]').evaluate(el=>el.click());
  try{
    await page.waitForFunction(()=>{
      const current=window.__FLIGHT_SIMULATOR__?.state;
      return current?.aircraftType==="f16"&&current?.parts?.group?.name==="f16";
    },null,{timeout:10000,polling:100});
  }catch(error){
    throw new Error("F-16 did not become the selected aircraft: "+
      JSON.stringify(await readState())+" original="+error.message);
  }
  await page.evaluate(()=>{
    const parts=window.__FLIGHT_SIMULATOR__.state.parts;
    parts.update(.2,{enginePower:1,engineRunning:true,afterburner:true,gearDown:false,
      groundSpeed:40,surfaces:{roll:.4,pitch:.3,yaw:.2,flaps:1}});
  });
  const f16State=await page.evaluate(()=>{
    const parts=window.__FLIGHT_SIMULATOR__?.state?.parts;
    let meshes=0;
    parts?.group?.traverse?.(object=>{if(object.isMesh)meshes++;});
    return {
      type:parts?.type,specName:parts?.spec?.name,meshCount:meshes,
      contactCount:parts?.contactPoints?.length||0,
      hasAfterburner:Boolean(parts?.afterburner),
      afterburnerVisible:Boolean(parts?.afterburner?.visible),
      gearTravel:parts?.gearRetractGroup?.position?.y||0,
      flapRotation:parts?.flaps?.[0]?.rotation?.x||0,
      aileronCount:parts?.ailerons?.length||0
    };
  });
  if(f16State.type!=="f16"||f16State.meshCount<25||f16State.contactCount!==3||
     !f16State.hasAfterburner||!f16State.afterburnerVisible||
     !(f16State.gearTravel>.05)||Math.abs(f16State.flapRotation)<.01||
     f16State.aileronCount!==2){
    throw new Error("F-16 model or procedural flight systems are incomplete: "+JSON.stringify(f16State));
  }


  // Parts 16-23: verify radar-local traffic, OPS feedback, avionics controls,
  // checklist, runway approach placeholder and local quick-flight slots.
  const radarVisible=await page.evaluate(()=>!document.querySelector("#miniMapPanel")?.hidden);
  if(!radarVisible)await page.locator("#miniMapTab").click();
  await page.waitForFunction(()=>!document.querySelector("#miniMapPanel")?.hidden,null,{timeout:10000});
  await page.locator("#flightOpsTab").click();
  await page.waitForFunction(() => {
    const panel=document.querySelector("#flightOpsPanel");
    const traffic=document.querySelector("#flightOpsTraffic")?.textContent||"";
    const radar=window.__FLIGHT_SIMULATOR__?.getMiniMap?.();
    const radio=document.querySelector("#flightOpsRadio")?.textContent||"";
    return Boolean(panel&&!panel.hidden&&traffic.includes("4 nearby")&&
      radar?.getSource?.("flight-sim-traffic")&&radio.includes("SIM ATC"));
  },null,{timeout:15000,polling:150});
  await page.locator("#flightOpsTrack").click();
  await page.waitForFunction(() => {
    const map=window.__FLIGHT_SIM_MAP__;
    return Boolean(map?.getSource?.("flight-recorder-track")&&
      map?.getLayer?.("flight-recorder-track-line"));
  },null,{timeout:10000,polling:150});
  await page.locator("#flightOpsApHeading").click();
  const apArmed=await page.evaluate(()=>({
    enabled:window.__FLIGHT_SIMULATOR__?.state?.autopilot?.enabled,
    headingHold:window.__FLIGHT_SIMULATOR__?.state?.autopilot?.headingHold
  }));
  if(!apArmed.enabled||!apArmed.headingHold)throw new Error("Heading-hold control did not arm the simulated autopilot.");
  await page.locator("#flightOpsApMaster").click();
  await page.locator("#flightOpsSave").click();
  const avionicsState=await page.evaluate(()=>{
    const slider=document.querySelector("#flightOpsReplay");
    const stored=JSON.parse(localStorage.getItem("flightSimSavedSessions")||"[]");
    return {
      traffic:document.querySelector("#flightOpsTraffic")?.textContent||"",
      navigation:document.querySelector("#flightOpsNavigation")?.textContent||"",
      radio:document.querySelector("#flightOpsRadio")?.textContent||"",
      recorder:document.querySelector("#flightOpsRecorderStatus")?.textContent||"",
      replayEnabled:Boolean(slider&&!slider.disabled),
      replayMax:Number(slider?.max||0),
      trackLayer:Boolean(window.__FLIGHT_SIM_MAP__?.getLayer?.("flight-recorder-track-line")),
      checklistCount:document.querySelectorAll("#flightOpsChecklist li").length,
      approachPanel:Boolean(document.querySelector("#flightOpsApproach")),
      autopilotDisabled:window.__FLIGHT_SIMULATOR__?.state?.autopilot?.enabled===false,
      savedSlot:Boolean(stored[0]&&stored[0].schemaVersion===1)
    };
  });
  if(!avionicsState.traffic.includes("4 nearby")||
     !avionicsState.radio.includes("SIM ATC")||
     !avionicsState.recorder.includes("RECORDING")||
     !avionicsState.replayEnabled||avionicsState.replayMax<1||
     !avionicsState.trackLayer||avionicsState.checklistCount<8||
     !avionicsState.approachPanel||!avionicsState.autopilotDisabled||!avionicsState.savedSlot){
    throw new Error("Flight operations or avionics UI did not initialise: "+JSON.stringify(avionicsState));
  }

  if (pageErrors.length) {
    throw new Error("Browser JavaScript errors:\n" + pageErrors.join("\n\n"));
  }
  const result = {
    startupGround:groundStart,
    runwayGroundRoll:groundRoll,
    climb:{before:climbBefore,after:climbAfter},
    descent:{before:descentBefore,after:descentAfter},
    a380:{loaded:a380State,animated:a380Animated},
    f16:f16State,
    cameras:["close","far","leftWing","rightWing","tail","nose","overhead","orbit","free","cockpit"],
    browserErrors:pageErrors.length
  };
  process.stdout.write("Flight simulator checks passed: terrain, flight dynamics, cameras, aircraft models, local AI traffic, simulated ATC, flight recorder, autopilot, checklist and runway guidance.\n");
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
} finally {
  await browser.close();
}
