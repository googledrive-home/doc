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
  const normal=Math.max(0,spring+damper);
  compression.push(deflection);
  gaps.push(gap);
  loads.push(normal);
  normalTotal+=normal;
  const contactForce={x:0,y:normal,z:0};
  const wheelTorque=cross(rotated,contactForce);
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
 const groundForce={x:frictionForce.x,y:normalTotal,z:frictionForce.z};
 const forwardSpeed=speed;
 const steering=clamp(Number(input.steering)||0,-1,1);
 const yawMoment=steering*normalTotal*(Number(input.wheelbase)||3.1)*.045*clamp(forwardSpeed/8,0,1);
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
  frictionForce,staticCompression,loadShares
 };
}
