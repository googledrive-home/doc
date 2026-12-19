// SPDX-License-Identifier: MIT
// Wheel-contact geometry and a spring/damper landing-gear model.
// Positions and radii are metres in the aircraft's model coordinate system.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const length=a=>Math.hypot(a.x,a.y,a.z);

/**
 * Build a stable tricycle-gear triangle for the supplied Cessna mesh bounds.
 * The GLB has no wheel nodes, so guessing wheel points from absent node names
 * put both main wheels ahead of the CG and made the aircraft rotate nose-up
 * while parked. These positions follow the Cessna's source-space gear layout:
 * main gear just aft of the CG, nose gear near the forward end.
 */
/**
 * Convert measured Cessna 152 main-tyre bounds into three real contact points.
 * The supplied GLB omits a nose tyre, so that wheel is authored to match the
 * measured height of the two visible main tyres.
 */
export function createCessna152ContactGeometry(mainWheelBounds,noseZ=2.85){
 if(!Array.isArray(mainWheelBounds)||mainWheelBounds.length!==2){
  throw new TypeError("Two measured Cessna main-wheel bounds are required.");
 }
 const wheels=mainWheelBounds.map(bounds=>{
  const min=bounds?.min,max=bounds?.max;
  if(!min||!max||![min.x,min.y,min.z,max.x,max.y,max.z].every(Number.isFinite)){
   throw new TypeError("Main-wheel bounds must contain finite XYZ minima and maxima.");
  }
  const radius=Math.max(max.y-min.y,max.z-min.z)*.5;
  if(radius<.12||radius>.3)throw new RangeError("Measured Cessna tyre radius is outside the expected model scale.");
  return {x:(min.x+max.x)*.5,y:(min.y+max.y)*.5,z:(min.z+max.z)*.5,radius};
 }).sort((a,b)=>a.x-b.x);
 if(!(wheels[0].x<0&&wheels[1].x>0))throw new RangeError("The measured main tyres must straddle the aircraft centreline.");
 const mainBottom=Math.min(...wheels.map(wheel=>wheel.y-wheel.radius));
 const mainZ=(wheels[0].z+wheels[1].z)*.5;
 const mainRadius=(wheels[0].radius+wheels[1].radius)*.5;
 const noseRadius=clamp(mainRadius*.86,.13,.18);
 const noseGearZ=Math.max(Number(noseZ)||2.85,mainZ+1.2);
 const noseWheel={x:0,y:mainBottom+noseRadius,z:noseGearZ,radius:noseRadius};
 return {
  contactPoints:[wheels[0],wheels[1],{...noseWheel}],
  noseWheel,
  cgZ:mainZ+(noseGearZ-mainZ)*.16,
  mainWheelBottom:mainBottom
 };
}

export function createTricycleContactPoints(bounds,radius=.10){
 const min=bounds?.min,max=bounds?.max;
 if(!min||!max||![min.x,min.y,min.z,max.x,max.y,max.z].every(Number.isFinite)){
  throw new TypeError("Finite aircraft bounds are required for tricycle gear contact points.");
 }
 const sizeX=max.x-min.x,sizeZ=max.z-min.z;
 if(sizeX<=0||sizeZ<=1)throw new RangeError("Aircraft bounds are too small for landing gear placement.");
 const wheelRadius=Math.max(.05,Number(radius)||.10);
 const wheelY=min.y+wheelRadius;
 const halfTrack=Math.max(.28,sizeX*.08);
 const mainZ=min.z+sizeZ*.414;
 const noseZ=min.z+sizeZ*.91;
 return [
  {x:-halfTrack,y:wheelY,z:mainZ,radius:wheelRadius},
  {x:halfTrack,y:wheelY,z:mainZ,radius:wheelRadius},
  {x:0,y:wheelY,z:noseZ,radius:wheelRadius}
 ];
}

