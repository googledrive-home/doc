// SPDX-License-Identifier: MIT
// Deterministic, frame-rate-independent state machine for animated door transitions.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);
const smoothstep=t=>t*t*(3-2*t);
const progressAt=(state,elapsed)=>{
 const travelDuration=Math.max(.001,state.duration-state.openingDelay);
 const travel=clamp((elapsed-state.openingDelay)/travelDuration,0,1);
 return {travel,eased:smoothstep(travel)};
};
function positionAt(state,eased){
 const along=state.totalLength*eased;
 let segment=0;
 while(segment<state.lengths.length-2&&along>state.lengths[segment+1]+1e-9)segment++;
 const segmentLength=state.lengths[segment+1]-state.lengths[segment];
 const local=segmentLength>1e-8?clamp((along-state.lengths[segment])/segmentLength,0,1):1;
 const a=state.points[segment],b=state.points[segment+1],delta={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z};
 const magnitude=Math.hypot(delta.x,delta.y,delta.z)||1;
 return {position:{x:a.x+delta.x*local,y:a.y+delta.y*local,z:a.z+delta.z*local},
  direction:{x:delta.x/magnitude,y:delta.y/magnitude,z:delta.z/magnitude}};
}
export function createDoorTransition(kind,start,end,options={}){
 if(kind!=='enter'&&kind!=='exit')throw new TypeError('Door transition kind must be enter or exit.');
 if(!validPoint(start)||!validPoint(end))throw new TypeError('Door transition endpoints must be finite XYZ points.');
 const waypoints=Array.isArray(options.waypoints)?options.waypoints:[];
 if(waypoints.some(point=>!validPoint(point)))throw new TypeError('Door transition waypoints must be finite XYZ points.');
 const points=[start,...waypoints,end].map(point=>({x:point.x,y:point.y,z:point.z}));
 const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+distance(points[i-1],points[i]));
 const totalLength=lengths[lengths.length-1];
 const duration=Number.isFinite(options.duration)?clamp(options.duration,.35,3):1.05;
 const openingDelay=Number.isFinite(options.openingDelay)?clamp(options.openingDelay,0,duration*.65):.22;
 let switchAt=Number.isFinite(options.switchAt)?clamp(options.switchAt,.1,.9):.52,switchPoint=null;
 if(Number.isInteger(options.switchAtWaypoint)&&options.switchAtWaypoint>=0&&options.switchAtWaypoint<waypoints.length&&totalLength>1e-6){
  switchAt=clamp(lengths[options.switchAtWaypoint+1]/totalLength,.05,.95);
  switchPoint={...points[options.switchAtWaypoint+1]};
 }
 return {kind,points,lengths,totalLength,duration,openingDelay,switchAt,switchPoint,
  elapsed:0,pendingDelta:0,switched:false,complete:false};
}
export function advanceDoorTransition(state,deltaSeconds){
 if(!state||!Array.isArray(state.points)||state.points.length<2)throw new TypeError('A valid door transition state is required.');
 const dt=Number.isFinite(deltaSeconds)?clamp(deltaSeconds,0,.1):0;
 const requestedEnd=Math.min(state.duration,state.elapsed+dt+(state.pendingDelta||0));
 state.pendingDelta=0;
 let nextElapsed=requestedEnd,switchNow=false;
 if(!state.switched&&progressAt(state,requestedEnd).eased+1e-9>=state.switchAt){
  // Pause at the exact threshold and carry leftover frame time forward. This
  // prevents visibility changes from teleporting the character backward.
  let low=state.elapsed,high=requestedEnd;
  for(let i=0;i<24;i++){
   const mid=(low+high)*.5;
   if(progressAt(state,mid).eased>=state.switchAt)high=mid;else low=mid;
  }
  nextElapsed=high;state.pendingDelta=Math.max(0,requestedEnd-nextElapsed);
  state.switched=true;switchNow=true;
 }
 state.elapsed=nextElapsed;
 const {travel,eased}=progressAt(state,state.elapsed),{position,direction}=positionAt(state,eased);
 state.complete=state.elapsed>=state.duration-1e-8;
 if(state.complete){state.elapsed=state.duration;state.pendingDelta=0;}
 return {position,direction,travel,eased,switchNow,complete:state.complete,kind:state.kind};
}
