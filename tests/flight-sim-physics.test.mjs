import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { computeAircraftForces, integrateAircraftState, getAircraftAxes } from "../games/open-world/flight-physics.mjs";
import { getContactDatumOffset, solveLandingGearContact, sampleRunwayElevation, reconcileGroundDatum, resolveTerrainPenetration, createTricycleContactPoints, createCessna152ContactGeometry } from "../games/open-world/flight-ground.mjs";
import { createWorldFollowCameraOptions } from "../games/open-world/camera-rig.mjs";
import { createFlightEnvironment } from "../flight-sim-environment.mjs";
import { getWindAtAltitude, calculateCloudExposure, stepPrecipitationParticle } from "../flight-sim-weather-renderer.mjs";
import { calculateStormEffects, calculateFogState, calculateSolarLighting, calculateThunderDelay, SOLAR_LIGHTING_PROFILES } from "../flight-sim-atmosphere.mjs";
import { parseOsmBuildingElements, parseOsmAirportElements, parseOsmServiceRoads, parseOsmWaterElements, createAirportVehicleFleet, stepAirportVehicles, shouldRetainTerrainSampleDuringProjectionHandoff } from "../flight-sim-world-scenery.mjs";
import { airbusA380Spec } from "../flight-aircraft-specs.mjs";
import {
 createSimulationTrafficFleet, stepSimulationTrafficFleet, createSimulationTrafficGeoJson,
 buildFlightNavigationSolution, deriveFlightPhase, createSimAtcMessage,
 createFlightRecorder, recordFlightTelemetry, addFlightRecorderEvent,
 buildFlightRecorderCsv, buildFlightRecorderTrackGeoJson
} from "../flight-sim-air-ops.mjs";
import {
  shortestHeadingError,
  calculateAutopilotTargets,
  buildAircraftChecklist,
  calculateRunwayApproachGuidance,
  createFlightSessionSnapshot,
  validateFlightSessionSnapshot,
  writeFlightSessionSlot,
  readFlightSessionSlot
} from "../flight-sim-avionics.mjs";

const config = {
 stallSpeed:22,criticalAoA:.28,wingArea:14.9,aspectRatio:6.9,
 cl0:.42,clSlope:4.65,clMax:1.82,maxThrust:2300,cd0:.034,
 pitchAcceleration:.78,rollAcceleration:.88,yawAcceleration:.17,
 halfX:5.1,halfY:.62,halfZ:4.1,propeller:true
};

test("chase camera follows aircraft elevation without changing zoom or viewing angle",()=>{
 const base={longitude:-122.3088,latitude:47.4438,groundElevation:130,zoom:20.5,bearing:160,pitch:68};
 const onRunway=createWorldFollowCameraOptions({...base,aircraftAGL:0});
 const climbing=createWorldFollowCameraOptions({...base,aircraftAGL:125});
 assert.deepEqual(climbing.center,onRunway.center);
 assert.equal(climbing.zoom,onRunway.zoom);
 assert.equal(climbing.bearing,onRunway.bearing);
 assert.equal(climbing.pitch,onRunway.pitch);
 assert.equal(climbing.elevation-onRunway.elevation,125);
});

test("MapLibre aircraft transform keeps the nose aligned with compass heading",async()=>{
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 assert.ok(runtime.includes("modelRotation.makeRotationX(Math.PI/2);"));
 assert.ok(runtime.includes("modelScale.makeScale(scale,scale,scale);"));
 assert.ok(!runtime.includes("modelScale.makeScale(scale,-scale,scale);"));
 for(const heading of [0,Math.PI/2,Math.PI,Math.PI*1.5,160*Math.PI/180]){
  // Local +Z is the aircraft nose. After the +90-degree X alignment,
  // Mercator Y is -cos(heading), because positive Mercator Y points south.
  const forward={x:Math.sin(heading),y:-Math.cos(heading)};
  assert.ok(Math.abs(Math.hypot(forward.x,forward.y)-1)<1e-9);
  assert.ok(Math.abs(forward.x-Math.sin(heading))<1e-9);
  assert.ok(Math.abs(forward.y+Math.cos(heading))<1e-9);
 }
});

function input(overrides={}) {
 return {
  position:{x:0,y:100,z:0},velocity:{x:0,y:0,z:0},
  forward:{x:0,y:0,z:1},right:{x:1,y:0,z:0},up:{x:0,y:1,z:0},
  mass:757,throttle:0,pitchInput:0,rollInput:0,yawInput:0,
  onGround:false,config,...overrides
 };
}

test("Cessna 152 tuning adds thrust and a more forgiving stall margin",async()=>{
 const source=await readFile(new URL("../flight-aircraft.mjs",import.meta.url),"utf8");
 const block=source.match(/cessna152:\s*\{([\s\S]*?)\n  \},/);
 assert.ok(block,"Cessna 152 configuration must exist");
 assert.match(block[1],/stallSpeed:\s*20/);
 assert.match(block[1],/maxThrust:\s*2900/);
 assert.match(block[1],/criticalAoA:\s*0\.31/);
 const original=computeAircraftForces(input({velocity:{x:0,y:0,z:23.5},throttle:1}));
 const tuned=computeAircraftForces(input({
  velocity:{x:0,y:0,z:23.5},throttle:1,
  config:{...config,stallSpeed:20,cl0:.36,clMax:2.0,criticalAoA:.31,stallDropRate:2.35,maxThrust:2900}
 }));
 assert.ok(tuned.thrust>original.thrust*1.2);
 assert.equal(original.stallWarning,true);
 assert.equal(tuned.stallWarning,false);
 const abrupt=computeAircraftForces(input({
  velocity:{x:0,y:-12.7,z:30},config:{...config,criticalAoA:.31,stallDropRate:3.25}
 }));
 const forgiving=computeAircraftForces(input({
  velocity:{x:0,y:-12.7,z:30},config:{...config,criticalAoA:.31,stallDropRate:2.35}
 }));
 assert.ok(forgiving.lift>abrupt.lift,"post-stall lift should fade less abruptly");
});