function calculateWheelLoadShares(points,cgZ=0){
 const shares=Array(points.length).fill(1/Math.max(1,points.length));
 // The A380 uses four main bogie load paths and one nose-gear load path.
 // Distribute the sprung weight between the four main assemblies and nose
 // gear using the longitudinal CG, rather than assigning an arbitrary 20%
 // to the nose and creating a parked pitch moment.
 if(points.length===5){
  const nose=points.reduce((best,point,index)=>point.z>points[best].z?index:best,0);
  const mains=points.map((point,index)=>index).filter(index=>index!==nose);
  const mainZ=mains.reduce((sum,index)=>sum+points[index].z,0)/mains.length;
  const separation=points[nose].z-mainZ;
  if(separation>.6){
   const noseShare=clamp((Number(cgZ)-mainZ)/separation,.05,.30);
   shares[nose]=noseShare;
   for(const index of mains)shares[index]=(1-noseShare)/mains.length;
  }
  return shares;
 }
 if(points.length!==3)return shares;
 let pair=null;
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
  const difference=Math.abs(points[i].z-points[j].z);
  if(!pair||difference<pair.difference)pair={i,j,difference};
 }
 if(!pair||pair.difference>.3)return shares;
 const single=[0,1,2].find(index=>index!==pair.i&&index!==pair.j);
 const mainZ=(points[pair.i].z+points[pair.j].z)*.5;
 const noseZ=points[single].z;
 const separation=noseZ-mainZ;
 if(Math.abs(separation)<.6)return shares;
 const noseShare=clamp((cgZ-mainZ)/separation,.05,.45);
 const mainShare=(1-noseShare)*.5;
 shares[pair.i]=mainShare;
 shares[pair.j]=mainShare;
 shares[single]=noseShare;
 return shares;
}

export function sampleRunwayElevation(runway,east,north){
 if(!runway||![east,north,runway.heading,runway.lengthMetres,runway.widthMetres,runway.elevationM,runway.farElevationM].every(Number.isFinite))return NaN;
 const lengthMetres=Math.max(1,runway.lengthMetres);
 const along=east*Math.sin(runway.heading)+north*Math.cos(runway.heading);
 const across=east*Math.cos(runway.heading)-north*Math.sin(runway.heading);
 // Runway coordinates are taken from the low-end (LE) threshold in
 // OurAirports. Its heading points from LE toward HE, so interpolate from
 // along=0 to along=runway.length rather than treating LE as the midpoint.
 if(along < -8 || along > lengthMetres+8 ||
    Math.abs(across) > runway.widthMetres*.5+18)return NaN;
 const fraction=clamp(along/lengthMetres,0,1);
 return runway.elevationM+(runway.farElevationM-runway.elevationM)*fraction;
}

export function rotateLandingPoint(point,pitch=0,bank=0,heading=0){
 const cp=Math.cos(pitch),sp=Math.sin(pitch),cb=Math.cos(bank),sb=Math.sin(bank);
 const ch=Math.cos(heading),sh=Math.sin(heading);
 // Matches Object3D Euler order YXZ with local rotations (-pitch, heading, -bank).
 const x1=cb*point.x+sb*point.y;
 const y1=-sb*point.x+cb*point.y;
 const z1=point.z;
 const y2=cp*y1+sp*z1;
 const z2=-sp*y1+cp*z1;
 return {x:ch*x1+sh*z2,y:y2,z:-sh*x1+ch*z2};
}

/**
 * Rebase a grounded aircraft onto a newly available rendered-terrain sample.
 * The terrain datum may change by several metres when a DEM tile replaces the
 * initial fallback. Grounded altitude must move by the identical delta; an
 * airborne aircraft keeps its absolute altitude.
 */
export function reconcileGroundDatum(altitude,groundAltitude,sampledGroundAltitude,onGround){
 const currentAltitude=Number.isFinite(altitude)?altitude:0;
 const currentGround=Number.isFinite(groundAltitude)?groundAltitude:0;
 if(!Number.isFinite(sampledGroundAltitude))return {altitude:currentAltitude,groundAltitude:currentGround};
 const delta=sampledGroundAltitude-currentGround;
 return {
  altitude:onGround?currentAltitude+delta:currentAltitude,
  groundAltitude:sampledGroundAltitude
 };
}

export function getContactDatumOffset(contactPoints,pitch=0,bank=0,heading=0){
 if(!Array.isArray(contactPoints)||!contactPoints.length)return 0;
 let lowest=Infinity;
 for(const point of contactPoints){
  if(![point.x,point.y,point.z,point.radius].every(Number.isFinite))continue;
  const rotated=rotateLandingPoint(point,pitch,bank,heading);
  lowest=Math.min(lowest,rotated.y-Math.max(0,point.radius));
 }
 return Number.isFinite(lowest)?-lowest:0;
}

