// SPDX-License-Identifier: MIT
// Fixed-step, SI-unit flight dynamics for the browser simulator.
// World axes: +X east, +Y up, +Z north. Heading zero points north;
// positive pitch raises the nose, positive bank lowers the right wing.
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

export function getAircraftAxes(pitch=0,bank=0,heading=0){
 const cp=Math.cos(pitch),sp=Math.sin(pitch),cb=Math.cos(bank),sb=Math.sin(bank);
 const ch=Math.cos(heading),sh=Math.sin(heading);
 return {
  forward:{x:sh*cp,y:sp,z:ch*cp},
  right:{x:ch*cb+sh*sb*sp,y:-sb*cp,z:-sh*cb+ch*sb*sp},
  up:{x:ch*sb-sh*cb*sp,y:cb*cp,z:-sh*sb-ch*cb*sp}
 };
}

export function calculateAircraftInertia(mass,config={}){
 const m=Math.max(1,Number(mass)||1);
 const halfX=Math.max(.1,config.halfX||5.1),halfY=Math.max(.1,config.halfY||.62),halfZ=Math.max(.1,config.halfZ||4.1);
 return {
  pitch:m*(halfY*halfY+halfZ*halfZ)/3,
  roll:m*(halfX*halfX+halfY*halfY)/3,
  yaw:m*(halfX*halfX+halfZ*halfZ)/3
 };
}

export function computeAircraftForces(input){
 const required=["position","velocity","forward","right","up"];
 for(const key of required)if(!finiteVector(input[key]))throw new TypeError("Aircraft "+key+" must be a finite XYZ vector.");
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
 const sideSpeed=dot(relativeVelocity,right);
 const normalSpeed=dot(relativeVelocity,up);
 const angleOfAttack=Math.atan2(-normalSpeed,Math.max(Math.abs(forwardSpeed),1));
 const sideslip=airspeed>1?Math.asin(clamp(sideSpeed/airspeed,-1,1)):0;
 const stallSpeed=Math.max(1,cfg.stallSpeed||22);
 const criticalAoA=clamp(cfg.criticalAoA||.28,.12,.55);
 const flapSetting=clamp(input.flaps||0,0,1);
 const cl0=(cfg.cl0??.42)+flapSetting*.28;
 const clSlope=cfg.clSlope??4.65;
 const clMax=(cfg.clMax??1.82)+flapSetting*.34;
 let liftCoefficient=cl0+angleOfAttack*clSlope;
 const stalled=Boolean(!input.onGround&&airspeed>4&&angleOfAttack>criticalAoA);
 if(angleOfAttack>criticalAoA){
  const peak=cl0+criticalAoA*clSlope;
  liftCoefficient=peak*Math.exp(-Math.max(.5,Number(cfg.stallDropRate)||3.25)*(angleOfAttack-criticalAoA));
 }else if(angleOfAttack< -criticalAoA*.72){
  const peak=cl0-criticalAoA*.72*clSlope;
  liftCoefficient=peak*Math.exp(-3.0*(Math.abs(angleOfAttack)-criticalAoA*.72));
 }
 liftCoefficient=clamp(liftCoefficient,-.75,clMax);
 const wingArea=Math.max(.1,cfg.wingArea||14.9);
 const aspectRatio=Math.max(1,cfg.aspectRatio||6.9);
 const dynamicPressure=.5*density*airspeed*airspeed;
 const requiredLiftCoefficient=dynamicPressure>1?mass*9.80665/(dynamicPressure*wingArea):clMax*.92;
 // Do not chase an unattainable lift/trim target while parked, rolling slowly,
 // or close to stall. That was adding an unsolicited nose-up moment on take-off.
 const trimAvailable=!input.onGround&&airspeed>=stallSpeed*1.25;
 const alphaTrim=trimAvailable
  ?clamp((requiredLiftCoefficient-cl0)/Math.max(1,clSlope),-.10,criticalAoA*.86)
  :0;
 const liftDirection=normalize(cross(velocityDirection,right));
 const liftAxis=length(liftDirection)>.5&&dot(liftDirection,up)<0?scale(liftDirection,-1):up;
 const lift=airspeed>.5?dynamicPressure*wingArea*liftCoefficient:0;
 const efficiency=clamp(cfg.oswaldEfficiency??.82,.55,.98);
 const cd0=Math.max(.005,cfg.cd0??.034);
 const induced=liftCoefficient*liftCoefficient/(Math.PI*aspectRatio*efficiency);
 const groundEffect=clamp(Number(input.heightAGL??altitude)/Math.max(1,cfg.wingspan||10.16),0,1);
 const inducedGroundEffect=1-.18*(1-groundEffect);
 const dragCoefficient=cd0+induced*inducedGroundEffect+flapSetting*.038+(stalled?.14:0);
 const drag=dynamicPressure*wingArea*dragCoefficient;
 const sideForce=-dynamicPressure*wingArea*(cfg.sideForceSlope??.52)*sideslip;
 const throttle=clamp(input.throttle||0,0,1);
 const baseThrust=Math.max(0,cfg.maxThrust||2000)*(input.afterburner?1.55:1);
 const maxThrust=baseThrust;
 // Propeller thrust falls with forward speed; turbofan configurations can opt out.
 const propellerFactor=cfg.propeller===false?clamp(1-airspeed/330,.68,1):clamp(1-airspeed/135,.52,1);
 const thrust=maxThrust*throttle*propellerFactor;
 let force=scale(forward,thrust);
 force=add(force,scale(liftAxis,lift));
 force=sub(force,scale(velocityDirection,drag));
 force=add(force,scale(right,sideForce));

 const inertia=calculateAircraftInertia(mass,cfg);
 const referenceQ=.5*1.225*stallSpeed*stallSpeed;
 const authority=clamp(dynamicPressure/Math.max(10,referenceQ),.025,1.5);
 const pitchInput=clamp(input.pitchInput||0,-1,1);
 const rollInput=clamp(input.rollInput||0,-1,1);
 const yawInput=clamp(input.yawInput||0,-1,1);
 const pitchRate=Number(input.pitchRate)||0,rollRate=Number(input.rollRate)||0,yawRate=Number(input.yawRate)||0;
 const bank=Number(input.bank)||0;
 // Moments are returned both as body-axis scalars and as a world-space vector.
 // Scalar signs are defined so positive input increases the matching state angle.
 const pitchMoment=inertia.pitch*(
  pitchInput*(cfg.pitchAcceleration??.78)*.55*authority
  -pitchRate*2.8
  -(trimAvailable?angleOfAttack-alphaTrim:0)*.82*authority
 );
 const rollMoment=inertia.roll*(
  rollInput*(cfg.rollAcceleration??.88)*.72*authority
  -rollRate*3.1
  -Math.sin(bank)*.24*authority
 );
 // Weathercock stability must turn the nose INTO the relative flight path.
 // Here sideslip is defined from aircraft velocity relative to the air mass;
 // a positive side-speed means the nose is left of the path and requires
 // positive yaw, not negative yaw. The old sign amplified slip into a spin.
 const yawMoment=inertia.yaw*(
  yawInput*(cfg.yawAcceleration??.17)*.75*authority
  -yawRate*2.8
  +sideslip*1.05
 );
 const torque=add(add(scale(right,-pitchMoment),scale(forward,-rollMoment)),scale(up,yawMoment));
 return {
  force,torque,pitchMoment,rollMoment,yawMoment,inertia,
  airspeed,groundspeed:Math.hypot(input.velocity.x,input.velocity.z),altitude,density,dynamicPressure,
  angleOfAttack,sideslip,lift,drag,thrust,liftCoefficient,dragCoefficient,
  controlAuthority:authority,alphaTrim,trimAvailable,
  stalled,groundEffect,
  stallWarning:Boolean(!input.onGround&&airspeed>4&&(stalled||angleOfAttack>criticalAoA*.78||airspeed<stallSpeed*1.12))
 };
}

