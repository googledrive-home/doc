// SPDX-License-Identifier: MIT
// Deterministic state machine for animated building door transitions.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);

export function createDoorTransition(kind,start,end,options={}){
 if(kind!=='enter'&&kind!=='exit')throw new TypeError('Door transition kind must be enter or exit.');
 if(!validPoint(start)||!validPoint(end))throw new TypeError('Door transition endpoints must be finite XYZ points.');
 const waypoints=Array.isArray(options.waypoints)?options.waypoints:[];
 if(waypoints.some(point=>!validPoint(point)))throw new TypeError('Door transition waypoints must be finite XYZ points.');
 const points=[start,...waypoints,end].map(point=>({x:point.x,y:point.y,z:point.z}));
 const lengths=[0];
 for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+distance(points[i-1],points[i]));
 const totalLength=lengths[lengths.length-1];
 const duration=Number.isFinite(options.duration)?clamp(options.duration,.35,3):1.05;
 const openingDelay=Number.isFinite(options.openingDelay)?clamp(options.openingDelay,0,duration*.65):.22;
 let switchAt=Number.isFinite(options.switchAt)?clamp(options.switchAt,.1,.9):.52;
 let switchPoint=null;
 if(Number.isInteger(options.switchAtWaypoint)&&options.switchAtWaypoint>=0&&options.switchAtWaypoint<waypoints.length&&totalLength>1e-6){
  switchAt=clamp(lengths[options.switchAtWaypoint+1]/totalLength,.05,.95);
  switchPoint={...points[options.switchAtWaypoint+1]};
 }
 return {kind,points,lengths,totalLength,duration,openingDelay,switchAt,switchPoint,elapsed:0,switched:false,complete:false};
}

export function advanceDoorTransition(state,deltaSeconds){
 if(!state||!Array.isArray(state.points)||state.points.length<2)throw new TypeError('A valid door transition state is required.');
 const dt=Number.isFinite(deltaSeconds)?clamp(deltaSeconds,0,.1):0;
 state.elapsed=Math.min(state.duration,state.elapsed+dt);
 const travelDuration=Math.max(.001,state.duration-state.openingDelay);
 const travel=clamp((state.elapsed-state.openingDelay)/travelDuration,0,1);
 const eased=travel*travel*(3-2*travel);
 const along=state.totalLength*eased;
 let segment=0;
 while(segment<state.lengths.length-2&&along>state.lengths[segment+1])segment++;
 const segmentLength=state.lengths[segment+1]-state.lengths[segment];
 const local=segmentLength>1e-8?clamp((along-state.lengths[segment])/segmentLength,0,1):1;
 const a=state.points[segment],b=state.points[segment+1];
 let position={x:a.x+(b.x-a.x)*local,y:a.y+(b.y-a.y)*local,z:a.z+(b.z-a.z)*local};
 const switchNow=!state.switched&&eased+1e-9>=state.switchAt;
 if(switchNow){
  state.switched=true;
  if(state.switchPoint)position={...state.switchPoint};
 }
 state.complete=state.elapsed>=state.duration-1e-8;
 if(state.complete)state.elapsed=state.duration;
 return {position,travel,eased,switchNow,complete:state.complete,kind:state.kind};
}