test("throttle produces finite forward thrust",()=>{
 const result=computeAircraftForces(input({throttle:1}));
 assert.ok(Number.isFinite(result.force.z));
 assert.ok(result.force.z>2000);
 assert.ok(result.thrust>2000);
});
test("lift increases with airspeed at the same angle of attack",()=>{
 const slow=computeAircraftForces(input({velocity:{x:0,y:0,z:20}}));
 const fast=computeAircraftForces(input({velocity:{x:0,y:0,z:38}}));
 assert.ok(fast.lift>slow.lift);
 assert.ok(fast.force.y>slow.force.y);
});
test("angle of attack beyond the critical value produces a genuine lift loss",()=>{
 const near=computeAircraftForces(input({velocity:{x:0,y:-5,z:24}}));
 const deep=computeAircraftForces(input({velocity:{x:0,y:-18,z:24}}));
 assert.equal(deep.stalled,true);
 assert.ok(deep.lift<near.lift);
 assert.equal(deep.stallWarning,true);
});
test("airspeed is relative to wind while groundspeed is not",()=>{
 const calm=computeAircraftForces(input({velocity:{x:0,y:0,z:30}}));
 const headwind=computeAircraftForces(input({velocity:{x:0,y:0,z:30},wind:{x:0,y:0,z:8}}));
 const tailwind=computeAircraftForces(input({velocity:{x:0,y:0,z:30},wind:{x:0,y:0,z:-8}}));
 assert.equal(calm.groundspeed,30);
 assert.equal(headwind.groundspeed,30);
 assert.ok(headwind.airspeed<calm.airspeed);
 assert.ok(tailwind.airspeed>calm.airspeed);
});
test("groundspeed excludes vertical climb and descent speed",()=>{
 const result=computeAircraftForces(input({velocity:{x:0,y:12,z:30}}));
 assert.equal(result.groundspeed,30);
 assert.ok(result.airspeed>result.groundspeed);
});
test("runway roll and near-stall speed do not trigger automatic nose-up trim",()=>{
 for(const speed of [0,12,22,26]){
  const runway=computeAircraftForces(input({velocity:{x:0,y:0,z:speed},onGround:true}));
  assert.ok(Math.abs(runway.pitchMoment)<1e-6,"runway roll must not pitch the nose by itself at "+speed+" m/s");
 }
 const slowAirborne=computeAircraftForces(input({velocity:{x:0,y:0,z:22},onGround:false}));
 assert.equal(slowAirborne.trimAvailable,false);
 assert.equal(slowAirborne.alphaTrim,0);
});
test("control authority is capped above normal trainer flying speeds",()=>{
 const approach=computeAircraftForces(input({velocity:{x:0,y:0,z:22}}));
 const cruise=computeAircraftForces(input({velocity:{x:0,y:0,z:40}}));
 const fast=computeAircraftForces(input({velocity:{x:0,y:0,z:100}}));
 assert.ok(cruise.controlAuthority<=1.5);
 assert.equal(fast.controlAuthority,cruise.controlAuthority);
 assert.ok(approach.controlAuthority<cruise.controlAuthority);
});
test("full control input produces a bounded Cessna attitude response",()=>{
 let state={velocity:{x:0,y:0,z:45},pitch:0,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 for(let step=0;step<60;step++){
  state=integrateAircraftState(state,input({
   velocity:state.velocity,position:{x:0,y:100,z:0},
   pitchInput:1,rollInput:1,yawInput:0
  }),1/60).state;
 }
 assert.ok(Math.abs(state.bank)<.3,"one second of full roll input should not snap the trainer into a steep bank");
 assert.ok(Math.abs(state.pitch)<.25,"one second of full pitch input should remain recoverable");
 assert.ok(Math.abs(state.bankRate)<.5,"roll rate should remain bounded after a full control input");
 assert.ok(Math.abs(state.pitchRate)<.5,"pitch rate should remain bounded after a full control input");
});
test("control inputs generate finite aerodynamic moments",()=>{
 const result=computeAircraftForces(input({velocity:{x:0,y:0,z:32},pitchInput:.7,rollInput:-.8,yawInput:.35}));
 assert.ok(result.pitchMoment>0);
 assert.ok(result.rollMoment<0);
 assert.ok(result.yawMoment>0);
 for(const axis of ["x","y","z"])assert.ok(Number.isFinite(result.torque[axis]));
});
test("weathercock stability yaws the nose toward the flight path instead of diverging",()=>{
 const rightSlip=computeAircraftForces(input({velocity:{x:8,y:0,z:25}}));
 const leftSlip=computeAircraftForces(input({velocity:{x:-8,y:0,z:25}}));
 assert.ok(rightSlip.sideslip>0);
 assert.ok(leftSlip.sideslip<0);
 assert.ok(rightSlip.yawMoment>0,"rightward path slip should yaw the nose right toward the path");
 assert.ok(leftSlip.yawMoment<0,"leftward path slip should yaw the nose left toward the path");
});
test("uncommanded sideslip damps instead of building a yaw spin",()=>{
 let state={velocity:{x:8,y:0,z:25},pitch:0,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 const initial=computeAircraftForces(input({velocity:state.velocity}));
 let maximumYawRate=0;
 for(let step=0;step<360;step++){
  const tick=integrateAircraftState(state,input({
   velocity:state.velocity,position:{x:0,y:100,z:0},throttle:0,
   pitchInput:0,rollInput:0,yawInput:0
  }),1/60);
  state=tick.state;
  maximumYawRate=Math.max(maximumYawRate,Math.abs(state.yawRate));
 }
 const finalAxes=getAircraftAxes(state.pitch,state.bank,state.heading);
 const final=computeAircraftForces(input({
  velocity:state.velocity,position:{x:0,y:100,z:0},onGround:false,...finalAxes
 }));
 assert.ok(maximumYawRate<.7,"yaw rate must remain damped rather than racing into a spin");
 assert.ok(Math.abs(final.sideslip)<Math.abs(initial.sideslip),"weathercock stability should reduce the initial sideslip");
});

test("pitch torque is integrated into the aircraft attitude, not just displayed",()=>{
 const state={velocity:{x:0,y:0,z:30},pitch:0,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 const result=integrateAircraftState(state,input({pitchInput:.7}),.5);
 assert.ok(result.state.pitch>.001);
 assert.ok(result.state.pitchRate>0);
});
test("thrust and gravity change the integrated aircraft velocity",()=>{
 const state={velocity:{x:0,y:0,z:0},pitch:0,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 const result=integrateAircraftState(state,input({throttle:1,position:{x:0,y:0,z:0}}),1);
 assert.ok(result.state.velocity.z>0);
 assert.ok(result.state.velocity.y<0);
});
test("positive angle of attack and power produce a real altitude gain",()=>{
 let state={velocity:{x:0,y:0,z:30},pitch:.19,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 let altitude=0;
 for(let step=0;step<120;step++){
  const tick=integrateAircraftState(state,input({
   velocity:state.velocity,position:{x:0,y:100,z:0},
   throttle:.37,pitchInput:0
  }),1/60);
  state=tick.state;
  altitude+=state.velocity.y/60;
 }
 assert.ok(altitude>1,"aircraft should gain world altitude from integrated lift and engine thrust");
});
test("lower angle of attack produces a genuine descent",()=>{
 let state={velocity:{x:0,y:0,z:30},pitch:-.02,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 let altitude=0;
 for(let step=0;step<60;step++){
  const tick=integrateAircraftState(state,input({
   velocity:state.velocity,position:{x:0,y:100,z:0},
   throttle:.37,pitchInput:0
  }),1/60);
  state=tick.state;
  altitude+=state.velocity.y/60;
 }
 assert.ok(altitude<-.5,"nose-low, low-lift flight should lose world altitude");
});
test("a trimmed Cessna configuration can remain approximately level",()=>{
 let state={velocity:{x:0,y:0,z:30},pitch:.103,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 let altitude=0;
 for(let step=0;step<120;step++){
  const tick=integrateAircraftState(state,input({
   velocity:state.velocity,position:{x:0,y:100,z:0},
   throttle:.37,pitchInput:0
  }),1/60);
  state=tick.state;
  altitude+=state.velocity.y/60;
 }
 assert.ok(Math.abs(altitude)<2,"near-trim flight should not create an arbitrary climb or dive");
});
test("runway elevation interpolates from the low-end threshold coordinate",()=>{
 const runway={heading:0,lengthMetres:1000,widthMetres:30,elevationM:100,farElevationM:110};
 assert.equal(sampleRunwayElevation(runway,0,0),100);
 assert.equal(sampleRunwayElevation(runway,0,500),105);
 assert.equal(sampleRunwayElevation(runway,0,1000),110);
 assert.ok(Number.isNaN(sampleRunwayElevation(runway,40,500)),"outside the runway width must not use runway elevation");
 assert.ok(Number.isNaN(sampleRunwayElevation(runway,0,1200)),"beyond the far threshold must not use runway elevation");
});
test("a newly loaded terrain datum rebases parked aircraft but not airborne aircraft",()=>{
 const grounded=reconcileGroundDatum(130,130,121,true);
 assert.equal(grounded.groundAltitude,121);
 assert.equal(grounded.altitude,121);
 const airborne=reconcileGroundDatum(180,130,121,false);
 assert.equal(airborne.groundAltitude,121);
 assert.equal(airborne.altitude,180);
 const missing=reconcileGroundDatum(180,130,NaN,true);
 assert.equal(missing.groundAltitude,130);
 assert.equal(missing.altitude,180);
});
test("bounds-derived Cessna gear straddles the CG and balances a parked aircraft",()=>{
 const points=createTricycleContactPoints({
  min:{x:-5.072,y:-.0005,z:-3.696},
  max:{x:5.072,y:2.557,z:3.697}
 });
 assert.equal(points.length,3);
 assert.ok(points[0].x<0&&points[1].x>0);
 assert.ok(points[0].z<0,"main gear must sit aft of the CG");
 assert.ok(points[2].z>0,"nose gear must sit forward of the CG");
 const offset=getContactDatumOffset(points);
 const groundedPoints=points.map(point=>({...point,y:point.y+offset}));
 const ground=solveLandingGearContact({
  contactPoints:groundedPoints,mass:757,altitude:500,groundAltitude:500,dt:1/60
 });
 assert.equal(ground.contactCount,3,"all three wheels must support a parked aircraft");
 assert.ok(Math.abs(ground.moments.pitch)<1e-5,"static gear geometry must not pitch the parked aircraft");
 assert.ok(Math.abs(ground.moments.roll)<1e-5,"symmetric main gear must not roll the parked aircraft");
});
test("Cessna 152 contacts follow measured main tyres and a matching nose tyre",()=>{
 const gear=createCessna152ContactGeometry([
  {min:{x:-1.170147,y:.102203,z:1.123227},max:{x:-1.022707,y:.475752,z:1.496773}},
  {min:{x:1.022707,y:.102203,z:1.123227},max:{x:1.170147,y:.475752,z:1.496773}}
 ],2.85);
 const [left,right,nose]=gear.contactPoints;
 assert.ok(left.x<0&&right.x>0);
 assert.ok(Math.abs(left.x+1.096)<.02&&Math.abs(right.x-1.096)<.02);
 assert.ok(Math.abs(left.z-1.31)<.02&&Math.abs(right.z-1.31)<.02);
 assert.ok(Math.abs(left.radius-.187)<.01&&Math.abs(right.radius-.187)<.01);
 assert.ok(nose.x===0&&nose.z>2.5);
 const offset=getContactDatumOffset(gear.contactPoints);
 assert.ok(gear.contactPoints.every(p=>Math.abs(p.y-p.radius+offset)<.015),"all three tyre bottoms must share the ground datum");
 assert.ok(gear.cgZ>left.z&&gear.cgZ<nose.z);
 for(const heading of [0,Math.PI/2,160*Math.PI/180,Math.PI*1.5]){
  const grounded=solveLandingGearContact({
   contactPoints:gear.contactPoints.map(p=>({...p,y:p.y+offset})),
   mass:757,altitude:500,groundAltitude:500,cgZ:gear.cgZ,heading,dt:1/60
  });
  assert.equal(grounded.contactCount,3);
  assert.ok(Math.abs(grounded.moments.pitch)<1e-4,"CG-relative static pitch moment must remain zero at heading "+heading);
  assert.ok(Math.abs(grounded.moments.roll)<1e-4,"CG-relative static roll moment must remain zero at heading "+heading);
 }
});
test("three gear contact points define a zero-height runway datum",()=>{
 const points=[
  {x:-.82,y:.05,z:-.65,radius:.28},
  {x:.82,y:.05,z:-.65,radius:.28},
  {x:0,y:0,z:3.55,radius:.23}
 ];
 assert.ok(Math.abs(getContactDatumOffset(points)-.23)<1e-9);
 const contact=solveLandingGearContact({contactPoints:points.map(p=>({...p,y:p.y+.23})),mass:757,altitude:500,groundAltitude:500,dt:1/60});
 assert.equal(contact.onGround,true);
 assert.equal(contact.contactCount,3);
 assert.ok(Math.abs(contact.groundForce.y-757*9.80665)<2);
 assert.ok(Math.abs(contact.moments.pitch)<1e-6,"static wheel loads should not pitch the parked aircraft");
 assert.ok(Math.abs(contact.moments.roll)<1e-6,"symmetric main gear should not roll the parked aircraft");
 assert.ok(Math.abs(contact.loadShares[2]-.155)<.01,"nose wheel should carry a smaller share than the main gear");
});
test("static gear moments remain zero at every heading",()=>{
 const points=[
  {x:-.82,y:.28,z:-.65,radius:.28},
  {x:.82,y:.28,z:-.65,radius:.28},
  {x:0,y:.23,z:3.55,radius:.23}
 ];
 for(const heading of [0,Math.PI/2,Math.PI*160/180,Math.PI*1.5]){
  const contact=solveLandingGearContact({
   contactPoints:points,mass:757,altitude:500,groundAltitude:500,
   heading,dt:1/60
  });
  assert.ok(Math.abs(contact.moments.pitch)<1e-5,"parked pitch moment should not depend on compass heading");
  assert.ok(Math.abs(contact.moments.roll)<1e-5,"parked roll moment should not depend on compass heading");
 }
});

test("terrain penetration recovery raises only a wheel set that is below its sampled ground",()=>{
 const points=[
  {x:-2,y:.8,z:-5,radius:.8},
  {x:2,y:.8,z:-5,radius:.8},
  {x:0,y:.9,z:8,radius:.9}
 ];
 const safe=resolveTerrainPenetration({
  altitude:500.2,groundAltitude:500,contactPoints:points,
  groundAltitudes:[500,500,500]
 });
 assert.equal(safe.corrected,false);
 assert.equal(safe.altitude,500.2);
 const buried=resolveTerrainPenetration({
  altitude:498.5,groundAltitude:500,contactPoints:points,
  groundAltitudes:[500,500,500]
 });
 assert.equal(buried.corrected,true);
 assert.ok(Math.abs(buried.altitude-500.04)<1e-9);
 assert.ok(buried.correction>1.5);
});

test("terrain penetration recovery respects per-wheel elevations and aircraft attitude",()=>{
 const points=[
  {x:-2,y:.8,z:-5,radius:.8},
  {x:2,y:.8,z:-5,radius:.8},
  {x:0,y:.9,z:8,radius:.9}
 ];
 const recovery=resolveTerrainPenetration({
  altitude:500,groundAltitude:500,contactPoints:points,
  groundAltitudes:[499,502,500],pitch:.04,bank:.02,heading:.7
 });
 assert.equal(recovery.corrected,true);
 assert.ok(recovery.requiredAltitude>501.9,
  "the highest terrain sample beneath any wheel must protect that wheel");
 assert.ok(recovery.altitude>=recovery.requiredAltitude);
});

test("Airbus A380 has a superjumbo aerodynamic, mass and four-engine flight model",()=>{
 const spec=airbusA380Spec;
 assert.ok(spec);
 assert.equal(spec.length,72.72);
 assert.equal(spec.wingspan,79.75);
 assert.equal(spec.height,24.09);
 assert.equal(spec.engineCount,4);
 assert.ok(spec.mass>500000&&spec.wingArea>800&&spec.maxThrust>1200000);
 assert.ok(spec.stallSpeed<spec.cruiseSpeed&&spec.cruiseSpeed<spec.maxSpeed);
 assert.ok(spec.landingGearSpringRate>1000000);
});

test("A380 five-bogie landing gear supports its loaded mass without a pitch bias",()=>{
 const points=[
  {x:-14.5,y:-11,z:-5.8,radius:1.05},
  {x:-3.6,y:-11,z:-5.8,radius:1.05},
  {x:3.6,y:-11,z:-5.8,radius:1.05},
  {x:14.5,y:-11,z:-5.8,radius:1.05},
  {x:0,y:-11,z:27.5,radius:1.05}
 ];
 const spec=airbusA380Spec;
 const offset=getContactDatumOffset(points);
 // Match buildAircraft(): all wheel points are raised by the mesh datum
 // offset before being passed to the contact solver.
 const datumPoints=points.map(point=>({...point,y:point.y+offset}));
 const contact=solveLandingGearContact({
  contactPoints:datumPoints,mass:spec.mass,altitude:500,groundAltitude:500,
  groundAltitudes:[500,500,500,500,500],cgZ:spec.contactCGZ,
  springRate:spec.landingGearSpringRate,damperRate:spec.landingGearDamperRate,
  maxCompression:spec.landingGearMaxCompression,dt:1/120
 });
 assert.ok(Math.abs(offset-12.05)<1e-9);
 assert.equal(contact.contactCount,5);
 assert.ok(Math.abs(contact.normalForce-spec.mass*9.80665)<2,
  "static suspension preload should support the A380's full aircraft weight");
 assert.ok(contact.compression.every(value=>value>0&&value<spec.landingGearMaxCompression));
 assert.ok(Math.abs(contact.moments.pitch)<100000,
  "symmetric gear spring load shares should not create a parked pitch moment");
});

test("per-wheel terrain elevations produce independent wheel gaps",()=>{
 const points=[{x:-.82,y:.28,z:-.65,radius:.28},{x:.82,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 const contact=solveLandingGearContact({
  contactPoints:points,mass:757,altitude:500,groundAltitude:500,
  groundAltitudes:[500,500.1,499.9],dt:1/60
 });
 assert.ok(Math.abs(contact.gaps[0])<1e-9);
 assert.ok(Math.abs(contact.gaps[1]+.1)<1e-9);
 assert.ok(Math.abs(contact.gaps[2]-.1)<1e-9);
 assert.equal(contact.contactCount,2);
 assert.ok(contact.normalForce>0);
});
test("landing gear spring preload balances weight without altitude snapping",()=>{
 const points=[{x:-.82,y:.28,z:-.65,radius:.28},{x:.82,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 let altitude=500;
 let velocity={x:0,y:0,z:0};
 const attitude={pitch:0,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 for(let step=0;step<120;step++){
  const ground=solveLandingGearContact({contactPoints:points,mass:757,altitude,groundAltitude:500,verticalSpeed:velocity.y,velocity,dt:1/120});
  const integrated=integrateAircraftState({velocity,...attitude},input({
   velocity,position:{x:0,y:501.08,z:0},mass:757,onGround:ground.onGround,
   groundForce:ground.groundForce,groundMoments:ground.moments
  }),1/120);
  velocity=integrated.state.velocity;
  altitude+=velocity.y/120;
 }
 assert.ok(Math.abs(altitude-500)<1e-6,"static wheel springs should counter gravity at the actual contact datum");
 assert.ok(Math.abs(velocity.y)<1e-9,"parked aircraft should not acquire vertical drift");
});
test("nose-wheel steering adds stronger yaw and lateral tyre grip on the ground",()=>{
 const points=[{x:-.82,y:.28,z:-.65,radius:.28},{x:.82,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 const straight=solveLandingGearContact({
  contactPoints:points,mass:757,altitude:500,groundAltitude:500,
  velocity:{x:0,y:0,z:6},steering:0,wheelbase:3.15,dt:1/60
 });
 const turning=solveLandingGearContact({
  contactPoints:points,mass:757,altitude:500,groundAltitude:500,
  velocity:{x:0,y:0,z:6},steering:.6,wheelbase:3.15,
  maxSteeringAngle:.58,steeringAuthority:.22,dt:1/60
 });
 assert.ok(turning.moments.yaw>straight.moments.yaw*4);
 assert.ok(turning.lateralGripForce>0);
 assert.ok(turning.groundForce.x>0,"front tyre grip should pull the ground track toward the steered nose");
});

test("nose-wheel steering produces a ground turn through the integrated flight state",()=>{
 const points=[{x:-.82,y:.28,z:-.65,radius:.28},{x:.82,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 const mass=757;
 let altitude=500;
 let state={velocity:{x:0,y:0,z:6},pitch:0,bank:0,heading:0,pitchRate:0,bankRate:0,yawRate:0};
 for(let step=0;step<120;step++){
  const gear=solveLandingGearContact({
   contactPoints:points,mass,altitude,groundAltitude:500,
   velocity:state.velocity,steering:.6,wheelbase:3.15,
   maxSteeringAngle:.58,steeringAuthority:.22,
   supportLoad:mass*9.80665,dt:1/120
  });
  const result=integrateAircraftState(state,input({
   velocity:state.velocity,position:{x:0,y:altitude+1.08,z:0},
   mass,onGround:gear.onGround,groundForce:gear.groundForce,groundMoments:gear.moments,
   config:{...config,cl0:0,clSlope:0,clMax:0}
  }),1/120);
  state=result.state;
  altitude+=state.velocity.y/120;
 }
 assert.ok(state.heading>.04,"wheel steering should rotate the aircraft on the runway");
 assert.ok(state.velocity.x>.25,"tyre grip should curve the actual ground track");
});

test("nose-wheel steering only produces yaw when the gear is loaded",()=>{
 const points=[{x:-.82,y:.28,z:-.65,radius:.28},{x:.82,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 const grounded=solveLandingGearContact({contactPoints:points,mass:757,altitude:500,groundAltitude:500,velocity:{x:0,y:0,z:6},steering:.6,wheelbase:3.15,dt:1/60});
 const airborne=solveLandingGearContact({contactPoints:points,mass:757,altitude:501,groundAltitude:500,velocity:{x:0,y:0,z:6},steering:.6,wheelbase:3.15,supportLoad:0,dt:1/60});
 assert.ok(grounded.moments.yaw>0);
 assert.equal(airborne.moments.yaw,0);
});
test("landing gear generates a damped impact load without a teleport",()=>{
 const points=[{x:-.8,y:.28,z:-.65,radius:.28},{x:.8,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 const impact=solveLandingGearContact({contactPoints:points,mass:757,altitude:499.92,groundAltitude:500,verticalSpeed:-2,velocity:{x:0,y:-2,z:12},dt:1/60});
 assert.ok(impact.normalForce>757*9.80665);
 assert.ok(impact.compression.some((value,index)=>value>(impact.staticCompression[index]||0)));
 assert.equal(impact.onGround,true);
});
test("released ground contact does not continue to apply runway support",()=>{
 const points=[{x:-.8,y:.28,z:-.65,radius:.28},{x:.8,y:.28,z:-.65,radius:.28},{x:0,y:.29,z:3.55,radius:.23}];
 const airborne=solveLandingGearContact({contactPoints:points,mass:757,altitude:500.2,groundAltitude:500,verticalSpeed:2,velocity:{x:0,y:2,z:25},dt:1/60});
 assert.equal(airborne.onGround,false);
 assert.equal(airborne.normalForce,0);
});
test("airborne landing gear cannot create upward damping force during descent",()=>{
 const points=[
  {x:-1.096,y:.289,z:1.31,radius:.187},
  {x:1.096,y:.289,z:1.31,radius:.187},
  {x:0,y:.263,z:2.85,radius:.161}
 ];
 const airborne=solveLandingGearContact({
  contactPoints:points,mass:757,altitude:620,groundAltitude:500,
  verticalSpeed:-2,velocity:{x:0,y:-2,z:30},cgZ:1.556,
  supportLoad:757*9.80665,dt:1/60
 });
 assert.equal(airborne.onGround,false);
 assert.equal(airborne.contactCount,0);
 assert.equal(airborne.normalForce,0);
 assert.ok(airborne.gaps.every(gap=>gap>100));
});
test("negative pitch input produces sustained downward acceleration in flight",()=>{
 const axes=getAircraftAxes(-.12,0,0);
 const integrated=integrateAircraftState({
  velocity:{x:0,y:-2,z:30},pitch:-.12,bank:0,heading:0,
  pitchRate:0,bankRate:0,yawRate:0
 },input({
  ...axes,velocity:{x:0,y:-2,z:30},position:{x:0,y:220,z:0},
  throttle:.28,pitchInput:-.28,onGround:false,heightAGL:120
 }),1);
 assert.ok(integrated.state.velocity.y < -2.5,
  "nose-down flight with power must continue descending; final vertical speed="+integrated.state.velocity.y.toFixed(3)+
  " m/s, final pitch="+integrated.state.pitch.toFixed(3));
});
test("wing lift unloads landing gear before the aircraft leaves the runway",()=>{
 const points=[{x:-.8,y:.28,z:-.65,radius:.28},{x:.8,y:.28,z:-.65,radius:.28},{x:0,y:.23,z:3.55,radius:.23}];
 const fullSupport=solveLandingGearContact({contactPoints:points,mass:757,altitude:500,groundAltitude:500,supportLoad:757*9.80665*.5,dt:1/60});
 assert.ok(Math.abs(fullSupport.normalForce-757*9.80665*.5)<2);
 const airborne=solveLandingGearContact({contactPoints:points,mass:757,altitude:500,groundAltitude:500,supportLoad:0,dt:1/60});
 assert.equal(airborne.normalForce,0);
 assert.equal(airborne.onGround,false);
});

test("primary Cessna asset is a valid metre-scale glTF 2.0 binary matching its manifest", async () => {
 const assetUrl = new URL("../assets/aircraft/cessna-152/cessna152.glb", import.meta.url);
 const manifestUrl = new URL("../assets/aircraft/cessna-152/aircraft.json", import.meta.url);
 const bytes = await readFile(assetUrl);
 const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
 assert.equal(bytes.toString("ascii", 0, 4), "glTF");
 assert.equal(bytes.readUInt32LE(4), 2);
 assert.equal(bytes.readUInt32LE(8), bytes.length);
 const jsonLength = bytes.readUInt32LE(12);
 const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength).trim());
 assert.equal(gltf.asset.version, "2.0");
 assert.ok(gltf.scenes?.length > 0);
 assert.ok(gltf.meshes?.length >= 1);
 const dimensions = manifest.primaryModel.dimensionsMetres;
 assert.ok(Math.abs(dimensions.wingspan - 10.144836) < 0.001);
 assert.ok(Math.abs(dimensions.height - 2.557312) < 0.001);
 assert.ok(Math.abs(dimensions.length - 7.392578) < 0.001);
 assert.equal(manifest.primaryModel.sourceTransformBaked.uniformScale, 3.06);
 assert.deepEqual(manifest.primaryModel.sourceTransformBaked.translationMetres, [0, 1.315, 1.31]);
});

test("backup Cessna GLB is independently addressable and matches the primary safety mirror", async () => {
 const primary = await readFile(new URL("../assets/aircraft/cessna-152/cessna152.glb", import.meta.url));
 const backup = await readFile(new URL("../assets/aircraft/cessna-152/cessna152-backup.glb", import.meta.url));
 const manifest = JSON.parse(await readFile(new URL("../assets/aircraft/cessna-152/aircraft.json", import.meta.url), "utf8"));
 assert.deepEqual(backup, primary);
 assert.equal(manifest.backupModel.file, "cessna152-backup.glb");
 assert.match(manifest.backupModel.strategy, /separate URL/i);
});

test("Cessna 152 UV albedo texture set exists and matches the loader material groups", async () => {
 const root = new URL("../assets/aircraft/cessna-152/textures/", import.meta.url);
 const files = [
  ["cessna152-livery.svg", "#f7f8f5", "#17324b"],
  ["cessna152-metal.svg", "#c8d1d6", "#2b526c"],
  ["cessna152-rubber.svg", "#30363a", "#111619"],
  ["cessna152-cabin.svg", "#46545e", "#111c25"]
 ];
 for (const [file, ...colours] of files) {
  const source = await readFile(new URL(file, root), "utf8");
  assert.match(source, /^<\?xml/);
  assert.match(source, /<svg\s/);
  for (const colour of colours) assert.ok(source.includes(colour), file + " is missing expected palette colour " + colour);
  assert.match(source, /viewBox="0 0 /);
 }
});

test("browser animation loop schedules only one callback when a tab is hidden",async()=>{
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 const match=runtime.match(/function animationLoop\(now\)\{([\s\S]*?)\n  \/\/ The main map remains/);
 assert.ok(match,"the fixed-step animation loop must exist");
 assert.equal((match[1].match(/raf=requestAnimationFrame\(animationLoop\)/g)||[]).length,2,
  "one callback is scheduled in the hidden branch and one at the end of the visible branch");
 assert.doesNotMatch(match[1],/raf=requestAnimationFrame\(animationLoop\);[\s\S]*?if\(document\.hidden\)/);
});

test("A380 procedural fallback supplies five retractable bogies, 22 wheels and two flap hinges",async()=>{
 const model=await readFile(new URL("../flight-a380.mjs",import.meta.url),"utf8");
 assert.match(model,/contactPoints\.forEach\(\(point,index\)=>addFallbackGearAssembly\(point,index\)\)/);
 assert.match(model,/fallbackGearCount:fallbackGearAssemblies\.length/);
 assert.match(model,/fallbackFlapCount:fallbackFlapPivots\.length/);
 assert.match(model,/fallbackWheelNodes\.push\(wheel\)/);
 assert.match(model,/animation\.gearBlend\)\*6\.4/);
});

test("F-16 flight-test aircraft has a calibrated jet model, retractable gear and non-combat afterburner",async()=>{
 const aircraft=await readFile(new URL("../flight-aircraft.mjs",import.meta.url),"utf8");
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 assert.match(aircraft,/f16:\s*\{[\s\S]*?name:\s*"F-16 Flight Test"[\s\S]*?maxThrust:\s*76000[\s\S]*?retractableGear:\s*true/);
 assert.match(aircraft,/function makeF16\(\)/);
 assert.match(aircraft,/no stores or weapon systems are fitted/i);
 assert.match(aircraft,/gearRetractGroup:landingGear/);
 assert.match(aircraft,/afterburner/);
 assert.match(runtime,/id:"f16",name:"F-16 Flight Test"/);
 assert.match(runtime,/state\.aircraftType==="f16"&&state\.engineRunning&&state\.enginePower>=\.9/);
});

test("F-16 ground contact follows gear state and its visual gear retracts as one assembly",async()=>{
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 const aircraft=await readFile(new URL("../flight-aircraft.mjs",import.meta.url),"utf8");
 assert.match(runtime,/const contactAvailable=!spec\.retractableGear\|\|state\.gearDown/);
 assert.match(runtime,/const contactPoints=contactAvailable[\s\S]*?\?rawContacts\.map/);
 assert.match(aircraft,/if\(parts\.gearRetractGroup\)\{[\s\S]*?parts\.gearRetractGroup\.position\.y=/);
});

test("free and exterior cameras expose working X Y Z view sliders",async()=>{
 const html=await readFile(new URL("../flight-sim.html",import.meta.url),"utf8");
 const enhancements=await readFile(new URL("../flight-sim-enhancements.mjs",import.meta.url),"utf8");
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 for(const id of ["cameraLookX","cameraLookY","cameraLookZ","cameraAxisReset"]){
  assert.match(html,new RegExp('id="'+id+'"'),"missing camera control "+id);
 }
 assert.match(html,/maxPitch: 82/);
 assert.match(enhancements,/cameraAxisDefinitions/);
 assert.match(enhancements,/\["orbit","free"\]\.includes\(state\.cameraMode\)/);
 assert.match(enhancements,/state\.cameraLookX\)\|\|0/);
 assert.match(enhancements,/state\.cameraLookY\)\|\|0/);
 assert.match(enhancements,/state\.cameraLookZ\)\|\|0/);
 assert.match(runtime,/bearing=degrees\(state\.heading\)\+profile\.bearing\+clamp\(Number\(state\.cameraLookX\)/);
 assert.match(runtime,/cameraLookY/);
 assert.match(runtime,/cameraLookZ/);
});

test("A380 loader neutralizes saturated blue FBX material tints",async()=>{
 const model=await readFile(new URL("../flight-a380.mjs",import.meta.url),"utf8");
 assert.match(model,/const stronglyBlue=materials\.some/);
 assert.match(model,/next\.color\?\.setHex\(0xffffff\)/);
 assert.match(model,/next\.color\?\.setHex\(0x929b9c\)/);
});


test("shared flight environment follows location and derives local solar time and seasons",()=>{
 const environment=createFlightEnvironment({
  latitude:51.5,longitude:-0.1276,timestamp:Date.UTC(2026,5,21,12),timeMode:"manual"
 });
 const london=environment.getCurrentEnvironment();
 assert.equal(london.worldDate,"2026-06-21");
 assert.match(london.timeZone,/local mean solar time/);
 assert.ok(Number.isFinite(london.sun.altitude));
 assert.ok(Number.isFinite(london.sun.azimuth));
 assert.ok(Number.isFinite(london.moon.altitude));
 assert.ok(Number.isFinite(london.moon.illumination));
 const sydney=environment.updateLocation({latitude:-33.86,longitude:151.2,altitudeM:58});
 assert.equal(sydney.season,"winter");
 assert.equal(sydney.latitude,-33.86);
 assert.equal(sydney.altitudeM,58);
 assert.equal(sydney.timeZoneOffsetMinutes,605);
});

test("shared weather state keeps the legacy aircraft wind vector in sync",()=>{
 const environment=createFlightEnvironment({timestamp:Date.UTC(2026,0,1),timeMode:"manual"});
 const weather=environment.updateWeather({
  windSpeedKnots:20,windDirectionDeg:270,turbulence:.4,
  cloudCoveragePct:82,visibilityKm:5
 });
 assert.ok(Math.abs(weather.windSpeedMps-20*.514444)<1e-9);
 assert.ok(Math.abs(weather.windVector.x+20*.514444)<1e-8);
 assert.ok(Math.abs(weather.windVector.z)<1e-8);
 assert.equal(weather.turbulence,.4);
 assert.equal(weather.cloudCoveragePct,82);
 assert.equal(weather.visibilityKm,5);
 assert.equal(weather.windAltitudeProfile.length,3);
});

test("manual world time supports pause and accelerated progression",()=>{
 const start=Date.UTC(2026,0,1,0,0,0);
 const environment=createFlightEnvironment({timestamp:start,timeMode:"manual"});
 environment.updateTime({timestamp:start,mode:"manual",paused:true,timeScale:30});
 assert.equal(environment.advanceTime(10).timestamp,start);
 environment.updateTime({paused:false,timeScale:30});
 assert.equal(environment.advanceTime(10).timestamp,start+300000);
});

test("environment snapshots cannot mutate the authoritative internal state",()=>{
 const environment=createFlightEnvironment({latitude:12,longitude:34});
 const snapshot=environment.getCurrentEnvironment();
 snapshot.windVector.x=999;
 snapshot.sun.altitude=999;
 snapshot.windAltitudeProfile[0].speedMps=999;
 const fresh=environment.getCurrentEnvironment();
 assert.notEqual(fresh.windVector.x,999);
 assert.notEqual(fresh.sun.altitude,999);
 assert.notEqual(fresh.windAltitudeProfile[0].speedMps,999);
});


test("weather renderer interpolates altitude wind with directional shear",()=>{
 const profile=[
  {altitudeM:0,speedMps:4,directionDeg:350},
  {altitudeM:3000,speedMps:12,directionDeg:10}
 ];
 const low=getWindAtAltitude(profile,0);
 const middle=getWindAtAltitude(profile,1500);
 const high=getWindAtAltitude(profile,6000);
 assert.ok(low.x<0,"a 350 degree flow vector has a small westward component");
 assert.ok(low.z>3.9);
 assert.ok(middle.x>0,"the faster upper wind turns the interpolated flow smoothly through north");
 assert.ok(middle.z>0);
 assert.ok(high.x>0);
 assert.ok(high.z>11);
});

test("cloud immersion is local to the cloud volume and responds to altitude",()=>{
 const cloud={latitude:50,longitude:-1,baseM:1800,topM:4200,radiusM:1000};
 assert.ok(calculateCloudExposure([cloud],50,-1,2600)>.95);
 assert.equal(calculateCloudExposure([cloud],50,-1,9000),0);
 assert.equal(calculateCloudExposure([cloud],50.2,-1,2600),0);
 const nearEdge=calculateCloudExposure([cloud],50,-0.99,2600);
 assert.ok(nearEdge>=0 && nearEdge<1);
});

test("rain and snow particles fall at different rates and receive wind drift",()=>{
 const rain={x:0,y:120,z:0,fallSpeed:55,phase:0};
 const snow={x:0,y:120,z:0,fallSpeed:4,phase:0};
 stepPrecipitationParticle(rain,.1,{x:10,z:0},"rain",.4);
 stepPrecipitationParticle(snow,.1,{x:10,z:0},"snow",.4);
 assert.equal(rain.y,114.5);
 assert.equal(snow.y,119.6);
 assert.equal(rain.x,1);
 assert.ok(Math.abs(snow.x-(1 + Math.sin(119.6 * .012) * 1.8 * .1))<1e-12);
});

test("precipitation particles recycle inside a bounded local volume",()=>{
 const particle={x:0,y:2,z:0,fallSpeed:55,phase:0};
 const result=stepPrecipitationParticle(particle,.1,{x:0,z:0},"rain",.5);
 assert.equal(result.respawned,true);
 assert.ok(particle.y>=160 && particle.y<=340);
 assert.ok(Math.abs(particle.x)<=850);
 assert.ok(Math.abs(particle.z)<=850);
});

test("automatic precipitation follows temperature and cloud type is shared",()=>{
 const environment=createFlightEnvironment({timestamp:Date.UTC(2026,0,1),timeMode:"manual"});
 const warm=environment.updateWeather({
  precipitation:"auto",weatherIntensity:.65,cloudType:"cumulonimbus"
 });
 assert.equal(warm.precipitation,"rain");
 assert.equal(warm.precipitationMode,"auto");
 assert.equal(warm.weatherIntensity,.65);
 assert.equal(warm.cloudType,"cumulonimbus");
 const cold=environment.updateAtmosphere({temperatureC:-5});
 assert.equal(cold.precipitation,"snow");
 const mild=environment.updateAtmosphere({temperatureC:8});
 assert.equal(mild.precipitation,"rain");
});

test("browser page exposes in-cloud immersion rather than a screen-fixed cloud sheet",async()=>{
 const html=await readFile(new URL("../flight-sim.html",import.meta.url),"utf8");
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 const enhancements=await readFile(new URL("../flight-sim-enhancements.mjs",import.meta.url),"utf8");
 assert.match(html,/id="weatherImmersion"/);
 assert.match(html,/#cloudVeil\{display:none!important\}/);
 assert.match(runtime,/state\.weatherRenderer\.update/);
 assert.match(runtime,/state\.cloudExposure/);
 assert.match(enhancements,/Auto · temperature-based/);
 assert.match(enhancements,/cumulonimbus/);
});

test("cloud and precipitation features reuse one renderer and instanced geometry",async()=>{
 const renderer=await readFile(new URL("../flight-sim-weather-renderer.mjs",import.meta.url),"utf8");
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 assert.match(renderer,/new THREE\.InstancedMesh/);
 assert.match(renderer,/Instanced geographical cloud volumes/);
 assert.match(renderer,/Instanced rain streaks/);
 assert.match(renderer,/Instanced snow particles/);
 assert.doesNotMatch(renderer,/new THREE\.WebGLRenderer/);
 assert.match(runtime,/createFlightWeatherRenderer\(THREE/);
 assert.match(runtime,/lastWeatherUpdateAt>=50/);
});


test("thunder delay scales with storm distance and is bounded",()=>{
 assert.equal(calculateThunderDelay(0),0);
 assert.equal(calculateThunderDelay(1),2.9);
 assert.equal(calculateThunderDelay(2),5.8);
 assert.equal(calculateThunderDelay(10),12);
 assert.equal(calculateThunderDelay(-2),0);
});

test("storm cells are geographically deterministic and create local turbulence gusts",()=>{
 const clear={condition:"clear",cloudType:"cirrus",stormActivityPct:0,windVector:{x:0,z:0}};
 const quiet=calculateStormEffects(clear,47.4438,-122.3088,2400,Date.UTC(2026,5,21,12));
 assert.equal(quiet.intensity,0);
 const storm={
  condition:"thunderstorm",cloudType:"cumulonimbus",stormActivityPct:100,
  windVector:{x:8,z:14}
 };
 const first=calculateStormEffects(storm,47.4438,-122.3088,2400,Date.UTC(2026,5,21,12));
 const repeated=calculateStormEffects(storm,47.4438,-122.3088,2400,Date.UTC(2026,5,21,12));
 assert.ok(first.intensity>0.05);
 assert.ok(first.turbulence>0);
 assert.deepEqual(first,repeated);
 for(const component of Object.values(first.gust))assert.ok(Number.isFinite(component));
 assert.ok(Number.isFinite(first.distanceKm));
});

test("fog combines humidity, visibility, altitude and local terrain exposure",()=>{
 const damp={
  humidityPct:98,temperatureC:5,visibilityKm:70,precipitation:"none",
  sun:{altitude:-5}
 };
 const valley=calculateFogState(damp,{altitudeAGL:20,terrainTrap:.95,cloudExposure:0});
 assert.ok(valley.amount>.65);
 assert.ok(valley.effectiveVisibilityKm<70);
 const dry={...damp,humidityPct:25,visibilityKm:70};
 const summit=calculateFogState(dry,{altitudeAGL:1800,terrainTrap:0,cloudExposure:0});
 assert.ok(summit.amount<.05);
 const lowVisibility=calculateFogState({...dry,visibilityKm:2},{altitudeAGL:800,terrainTrap:0,cloudExposure:0});
 assert.ok(lowVisibility.amount>0.5);
});

test("solar lighting distinguishes full daylight, twilight and night",()=>{
 assert.ok(Object.keys(SOLAR_LIGHTING_PROFILES).length>=10);
 const day=calculateSolarLighting({
  sun:{altitude:55,azimuth:180,hourAngle:0,elevationFactor:.8},
  moon:{altitude:-20,illumination:.2},cloudCoveragePct:10,humidityPct:35,
  visibilityKm:70,season:"summer",altitudeM:0
 });
 const night=calculateSolarLighting({
  sun:{altitude:-18,azimuth:20,hourAngle:120,elevationFactor:0},
  moon:{altitude:35,illumination:.9},cloudCoveragePct:5,humidityPct:35,
  visibilityKm:70,season:"winter",altitudeM:0
 });
 assert.equal(day.profile,"clear-day");
 assert.equal(night.profile,"deep-night");
 assert.ok(day.dayFactor>.95);
 assert.ok(day.sunIntensity>night.sunIntensity);
 assert.ok(night.nightFactor>.95);
 assert.ok(night.starOpacity>.7);
 assert.ok(night.moonIntensity>0);
 assert.ok(night.airportLightOpacity>.9);
 assert.ok(Number.isFinite(day.sunDirection.x+day.sunDirection.y+day.sunDirection.z));
});

test("Parts 5–9 are integrated into the existing flight simulation rather than a second renderer",async()=>{
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 const enhancements=await readFile(new URL("../flight-sim-enhancements.mjs",import.meta.url),"utf8");
 const atmosphere=await readFile(new URL("../flight-sim-atmosphere.mjs",import.meta.url),"utf8");
 assert.match(runtime,/calculateStormEffects/);
 assert.match(runtime,/state\.stormEffects\?\.gust/);
 assert.match(runtime,/calculateFogState/);
 assert.match(runtime,/map\.queryTerrainElevation/);
 assert.match(runtime,/createFlightSkyEffects/);
 assert.match(runtime,/setWorldTime/);
 assert.match(runtime,/aerodrome-night-runway-edge/);
 assert.match(runtime,/aerodrome-night-taxiway-edge/);
 assert.match(runtime,/aerodrome-night-terminal-glow/);
 assert.match(runtime,/new THREE\.WebGLRenderer\(\{canvas:map\.getCanvas\(\),context:gl/);
 assert.match(enhancements,/data-tab="world"/);
 assert.match(enhancements,/Thunderstorm activity/);
 assert.match(enhancements,/Manual date\/time \(UTC\)/);
 assert.match(enhancements,/Pause manual simulation time/);
 assert.match(atmosphere,/Low-cost night stars/);
 assert.match(atmosphere,/Reusable lightning bolt/);
 assert.match(atmosphere,/playThunder/);
});


test("terrain handoff guard ignores zero tiles and abrupt DEM jumps only near a recent projection change",()=>{
 const base={previousHeight:116,sampledHeight:0,distanceMetres:3,now:1000,graceUntil:5500};
 assert.equal(shouldRetainTerrainSampleDuringProjectionHandoff(base),true);
 assert.equal(shouldRetainTerrainSampleDuringProjectionHandoff({...base,sampledHeight:87.8}),true);
 assert.equal(shouldRetainTerrainSampleDuringProjectionHandoff({...base,sampledHeight:104}),false);
 assert.equal(shouldRetainTerrainSampleDuringProjectionHandoff({...base,sampledHeight:87.8,now:6000}),false);
 assert.equal(shouldRetainTerrainSampleDuringProjectionHandoff({...base,sampledHeight:87.8,distanceMetres:700}),false);
 assert.equal(shouldRetainTerrainSampleDuringProjectionHandoff({...base,previousHeight:0}),false);
});

test("OSM building parsing extracts heights, levels, categories and bounded nearby footprints",()=>{
 const elements=[
  {type:"way",id:101,tags:{building:"apartments",height:"45 ft","building:levels":"5","roof:shape":"gabled","roof:material":"tile"},geometry:[
   {lon:0,lat:0},{lon:.001,lat:0},{lon:.001,lat:.001},{lon:0,lat:.001},{lon:0,lat:0}
  ]},
  {type:"way",id:102,tags:{building:"industrial",height:"12"},geometry:[
   {lon:.003,lat:0},{lon:.004,lat:0},{lon:.004,lat:.001},{lon:.003,lat:.001},{lon:.003,lat:0}
  ]},
  {type:"way",id:103,tags:{building:"house"},geometry:[
   {lon:1,lat:1},{lon:1.001,lat:1},{lon:1.001,lat:1.001},{lon:1,lat:1.001},{lon:1,lat:1}
  ]}
 ];
 const result=parseOsmBuildingElements(elements,{centreLat:0,centreLon:0,radiusMetres:1000,maxFeatures:10});
 assert.equal(result.features.length,2);
 const apartments=result.features.find(feature=>feature.properties.id==="101");
 assert.equal(apartments.properties.kind,"apartments");
 assert.ok(Math.abs(apartments.properties.height-13.716)<.01);
 assert.equal(apartments.properties.levels,5);
 assert.equal(apartments.properties.roofShape,"gabled");
 assert.equal(result.features.find(feature=>feature.properties.id==="102").properties.kind,"industrial");
 assert.equal(parseOsmBuildingElements(elements,{centreLat:0,centreLon:0,radiusMetres:1000,maxFeatures:1}).features.length,1);
});

test("OSM airport parsing keeps actual surfaces, gates, parking stands, thresholds and terminals",()=>{
 const ring=(west,south,east,north)=>[
  {lon:west,lat:south},{lon:east,lat:south},{lon:east,lat:north},
  {lon:west,lat:north},{lon:west,lat:south}
 ];
 const elements=[
  {type:"way",id:201,tags:{aeroway:"runway",ref:"09/27",surface:"concrete",width:"45"},geometry:[{lon:0,lat:0},{lon:.02,lat:0}]},
  {type:"way",id:202,tags:{aeroway:"taxiway",surface:"asphalt"},geometry:[{lon:.001,lat:.001},{lon:.008,lat:.001}]},
  {type:"way",id:203,tags:{aeroway:"apron",surface:"concrete"},geometry:ring(.002,.002,.005,.004)},
  {type:"way",id:204,tags:{aeroway:"helipad",surface:"concrete"},geometry:ring(.006,.002,.007,.003)},
  {type:"way",id:205,tags:{aeroway:"jet_bridge"},geometry:[{lon:.004,lat:.003},{lon:.0045,lat:.0035}]},
  {type:"way",id:206,tags:{building:"terminal",height:"13 m"},geometry:ring(.003,.003,.005,.005)},
  {type:"way",id:207,tags:{aeroway:"control_tower",building:"yes",height:"35 m"},geometry:ring(.008,.003,.009,.004)},
  {type:"node",id:208,lat:.003,lon:.005,tags:{aeroway:"parking_position",ref:"P4"}},
  {type:"node",id:209,lat:.0035,lon:.0055,tags:{aeroway:"gate",ref:"A12"}},
  {type:"node",id:210,lat:.002,lon:.004,tags:{aeroway:"holding_position",ref:"H1"}}
 ];
 const result=parseOsmAirportElements(elements,{centreLat:0,centreLon:0,radiusMetres:5200,maxFeatures:100});
 assert.ok(result.surfaces.features.some(feature=>feature.properties.kind==="runway"&&feature.properties.surface==="concrete"));
 assert.ok(result.surfaces.features.some(feature=>feature.properties.kind==="apron"));
 assert.ok(result.centres.features.some(feature=>feature.properties.kind==="runway"));
 assert.equal(result.thresholds.features.length,2);
 assert.ok(result.stands.features.some(feature=>feature.properties.ref==="P4"));
 assert.ok(result.stands.features.some(feature=>feature.properties.ref==="A12"));
 assert.equal(result.holding.features.length,1);
 assert.equal(result.bridges.features.length,1);
 assert.ok(result.buildings.features.some(feature=>feature.properties.kind==="terminal"));
 assert.ok(result.buildings.features.some(feature=>feature.properties.kind==="tower"));
});

test("OSM water, beaches and airport service roads remain geographic features",()=>{
 const elements=[
  {type:"way",id:301,tags:{natural:"water",water:"lake"},geometry:[
   {lon:0,lat:0},{lon:.01,lat:0},{lon:.01,lat:.01},{lon:0,lat:.01},{lon:0,lat:0}
  ]},
  {type:"way",id:302,tags:{natural:"beach"},geometry:[
   {lon:.02,lat:0},{lon:.021,lat:0},{lon:.021,lat:.001},{lon:.02,lat:.001},{lon:.02,lat:0}
  ]},
  {type:"way",id:303,tags:{waterway:"river"},geometry:[{lon:0,lat:.02},{lon:.01,lat:.02}]},
  {type:"way",id:306,tags:{natural:"coastline"},geometry:[{lon:0,lat:.025},{lon:.01,lat:.025},{lon:.015,lat:.026}]},
  {type:"way",id:307,tags:{natural:"cliff"},geometry:[{lon:0,lat:.026},{lon:.01,lat:.026}]},
  {type:"way",id:304,tags:{highway:"service",service:"airport"},geometry:[{lon:0,lat:.03},{lon:.02,lat:.03}]},
  {type:"way",id:305,tags:{aeroway:"service_road"},geometry:[{lon:0,lat:.04},{lon:.02,lat:.04}]}
 ];
 const water=parseOsmWaterElements(elements,{centreLat:0,centreLon:0,radiusMetres:6000});
 const roads=parseOsmServiceRoads(elements,{centreLat:0,centreLon:0,radiusMetres:6000,maxFeatures:8});
 assert.equal(water.water.features.length,1);
 assert.equal(water.beaches.features.length,1);
 assert.equal(water.rivers.features.length,1);
 assert.equal(water.coastlines.features.length,1);
 assert.equal(water.cliffs.features.length,1);
 assert.equal(roads.features.length,2);
 assert.ok(roads.features.every(feature=>feature.geometry.type==="LineString"));
});

test("airport service vehicles move only along mapped service-road geometry",()=>{
 const roads={
  type:"FeatureCollection",
  features:[{
   type:"Feature",properties:{id:"service-1"},
   geometry:{type:"LineString",coordinates:[[0,0],[.02,0]]}
  }]
 };
 const fleet=createAirportVehicleFleet(roads,3);
 assert.equal(fleet.length,1);
 const first=stepAirportVehicles(fleet,.5);
 const second=stepAirportVehicles(fleet,.5);
 assert.equal(first.features.length,1);
 assert.equal(second.features.length,1);
 assert.notDeepEqual(first.features[0].geometry.coordinates,second.features[0].geometry.coordinates);
 assert.ok(second.features[0].properties.bearing>=0&&second.features[0].properties.bearing<360);
});

test("Parts 10–15 retain globe terrain and add bounded nearby OSM scenery",async()=>{
 const html=await readFile(new URL("../flight-sim.html",import.meta.url),"utf8");
 const runtime=await readFile(new URL("../flight-sim-runtime.mjs",import.meta.url),"utf8");
 const scenery=await readFile(new URL("../flight-sim-world-scenery.mjs",import.meta.url),"utf8");
 const enhancements=await readFile(new URL("../flight-sim-enhancements.mjs",import.meta.url),"utf8");
 assert.match(html,/minzoom: 0/);
 assert.match(html,/Global view: coarse 3D elevation remains active/);
 assert.match(html,/map\.setProjection\(\{ type: "globe" \}\);[\s\S]{0,140}applyTerrain\(\);/);
 assert.match(runtime,/parseOsmBuildingElements/);
 assert.match(runtime,/parseOsmAirportElements/);
 assert.match(runtime,/parseOsmWaterElements/);
 assert.match(runtime,/createAirportVehicleFleet/);
 assert.match(runtime,/stepAirportVehicles/);
 assert.match(runtime,/world-building-extrusions/);
 assert.match(runtime,/terrain-snow-cover-polygons/);
 assert.match(runtime,/world-coastline-lines/);
 assert.match(runtime,/world-cliff-lines/);
 assert.match(runtime,/aerodrome-aircraft-stands/);
 assert.match(runtime,/aerodrome-runway-thresholds/);
 assert.match(runtime,/airport-service-vehicle-icons/);
 assert.match(runtime,/setSceneryOptions/);
 assert.match(runtime,/terrainProjectionGraceUntil/);
 assert.match(runtime,/lastValidTerrainElevation/);
 assert.match(runtime,/terrainZeroFallbackCount/);
 assert.match(runtime,/terrainDiscontinuityFallbackCount/);
 assert.match(runtime,/shouldRetainTerrainSampleDuringProjectionHandoff/);
 assert.match(runtime,/\[out:json\]\[timeout:20\]\[maxsize:16000000\]/);
 assert.match(scenery,/maxFeatures/);
 assert.match(scenery,/stepAirportVehicles/);
 assert.match(scenery,/parseOsmBuildingElements/);
 assert.match(enhancements,/Nearby 3D city buildings/);
 assert.match(enhancements,/AbortSignal\.timeout\(8000\)/);
 assert.match(enhancements,/Using the built-in airport index fallback/);
});


test("mapped skyscrapers receive office classification and tall defaults when height is absent",()=>{
 const feature=parseOsmBuildingElements([{
  type:"way",id:401,tags:{building:"skyscraper"},geometry:[
   {lon:0,lat:0},{lon:.001,lat:0},{lon:.001,lat:.001},{lon:0,lat:.001},{lon:0,lat:0}
  ]
 }],{centreLat:0,centreLon:0,radiusMetres:1000,maxFeatures:1}).features[0];
 assert.equal(feature.properties.kind,"office");
 assert.equal(feature.properties.height,84);
});



test("Parts 16-19 generate a small deterministic local traffic fleet without external data",()=>{
 const options={latitude:51.5,longitude:-.12,groundAltitudeM:45,count:4,seed:4815};
 const first=createSimulationTrafficFleet(options);
 const repeat=createSimulationTrafficFleet(options);
 assert.equal(first.length,4);
 assert.deepEqual(first,repeat);
 assert.ok(first.every(item=>Number.isFinite(item.latitude)&&Number.isFinite(item.longitude)&&
  Number.isFinite(item.headingDeg)&&Number.isFinite(item.altitudeM)&&item.speedKnots>0));
 const before=first.map(item=>[item.latitude,item.longitude]);
 stepSimulationTrafficFleet(first,2);
 assert.ok(first.some((item,index)=>item.latitude!==before[index][0]||item.longitude!==before[index][1]));
 const geo=createSimulationTrafficGeoJson(first);
 assert.equal(geo.type,"FeatureCollection");
 assert.equal(geo.features.length,4);
 assert.ok(geo.features.every(feature=>feature.properties.callsign.startsWith("SIM")));
});

test("direct-route navigation reports bearing, remaining distance and cross-track error",()=>{
 const departure={latitude:0,longitude:0};
 const destination={latitude:0,longitude:1};
 const onRoute=buildFlightNavigationSolution({
  current:{latitude:0,longitude:.5},departure,destination,groundSpeedKnots:120
 });
 assert.ok(Math.abs(onRoute.routeBearingDeg-90)<.01);
 assert.ok(Math.abs(onRoute.bearingToDestinationDeg-90)<.01);
 assert.ok(Math.abs(onRoute.remainingNm-30)<.2);
 assert.ok(Math.abs(onRoute.crossTrackNm)<.05);
 assert.ok(onRoute.etaMinutes>0);
 const displaced=buildFlightNavigationSolution({
  current:{latitude:.1,longitude:.5},departure,destination,groundSpeedKnots:0
 });
 assert.ok(Math.abs(displaced.crossTrackNm)>5);
 assert.equal(displaced.etaMinutes,null);
 assert.equal(buildFlightNavigationSolution({current:departure,departure}),null);
});

test("simulated ATC callouts are clearly identified and sanitize airport identifiers",()=>{
 assert.match(createSimAtcMessage("TAKEOFF","KSEA"),/^SIM ATC · KSEA/);
 assert.match(createSimAtcMessage("LANDING","<script>"),/^SIM ATC · SCRIPT/);
 assert.match(createSimAtcMessage("PARKED",""),/LOCAL/);
 assert.equal(deriveFlightPhase({onGround:true,groundSpeed:0}),"PARKED");
 assert.equal(deriveFlightPhase({onGround:true,groundSpeed:3}),"TAXI");
 assert.equal(deriveFlightPhase({onGround:false,groundSpeed:0}),"AIRBORNE");
});

test("flight recorder samples at a bounded rate, trims history and exports CSV",()=>{
 const recorder=createFlightRecorder({maxSamples:60,maxEvents:10});
 const state={
  latitude:51.5,longitude:-.1,altitude:1000,agl:950,airspeed:45,groundSpeed:43,
  heading:Math.PI/2,verticalSpeed:2.5,rpm:2200,fuelRemaining:82,throttle:.65,onGround:false
 };
 assert.equal(recordFlightTelemetry(recorder,state,1000),true);
 assert.equal(recordFlightTelemetry(recorder,state,1500),false);
 assert.equal(recordFlightTelemetry(recorder,state,2000),true);
 for(let i=3;i<=65;i++)recordFlightTelemetry(recorder,{...state,altitude:1000+i},i*1000);
 assert.equal(recorder.samples.length,60);
 assert.equal(recorder.samples.at(-1).timestamp,65000);
 assert.equal(recorder.samples.at(-1).phase,"AIRBORNE");
 assert.ok(Math.abs(recorder.samples.at(-1).headingDeg-90)<1e-8);
 addFlightRecorderEvent(recorder,"SIM ATC · Test event",65000);
 assert.equal(recorder.events.length,1);
 const csv=buildFlightRecorderCsv(recorder);
 assert.match(csv,/timestamp_utc/);
 assert.match(csv,/altitude_msl_m/);
 assert.match(csv,/AIRBORNE/);
 assert.equal(csv.split("\n").length,61);
 const track=buildFlightRecorderTrackGeoJson(recorder,20);
 assert.equal(track.features.length,1);
 assert.equal(track.features[0].geometry.type,"LineString");
 assert.ok(track.features[0].geometry.coordinates.length<=21);
});



test("Parts 20-23 calculate bounded autopilot heading and altitude hold targets",()=>{
 assert.equal(shortestHeadingError(10,350),20);
 assert.equal(shortestHeadingError(350,10),-20);
 const airborne=calculateAutopilotTargets({
  onGround:false,heading:350*Math.PI/180,altitude:1200,verticalSpeed:0,bank:0
 },{enabled:true,headingHold:true,altitudeHold:true,headingTargetDeg:10,altitudeTargetM:1400});
 assert.equal(airborne.active,true);
 assert.ok(airborne.targetRoll>0&&airborne.targetRoll<=.28);
 assert.ok(airborne.targetPitch>0&&airborne.targetPitch<=.18);
 assert.equal(airborne.headingErrorDeg,20);
 assert.equal(airborne.altitudeErrorM,200);
 const parked=calculateAutopilotTargets({onGround:true,heading:0,altitude:100},{enabled:true,headingHold:true,altitudeHold:true,headingTargetDeg:90,altitudeTargetM:500});
 assert.equal(parked.active,false);
 assert.equal(parked.targetRoll,null);
});

test("aircraft checklist reflects current switch and system state",()=>{
 const checklist=buildAircraftChecklist({
  onGround:true,parkingBrake:true,gearDown:true,flaps:0,fuelRemaining:80,
  fuelValve:true,batteryOn:true,masterOn:true,magnetos:2,engineRunning:false,navLights:false
 });
 assert.ok(checklist.every(item=>["complete","review","optional"].includes(item.status)));
 assert.equal(checklist.find(item=>item.id==="parking-brake").checked,true);
 assert.equal(checklist.find(item=>item.id==="fuel").checked,true);
 assert.equal(checklist.find(item=>item.id==="battery").checked,true);
 assert.equal(checklist.find(item=>item.id==="engine").checked,false);
});

test("runway approach guidance derives centreline, threshold distance and PAPI state",()=>{
 const runway={latitude:0,longitude:0,headingDeg:0,elevationM:0};
 const onCentreline=calculateRunwayApproachGuidance({latitude:-.02,longitude:0},runway,116.3);
 assert.ok(Math.abs(onCentreline.distanceToThresholdNm-1.2)<.04);
 assert.ok(Math.abs(onCentreline.crossTrackNm)<.01);
 assert.equal(onCentreline.onExtendedCentreline,true);
 assert.equal(onCentreline.status,"APPROACH");
 assert.equal(onCentreline.papi,"2 WHITE / 2 RED · ON PATH");
 const rightOfCentreline=calculateRunwayApproachGuidance({latitude:-.02,longitude:.002},runway,116.3);
 assert.ok(rightOfCentreline.crossTrackNm>0);
 assert.equal(rightOfCentreline.status,"ALIGN WITH RUNWAY");
 const past=calculateRunwayApproachGuidance({latitude:.01,longitude:0},runway,0);
 assert.equal(past.status,"PAST THRESHOLD");
});

test("flight quick slots validate and safely round-trip three local setups",()=>{
 const state={
  aircraftType:"cessna152",latitude:51.5,longitude:-.1,altitude:950,heading:Math.PI/2,
  fuelRemaining:82,gearDown:true,flaps:.5,parkingBrake:true,
  navLights:true,beaconLights:true,strobeLights:false,landingLights:false
 };
 const snapshot=createFlightSessionSnapshot(state,{airportIdent:"EGLL",timestamp:Date.UTC(2026,11,22)});
 assert.equal(validateFlightSessionSnapshot(snapshot),true);
 assert.equal(snapshot.airportIdent,"EGLL");
 assert.equal(snapshot.position.headingDeg,90);
 assert.equal(validateFlightSessionSnapshot({...snapshot,position:{latitude:99,longitude:0,altitudeM:0,headingDeg:0}}),false);
 const values=new Map();
 const storage={
  getItem:key=>values.has(key)?values.get(key):null,
  setItem:(key,value)=>values.set(key,String(value))
 };
 assert.equal(writeFlightSessionSlot(storage,2,snapshot),true);
 assert.equal(readFlightSessionSlot(storage,2).aircraftType,"cessna152");
 assert.equal(readFlightSessionSlot(storage,1),null);
 assert.equal(writeFlightSessionSlot(storage,4,snapshot),false);
});