/**
 * Integrate one browser physics tick with bounded semi-implicit substeps.
 * The supplied axes are recalculated from attitude at every substep, so force,
 * torque, velocity and rendered attitude share one authoritative state.
 */
export function integrateAircraftState(current,input,deltaSeconds){
 if(!current||!finiteVector(current.velocity))throw new TypeError("A finite aircraft state velocity is required.");
 const state={
  velocity:{...current.velocity},pitch:Number(current.pitch)||0,bank:Number(current.bank)||0,heading:Number(current.heading)||0,
  pitchRate:Number(current.pitchRate)||0,bankRate:Number(current.bankRate)||0,yawRate:Number(current.yawRate)||0
 };
 const totalDt=clamp(Number(deltaSeconds)||0,0,.1);
 const steps=Math.max(1,Math.ceil(totalDt/(1/120)));
 const dt=steps?totalDt/steps:0;
 let forces=null,acceleration=zero();
 for(let i=0;i<steps&&dt>0;i++){
  const axes=getAircraftAxes(state.pitch,state.bank,state.heading);
  forces=computeAircraftForces({
   ...input,velocity:state.velocity,forward:axes.forward,right:axes.right,up:axes.up,
   pitchRate:state.pitchRate,rollRate:state.bankRate,yawRate:state.yawRate,bank:state.bank
  });
  const extra=finiteVector(input.groundForce)?input.groundForce:zero();
  const mass=Math.max(1,Number(input.mass)||1);
  const net=add(forces.force,extra);
  acceleration={x:net.x/mass,y:net.y/mass-9.80665,z:net.z/mass};
  state.velocity.x+=acceleration.x*dt;
  state.velocity.y+=acceleration.y*dt;
  state.velocity.z+=acceleration.z*dt;
  const moments=input.groundMoments||{};
  state.pitchRate+=((forces.pitchMoment+(Number(moments.pitch)||0))/forces.inertia.pitch)*dt;
  state.bankRate+=((forces.rollMoment+(Number(moments.roll)||0))/forces.inertia.roll)*dt;
  state.yawRate+=((forces.yawMoment+(Number(moments.yaw)||0))/forces.inertia.yaw)*dt;
  state.pitchRate=clamp(state.pitchRate,-1.45,1.45);
  state.bankRate=clamp(state.bankRate,-1.85,1.85);
  state.yawRate=clamp(state.yawRate,-1.1,1.1);
  state.pitch=clamp(state.pitch+state.pitchRate*dt,-.48,.58);
  state.bank=clamp(state.bank+state.bankRate*dt,-1.45,1.45);
  state.heading=((state.heading+state.yawRate*dt)%(Math.PI*2)+Math.PI*2)%(Math.PI*2);
 }
 return {state,forces,acceleration};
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