/**
 * Compute the smallest aircraft-datum altitude that keeps every sampled
 * landing-gear contact point above its own terrain sample. This is a bounded
 * collision recovery for missed/late DEM updates, not a flight-altitude snap.
 */
export function resolveTerrainPenetration(input){
 const altitude=Number(input?.altitude);
 const groundAltitude=Number(input?.groundAltitude);
 const points=Array.isArray(input?.contactPoints)?input.contactPoints:[];
 const groundAltitudes=Array.isArray(input?.groundAltitudes)?input.groundAltitudes:[];
 if(!Number.isFinite(altitude)||!Number.isFinite(groundAltitude)||!points.length){
  return {altitude:Number.isFinite(altitude)?altitude:0,requiredAltitude:altitude,penetration:0,correction:0,corrected:false};
 }
 let requiredAltitude=-Infinity;
 for(let index=0;index<points.length;index++){
  const point=points[index];
  if(!point||![point.x,point.y,point.z,point.radius].every(Number.isFinite))continue;
  const rotated=rotateLandingPoint(point,input.pitch||0,input.bank||0,input.heading||0);
  const sampled=Number.isFinite(groundAltitudes[index])?groundAltitudes[index]:groundAltitude;
  requiredAltitude=Math.max(requiredAltitude,sampled-rotated.y+Math.max(0,point.radius));
 }
 if(!Number.isFinite(requiredAltitude)){
  return {altitude,requiredAltitude:altitude,penetration:0,correction:0,corrected:false};
 }
 const tolerance=Math.max(0,Number(input.tolerance)||.04);
 const penetration=requiredAltitude-altitude;
 if(penetration<=tolerance){
  return {altitude,requiredAltitude,penetration:Math.max(0,penetration),correction:0,corrected:false};
 }
 const correctedAltitude=requiredAltitude+tolerance;
 return {altitude:correctedAltitude,requiredAltitude,penetration,correction:correctedAltitude-altitude,corrected:true};
}

/**
 * Resolve wheel contact against a locally level runway/terrain sample.
 * Static spring preload supports the aircraft at zero geometric AGL; extra
 * compression absorbs touchdown energy. Tyre friction opposes ground motion.
 */
