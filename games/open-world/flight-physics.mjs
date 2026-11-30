// SPDX-License-Identifier: MIT
// Aerodynamic forces and rotorcraft control torques for Box3D rigid bodies.
// All quantities use SI units. Vectors are plain records to keep the model testable.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const scale=(a,k)=>({x:a.x*k,y:a.y*k,z:a.z*k});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const length=a=>Math.hypot(a.x,a.y,a.z);
const normalize=a=>{const n=length(a);return n>1e-8?scale(a,1/n):{x:0,y:0,z:0};};
const finiteVector=a=>a&&Number.isFinite(a.x)&&Number.isFinite(a.y)&&Number.isFinite(a.z);
const zero=()=>({x:0,y:0,z:0});

export function computeAircraftForces(input){
 const required=['position','velocity','forward','right','up'];
 for(const key of required)if(!finiteVector(input[key]))throw new TypeError('Aircraft '+key+' must be a finite XYZ vector.');
 const cfg=input.config||{};
 const mass=Math.max(1,Number(input.mass)||1);
 const altitude=Math.max(0,input.position.y);
 const density=1.225*Math.exp(-altitude/8500);
 const wind=finiteVector(input.wind)?input.wind:zero();
 const relativeVelocity=sub(input.velocity,wind);
 const airspeed=length(relativeVelocity);
 const velocityDirection=normalize(relativeVelocity);
 const forward=normalize(input.forward),right=normalize(input.right),up=normalize(input.up);
 const forwardSpeed=dot(relativeVelocity,forward);
 const alpha=Math.atan2(-dot(relativeVelocity,up),Math.max(Math.abs(forwardSpeed),1));
 const stallSpeed=Math.max(1,cfg.stallSpeed||22);
 const criticalAoA=cfg.criticalAoA||.28;
 const stalled=(airspeed<stallSpeed*.88&&altitude>1.5)||(alpha>criticalAoA&&altitude>1.5);
 const flapSetting=clamp(input.flaps||0,0,1);
 const cl0=(cfg.cl0??.42)+flapSetting*.32,clSlope=cfg.clSlope??4.7,clMax=(cfg.clMax??1.9)+flapSetting*.36;
 let cl=clamp(cl0+alpha*clSlope,-.45,clMax);
 if(stalled)cl=Math.min(cl,clMax*.48);
 const wingArea=Math.max(.1,cfg.wingArea||16.2);
 const aspectRatio=Math.max(1,cfg.aspectRatio||7.2);
 const dynamicPressure=.5*density*airspeed*airspeed;
 const liftDirection=normalize(cross(velocityDirection,right));
 const liftAxis=dot(liftDirection,up)<0?scale(liftDirection,-1):liftDirection;
 const lift=airspeed>.5?dynamicPressure*wingArea*cl:0;
 const efficiency=clamp(cfg.oswaldEfficiency??.82,.55,.98);
 const cd0=Math.max(.005,cfg.cd0??.032);
 const induced=cl*cl/(Math.PI*aspectRatio*efficiency);
 const dragCoefficient=cd0+induced+flapSetting*.035+(stalled?.12:0);
 const drag=dynamicPressure*wingArea*dragCoefficient;
 const baseThrust=Math.max(0,cfg.maxThrust||2000);
 const maxThrust=baseThrust*(input.afterburner?1.55:1);
 const throttle=clamp(input.throttle||0,0,1);
 let force=scale(forward,maxThrust*throttle);
 force=add(force,scale(liftAxis,lift));
 force=sub(force,scale(velocityDirection,drag));
 
 const hx=Math.max(.1,cfg.halfX||5.6),hy=Math.max(.1,cfg.halfY||1.2),hz=Math.max(.1,cfg.halfZ||4.7);
 const inertiaPitch=mass*(hy*hy+hz*hz)/3;
 const inertiaYaw=mass*(hx*hx+hz*hz)/3;
 const inertiaRoll=mass*(hx*hx+hy*hy)/3;
 const authority=clamp((airspeed/stallSpeed)**2,.08,2.6);
 const pitchAccel=Math.max(.05,cfg.pitchAcceleration??.72);
 const rollAccel=Math.max(.05,cfg.rollAcceleration??.8);
 const yawAccel=Math.max(.01,cfg.yawAcceleration??.16);
 const pitchTorque=scale(right,-clamp(input.pitchInput||0,-1,1)*inertiaPitch*pitchAccel*authority);
 const rollTorque=scale(forward,-clamp(input.rollInput||0,-1,1)*inertiaRoll*rollAccel*authority);
 const yawTorque=scale(up,clamp(input.yawInput||0,-1,1)*inertiaYaw*yawAccel*authority);
 const torque=add(add(pitchTorque,rollTorque),yawTorque);
 return {
  force,torque,airspeed,altitude,density,dynamicPressure,angleOfAttack:alpha,
  liftCoefficient:cl,dragCoefficient,stalled,
  stallWarning:stalled||alpha>criticalAoA*.78||airspeed<stallSpeed*1.12
 };
}

