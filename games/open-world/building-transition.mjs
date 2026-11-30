// SPDX-License-Identifier: MIT
// Small deterministic state machine for animated building door transitions.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);

export function createDoorTransition(kind,start,end,options={}){
 if(kind!=='enter'&&kind!=='exit')throw new TypeError('Door transition kind must be enter or exit.');
 if(!validPoint(start)||!validPoint(end))throw new TypeError('Door transition endpoints must be finite XYZ points.');
 const duration=Number.isFinite(options.duration)?clamp(options.duration,.35,3):1.05;
 const openingDelay=Number.isFinite(options.openingDelay)?clamp(options.openingDelay,0,duration*.65):.22;
 const switchAt=Number.isFinite(options.switchAt)?clamp(options.switchAt,.1,.9):.52;
 return {
  kind,start:{x:start.x,y:start.y,z:start.z},end:{x:end.x,y:end.y,z:end.z},
  duration,openingDelay,switchAt,elapsed:0,switched:false,complete:false
 };
}

export function advanceDoorTransition(state,deltaSeconds){
 if(!state||!validPoint(state.start)||!validPoint(state.end))throw new TypeError('A valid door transition state is required.');
 const dt=Number.isFinite(deltaSeconds)?clamp(deltaSeconds,0,.1):0;
 state.elapsed=Math.min(state.duration,state.elapsed+dt);
 const travelDuration=Math.max(.001,state.duration-state.openingDelay);
 const travel=clamp((state.elapsed-state.openingDelay)/travelDuration,0,1);
 const eased=travel*travel*(3-2*travel);
 const position={
  x:state.start.x+(state.end.x-state.start.x)*eased,
  y:state.start.y+(state.end.y-state.start.y)*eased,
  z:state.start.z+(state.end.z-state.start.z)*eased
 };
 const switchNow=!state.switched&&travel>=state.switchAt;
 if(switchNow)state.switched=true;
 state.complete=state.elapsed>=state.duration;
 return {position,travel,eased,switchNow,complete:state.complete,kind:state.kind};
}