export function solveLandingGearContact(input){
 const points=Array.isArray(input.contactPoints)?input.contactPoints:[];
 const mass=Math.max(1,Number(input.mass)||1);
 const dt=clamp(Number(input.dt)||1/60,.001,.1);
 const springRate=Math.max(10000,Number(input.springRate)||185000);
 const damperRate=Math.max(1000,Number(input.damperRate)||23500);
 const maxCompression=Math.max(.04,Number(input.maxCompression)||.24);
 const supportLoad=clamp(Number(input.supportLoad??mass*9.80665),0,mass*9.80665*1.15);
 const loadShares=calculateWheelLoadShares(points,Number(input.cgZ)||0);
 const staticCompression=loadShares.map(share=>supportLoad*share/springRate);
 const pitch=Number(input.pitch)||0,bank=Number(input.bank)||0,heading=Number(input.heading)||0;
 const pitchRate=Number(input.pitchRate)||0,bankRate=Number(input.bankRate)||0;
 const altitude=Number(input.altitude)||0,groundAltitude=Number(input.groundAltitude)||0;
 const verticalSpeed=Number(input.verticalSpeed)||0;
 const velocity=input.velocity||{x:0,y:0,z:0};
 const compression=[],gaps=[],loads=[];
 let normalTotal=0,minGap=Infinity;
 const worldTorque={x:0,y:0,z:0};
 const rightAxis=rotateLandingPoint({x:1,y:0,z:0},pitch,bank,heading);
 const forwardAxis=rotateLandingPoint({x:0,y:0,z:1},pitch,bank,heading);
 const cgX=Number(input.cgX)||0,cgY=Number(input.cgY)||0,cgZ=Number(input.cgZ)||0;
 const rotatedCG=rotateLandingPoint({x:cgX,y:cgY,z:cgZ},pitch,bank,heading);
 const epsilon=.0005;
 for(let pointIndex=0;pointIndex<points.length;pointIndex++){
  const point=points[pointIndex];
  const rotated=rotateLandingPoint(point,pitch,bank,heading);
  const wheelGroundAltitude=Array.isArray(input.groundAltitudes)&&Number.isFinite(input.groundAltitudes[pointIndex])
   ?input.groundAltitudes[pointIndex]:groundAltitude;
  const gap=altitude+rotated.y-Math.max(0,point.radius)-wheelGroundAltitude;
  minGap=Math.min(minGap,gap);
  const pPitch=rotateLandingPoint(point,pitch+epsilon,bank,heading).y;
  const pBank=rotateLandingPoint(point,pitch,bank+epsilon,heading).y;
  const yRate=verticalSpeed+((pPitch-rotated.y)/epsilon)*pitchRate+((pBank-rotated.y)/epsilon)*bankRate;
  const preload=staticCompression[compression.length]||0;
  const deflection=clamp(preload-gap,0,maxCompression);
  const spring=springRate*deflection;
  const damper=-damperRate*yRate;
  // The damper can resist motion only while the tyre is compressed.
  // Applying it across a positive air gap created a large upward force on
  // descending aircraft, effectively making the landing gear an air brake.
  const normal=deflection>0?Math.max(0,spring+damper):0;
  compression.push(deflection);
  gaps.push(gap);
  loads.push(normal);
  normalTotal+=normal;
  const contactForce={x:0,y:normal,z:0};
  // Ground moments act about the aircraft centre of gravity, not the mesh
  // origin. The GLB origin is aft of the measured Cessna CG.
  const wheelArm={x:rotated.x-rotatedCG.x,y:rotated.y-rotatedCG.y,z:rotated.z-rotatedCG.z};
  const wheelTorque=cross(wheelArm,contactForce);
  worldTorque.x+=wheelTorque.x;worldTorque.y+=wheelTorque.y;worldTorque.z+=wheelTorque.z;
 }
 const speed=Math.hypot(velocity.x||0,velocity.z||0);
 let frictionForce={x:0,y:0,z:0};
 if(speed>.001&&normalTotal>0){
  const coefficient=input.parkingBrake?(Number(input.brakeFriction)||.58):(Number(input.rollingResistance)||.024);
  const maximum=normalTotal*coefficient;
  const required=Math.min(maximum,mass*speed/dt);
  frictionForce={x:-(velocity.x||0)/speed*required,y:0,z:-(velocity.z||0)/speed*required};
 }
 const steering=clamp(Number(input.steering)||0,-1,1);
 const longitudinalSpeed=dot(velocity,forwardAxis);
 const lateralSpeed=dot(velocity,rightAxis);
 const maxSteeringAngle=clamp(Number(input.maxSteeringAngle)||.48,.12,.72);
 const desiredLateralSpeed=longitudinalSpeed*Math.tan(steering*maxSteeringAngle);
 const gripResponse=clamp(Number(input.lateralGripResponse)||2.0,.2,5);
 const gripCoefficient=clamp(Number(input.lateralGrip)||.72,.1,1.2);
 const lateralGripForce=normalTotal>0
  ?clamp((desiredLateralSpeed-lateralSpeed)*mass*gripResponse,-normalTotal*gripCoefficient,normalTotal*gripCoefficient)
  :0;
 const groundForce={
  x:frictionForce.x+rightAxis.x*lateralGripForce,
  y:normalTotal,
  z:frictionForce.z+rightAxis.z*lateralGripForce
 };
 const forwardSpeed=Math.abs(longitudinalSpeed);
 const steeringAuthority=clamp(Number(input.steeringAuthority)||.20,.05,.45);
 const yawMoment=steering*normalTotal*(Number(input.wheelbase)||3.1)*steeringAuthority*
  clamp(forwardSpeed/5,0,1)*Math.sign(longitudinalSpeed);
 const onGround=normalTotal>mass*9.80665*.035&&minGap<.12;
 return {
  onGround,contactCount:loads.filter(load=>load>1).length,minGap,
  compression,gaps,loads,normalForce:normalTotal,groundForce,
  // Project world torque onto the aircraft body axes. Reading global X/Z
  // directly makes the landing-gear pitch and roll moments depend on heading.
  moments:{
   pitch:-(worldTorque.x*rightAxis.x+worldTorque.y*rightAxis.y+worldTorque.z*rightAxis.z),
   roll:-(worldTorque.x*forwardAxis.x+worldTorque.y*forwardAxis.y+worldTorque.z*forwardAxis.z),
   yaw:yawMoment
  },
  frictionForce,lateralGripForce,desiredLateralSpeed,staticCompression,loadShares
 };
}