export function computeHelicopterForces(input){
 const required=['position','velocity','forward','right','up'];
 for(const key of required)if(!finiteVector(input[key]))throw new TypeError('Helicopter '+key+' must be a finite XYZ vector.');
 const cfg=input.config||{};
 const mass=Math.max(1,Number(input.mass)||1),gravity=9.81;
 const wind=finiteVector(input.wind)?input.wind:zero();
 const relativeVelocity=sub(input.velocity,wind),airspeed=length(relativeVelocity);
 const velocityDirection=normalize(relativeVelocity);
 const forward=normalize(input.forward),right=normalize(input.right),up=normalize(input.up);
 const collective=clamp(input.collective??.5,0,1);
 const targetRpm=Math.max(1,24+12*collective);
 const rotorRpm=Math.max(0,input.rotorRpm||0);
 const spool=clamp(rotorRpm/targetRpm,0,1);
 const downwardSpeed=Math.max(0,-dot(input.velocity,up));
 const autorotation=clamp(downwardSpeed/8,0,.38)*(1-spool);
 let rotorLift=mass*gravity*(.5+collective)*Math.max(spool*spool,autorotation);
 const height=Math.max(0,input.position.y);
 const groundEffect=height<3?1+.12*(1-height/3):1;
 rotorLift*=groundEffect;
 const frontalArea=Math.max(.1,cfg.frontalArea||6.5);
 const dragCoefficient=Math.max(.1,cfg.dragCoefficient||1.15);
 const density=1.225*Math.exp(-height/8500);
 const drag=.5*density*airspeed*airspeed*frontalArea*dragCoefficient;
 let force=scale(up,rotorLift);
 force=sub(force,scale(velocityDirection,drag));
 // Forward airspeed adds a small translational-lift benefit without replacing
 // collective or rotor state as the authority for vertical lift.
 const translationalLift=rotorLift*clamp(airspeed/35,0,.12);
 force=add(force,scale(up,translationalLift));
 
 const hx=Math.max(.1,cfg.halfX||1.9),hy=Math.max(.1,cfg.halfY||.68),hz=Math.max(.1,cfg.halfZ||4.6);
 const inertiaPitch=mass*(hy*hy+hz*hz)/3;
 const inertiaYaw=mass*(hx*hx+hz*hz)/3;
 const inertiaRoll=mass*(hx*hx+hy*hy)/3;
 const pitchTorque=scale(right,-clamp(input.cyclicPitch||0,-1,1)*inertiaPitch*(cfg.pitchAcceleration||1.45));
 const rollTorque=scale(forward,-clamp(input.cyclicRoll||0,-1,1)*inertiaRoll*(cfg.rollAcceleration||1.65));
 // Tail-rotor torque cancels the main rotor's steady reaction torque. The pilot's
 // yaw input is applied separately, so yaw never doubles as the cyclic roll axis.
 const yawInput=clamp(input.yawInput||0,-1,1);
 const rotorReaction=mass*gravity*.12*spool*spool;
 const tailRotorCounter=rotorReaction;
 const yawTorque=scale(up,yawInput*inertiaYaw*(cfg.yawAcceleration||.42) + tailRotorCounter-rotorReaction);
 return {
  force,torque:add(add(pitchTorque,rollTorque),yawTorque),airspeed,rotorLift,
  rotorSpool:spool,groundEffect,autorotationActive:autorotation>.05
 };
}
