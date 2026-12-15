import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";
import { createAircraft, aircraftCatalog } from "./flight-aircraft.mjs";
import { loadCessna152 } from "./flight-cessna152.mjs";
import { computeAircraftForces } from "./games/open-world/flight-physics.mjs";

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const radians=degrees=>degrees*Math.PI/180;
const degrees=radiansValue=>radiansValue*180/Math.PI;
const approach=(current,target,rate,dt)=>current+(target-current)*(1-Math.exp(-rate*dt));
const $=id=>document.getElementById(id);

const AIRCRAFT=[
  {id:"cessna152",name:"Cessna 152",role:"Two-seat trainer",detail:"Supplied 3D model · high wing · interactive cockpit"},
  {id:"boeing737",name:"Boeing 737-800",role:"Passenger jet",detail:"Twin-engine · swept wing · retractable landing gear"},
  {id:"airbusA320",name:"Airbus A320",role:"Passenger jet",detail:"Twin-engine · fly-by-wire · retractable landing gear"}
];

export function installFlightSimulator(map,maplibregl){
  const state={
    latitude:47.4438,longitude:-122.3088,altitude:130.6,groundAltitude:130,
    east:0,up:0,north:0,heading:radians(160),pitch:0,bank:0,
    yawRate:0,pitchRate:0,bankRate:0,
    throttle:0,throttleTarget:0,mixture:1,enginePower:0,engineRunning:false,
    batteryOn:false,masterOn:false,magnetos:0,fuelValve:true,starter:false,carbHeat:false,
    navLights:false,beaconLights:false,strobeLights:false,landingLights:false,doorOpen:false,
    parkingBrake:true,gearDown:true,flaps:0,onGround:true,stall:false,
    airspeed:0,rpm:900,verticalSpeed:0,
    pitchInput:0,rollInput:0,yawInput:0,
    targetPitch:0,targetRoll:0,targetYaw:0,
    mousePitch:0,mouseRoll:0,mouseActive:false,
    time:0,lastTerrainSample:0,lastCameraUpdate:0,
    aircraftType:"cessna152",parts:null,layer:null,renderer:null,scene:null,camera:null,
    cameraMode:"chase",cameraZoom:18.1,cameraLookYaw:0,cameraLookPitch:0,
    yokeRoll:0,yokePitch:0,lookPointer:null,lookStart:{x:0,y:0},wheelRotation:0
  };
  const keys=new Set();
  const tempQ=new THREE.Quaternion();
  const forward=new THREE.Vector3();
  const right=new THREE.Vector3();
  const up=new THREE.Vector3();
  const velocity=new THREE.Vector3();
  const force=new THREE.Vector3();
  const liftAxis=new THREE.Vector3();
  const velocityDirection=new THREE.Vector3();
  const modelRotation=new THREE.Matrix4();
  const modelTranslation=new THREE.Matrix4();
  const modelScale=new THREE.Matrix4();
  const modelOrigin=new THREE.Matrix4();
  let mousePointerId=null;
  let mouseStart={x:0,y:0};
  let selectedCard=null;
  let mapFollowAt=0;
  let miniMapInstance=null,miniMapMarker=null,aircraftPositionMarker=null,miniMapUpdateAt=0;
  let lastFrame=performance.now();
  let accumulator=0;
  let lastUIUpdate=0;
  let airportSurfaceLoading=false;
  let airportSurfaceAttemptAt=-Infinity;
  let airportSurfaceCentre=[state.latitude-1,state.longitude-1];
  let isRunning=false;
  let raf=0;

  function currentSpec(){return aircraftCatalog[state.aircraftType]||aircraftCatalog.cessna172;}
  function aircraftQuaternion(){
    return tempQ.setFromEuler(new THREE.Euler(-state.pitch,state.heading,-state.bank,"YXZ"));
  }
  function axes(){
    const q=aircraftQuaternion();
    forward.set(0,0,1).applyQuaternion(q).normalize();
    right.set(1,0,0).applyQuaternion(q).normalize();
    up.set(0,1,0).applyQuaternion(q).normalize();
  }
  function groundHeight(){
    try{
      // Match MapLibre's visible (exaggerated) DEM top, not the raw source height.
      const height=map.queryTerrainElevation([state.longitude,state.latitude],{exaggerated:true});
      if(Number.isFinite(height))return height;
    }catch(_){}
    return state.groundAltitude;
  }


  function ensureAirportSurfaceLayers(){
    if(!map.isStyleLoaded())return;
    if(!map.getSource("aerodrome-surfaces")){
      map.addSource("aerodrome-surfaces",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
      map.addLayer({
        id:"aerodrome-ground-surfaces",type:"fill",source:"aerodrome-surfaces",
        filter:["in",["get","kind"],["literal",["runway","taxiway","apron","helipad"]]],
        paint:{"fill-color":["match",["get","kind"],"runway","#34393d","taxiway","#44494d","apron","#686d70","helipad","#35584a","#44494d"],
          "fill-opacity":.98,"fill-outline-color":["match",["get","kind"],"runway","#b5b9b6","taxiway","#838984","#4e5556"]}
      });
      map.addLayer({
        id:"aerodrome-runway-markings",type:"line",source:"aerodrome-surfaces",
        filter:["==",["get","kind"],"runway"],
        paint:{"line-color":"#aeb5b2","line-width":["interpolate",["linear"],["zoom"],12,.7,16,1.4,19,2],"line-opacity":.9}
      });
      map.addLayer({
        id:"aerodrome-taxiway-markings",type:"line",source:"aerodrome-surfaces",
        filter:["==",["get","kind"],"taxiway"],
        paint:{"line-color":"#e7c85f","line-width":["interpolate",["linear"],["zoom"],14,.5,18,1.5],"line-opacity":.9}
      });
    }
    if(!map.getSource("aerodrome-centres")){
      map.addSource("aerodrome-centres",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
      map.addLayer({
        id:"aerodrome-centreline",type:"line",source:"aerodrome-centres",
        filter:["==",["get","kind"],"runway"],
        paint:{"line-color":"#f7f6eb","line-width":1.1,"line-dasharray":[2.2,3.2],"line-opacity":.92}
      });
      map.addLayer({
        id:"aerodrome-runway-identifiers",type:"symbol",source:"aerodrome-centres",
        filter:["all",["==",["get","kind"],"runway"],["!=",["get","ref"],""]],
        layout:{"symbol-placement":"line-center","text-field":["get","ref"],"text-size":10,"text-font":["Open Sans Semibold","Arial Unicode MS Regular"],"text-allow-overlap":false},
        paint:{"text-color":"#fffdf3","text-halo-color":"#202426","text-halo-width":1.1}
      });
    }
    if(!map.getSource("aerodrome-buildings")){
      map.addSource("aerodrome-buildings",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
      map.addLayer({
        id:"aerodrome-building-massing",type:"fill-extrusion",source:"aerodrome-buildings",
        paint:{"fill-extrusion-color":["match",["get","kind"],"terminal","#aab6b4","hangar","#697984","#899394"],
          "fill-extrusion-height":["get","height"],"fill-extrusion-base":0,"fill-extrusion-opacity":.94}
      });
    }
  }

  function offsetRunwayPolygon(coords,widthMetres,latitude){
    const latScale=111320,lonScale=111320*Math.max(.12,Math.cos(radians(latitude)));
    const points=coords.map(([lon,lat])=>({x:lon*lonScale,y:lat*latScale}));
    const left=[],right=[];
    for(let i=0;i<points.length;i++){
      const before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)];
      let dx=after.x-before.x,dy=after.y-before.y;
      const len=Math.hypot(dx,dy)||1;dx/=len;dy/=len;
      const ox=-dy*widthMetres*.5,oy=dx*widthMetres*.5;
      left.push([(points[i].x+ox)/lonScale,(points[i].y+oy)/latScale]);
      right.push([(points[i].x-ox)/lonScale,(points[i].y-oy)/latScale]);
    }
    const ring=left.concat(right.reverse());ring.push(ring[0]);return ring;
  }

  function centrelineFromArea(coords,latitude){
    const latScale=111320,lonScale=111320*Math.max(.12,Math.cos(radians(latitude)));
    const points=coords.slice(0,-1).map(([lon,lat])=>({x:lon*lonScale,y:lat*latScale}));
    if(points.length<3)return coords;
    const mx=points.reduce((sum,p)=>sum+p.x,0)/points.length;
    const my=points.reduce((sum,p)=>sum+p.y,0)/points.length;
    let xx=0,yy=0,xy=0;
    for(const point of points){const x=point.x-mx,y=point.y-my;xx+=x*x;yy+=y*y;xy+=x*y;}
    const angle=.5*Math.atan2(2*xy,xx-yy),ux=Math.cos(angle),uy=Math.sin(angle);
    const along=points.map(p=>(p.x-mx)*ux+(p.y-my)*uy);
    const across=points.map(p=>-(p.x-mx)*uy+(p.y-my)*ux);
    const low=Math.min(...along),high=Math.max(...along);
    const mid=(Math.min(...across)+Math.max(...across))*.5;
    return [[mx+(ux*low-uy*mid),my+(uy*low+ux*mid)],[mx+(ux*high-uy*mid),my+(uy*high+ux*mid)]]
      .map(([x,y])=>[x/lonScale,y/latScale]);
  }

  function parseAirportSurfaceElements(elements,centreLat){
    const surfaces=[],centres=[],buildings=[];
    for(const element of elements||[]){
      if(element.type!=="way"||!Array.isArray(element.geometry)||element.geometry.length<2)continue;
      const tags=element.tags||{},coords=element.geometry.map(point=>[Number(point.lon),Number(point.lat)]);
      if(coords.some(point=>!Number.isFinite(point[0])||!Number.isFinite(point[1])))continue;
      const aeroway=tags.aeroway||"";
      if(["runway","taxiway","apron","helipad"].includes(aeroway)){
        const widthRaw=parseFloat(String(tags.width||"").replace(/[^0-9.]/g,""));
        const defaultWidth=aeroway==="runway"?42:aeroway==="taxiway"?18:0;
        const width=Math.max(aeroway==="runway"?18:6,Math.min(100,widthRaw||defaultWidth));
        const closed=coords.length>3&&coords[0][0]===coords[coords.length-1][0]&&coords[0][1]===coords[coords.length-1][1];
        let ring=null,centreCoords=null;
        if(aeroway==="runway"||aeroway==="taxiway"){
          if(closed){ring=coords;centreCoords=centrelineFromArea(coords,centreLat);}
          else{ring=offsetRunwayPolygon(coords,width,centreLat);centreCoords=coords;}
        }else if(closed)ring=coords;
        if(ring)surfaces.push({type:"Feature",properties:{id:element.id,kind:aeroway,ref:tags.ref||"",surface:tags.surface||"asphalt",width},
          geometry:{type:"Polygon",coordinates:[ring]}});
        if(centreCoords)centres.push({type:"Feature",properties:{id:element.id,kind:aeroway,ref:tags.ref||""},
          geometry:{type:"LineString",coordinates:centreCoords}});
      }
      const buildingKind=tags.building==="hangar"?"hangar":tags.building==="terminal"||tags.amenity==="terminal"?"terminal":null;
      if(buildingKind&&coords.length>3&&coords[0][0]===coords[coords.length-1][0]&&coords[0][1]===coords[coords.length-1][1]){
        const height=parseFloat(String(tags.height||"").replace(/[^0-9.]/g,""));
        const levels=Number(tags["building:levels"])||1;
        buildings.push({type:"Feature",properties:{id:element.id,kind:buildingKind,height:Math.max(4,Math.min(40,height||levels*4.2))},
          geometry:{type:"Polygon",coordinates:[coords]}});
      }
    }
    return {surfaces,centres,buildings};
  }

  async function loadNearbyAirportSurfaces(force=false){
    if(!map.isStyleLoaded()||airportSurfaceLoading)return;
    const lat=state.latitude,lon=state.longitude;
    const dy=(lat-airportSurfaceCentre[0])*111320;
    const dx=(lon-airportSurfaceCentre[1])*111320*Math.max(.12,Math.cos(radians(lat)));
    if(!force&&Math.hypot(dx,dy)<1800)return;
    if(!force&&state.time-airportSurfaceAttemptAt<20)return;
    airportSurfaceAttemptAt=state.time;
    airportSurfaceLoading=true;
    const query='[out:json][timeout:22];(way(around:5200,'+lat+','+lon+')["aeroway"~"^(runway|taxiway|apron|helipad)$"];way(around:5200,'+lat+','+lon+')["building"~"^(hangar|terminal)$"];way(around:5200,'+lat+','+lon+')["amenity"="terminal"];);out body geom;';
    try{
      let response=null;
      for(const endpoint of ["https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter"]){
        try{
          response=await fetch(endpoint+"?data="+encodeURIComponent(query),{headers:{"Accept":"application/json"},cache:"force-cache"});
          if(response.ok)break;
        }catch(_){}
      }
      if(!response||!response.ok)throw new Error("OpenStreetMap aerodrome data unavailable.");
      const data=await response.json(),result=parseAirportSurfaceElements(data.elements,lat);
      map.getSource("aerodrome-surfaces")?.setData({type:"FeatureCollection",features:result.surfaces});
      map.getSource("aerodrome-centres")?.setData({type:"FeatureCollection",features:result.centres});
      map.getSource("aerodrome-buildings")?.setData({type:"FeatureCollection",features:result.buildings});
      airportSurfaceCentre=[lat,lon];
      if(result.surfaces.length)setStatus("3D airport surface detail loaded · "+result.surfaces.length+" mapped runway, taxiway and apron features.");
    }catch(error){
      console.warn("Nearby airport surfaces could not be loaded.",error);
      if(force)setStatus("No detailed runway mapping is available here yet; satellite and 3D terrain remain on.");
    }finally{airportSurfaceLoading=false;}
  }

  async function buildAircraft(type){
    state.aircraftType=aircraftCatalog[type]?type:"cessna152";
    let nextParts,modelLoaded=true;
    if(state.aircraftType==="cessna152"){
      try{nextParts=await loadCessna152();}
      catch(error){
        modelLoaded=false;
        console.warn("Cessna 152 model assets are not yet installed.",error);
        nextParts=createAircraft("cessna152");
      }
    }else nextParts=createAircraft(state.aircraftType);
    if(state.parts?.group){
      state.scene?.remove(state.parts.group);
      state.parts.group.traverse(object=>{
        if(object.geometry)object.geometry.dispose();
        if(object.material){
          const materials=Array.isArray(object.material)?object.material:[object.material];
          for(const material of materials){if(material.map)material.map.dispose();material.dispose();}
        }
      });
    }
    state.parts=nextParts;
    state.parts.group.traverse(object=>{if(object.isMesh)object.frustumCulled=false;});
    state.scene?.add(state.parts.group);
    state.parts.group.visible=true;
    state.parts.group.position.set(0,0,0);state.parts.group.rotation.set(0,0,0);
    const spec=currentSpec();
    state.east=0;state.up=0;state.north=0;
    state.pitch=0;state.bank=0;state.heading=radians(160);
    state.pitchRate=0;state.bankRate=0;state.yawRate=0;
    state.cameraLookYaw=0;state.cameraLookPitch=0;
    state.throttle=0;state.throttleTarget=0;state.mixture=1;state.enginePower=0;
    state.engineRunning=false;state.batteryOn=false;state.masterOn=false;state.magnetos=0;
    state.fuelValve=true;state.starter=false;state.navLights=false;state.beaconLights=false;
    state.strobeLights=false;state.landingLights=false;state.doorOpen=false;
    state.parkingBrake=true;state.gearDown=true;state.flaps=0;state.onGround=true;
    state.altitude=state.groundAltitude+(currentSpec().groundClearance||.42);
    state.stall=false;state.airspeed=0;state.verticalSpeed=0;state.rpm=0;
    state.parts.update(0,{enginePower:0,engineRunning:false,surfaces:{}});
    drawAircraftCards();updateHUD();
    setStatus(modelLoaded
      ?"Cessna 152 model loaded · battery, master, fuel and magnetos first; then hold START."
      :"Cessna 152 fallback active · put all four model.obj.gz.part files in assets/aircraft/cessna-152 to load your supplied model.");
    map.triggerRepaint();
  }
  function drawAircraftCards(){
    const root=$("aircraftCards");
    if(!root)return;
    root.innerHTML=AIRCRAFT.map(plane=>{
      const active=plane.id===state.aircraftType;
      return '<button type="button" class="aircraft-card'+(active?' active':'')+'" data-aircraft="'+plane.id+'" aria-pressed="'+active+'">'+
        '<span class="aircraft-card-top"><strong>'+plane.name+'</strong><span class="aircraft-card-tag">'+(active?'ACTIVE':plane.role.toUpperCase())+'</span></span>'+
        '<small>'+plane.detail+'</small></button>';
    }).join("");
    root.querySelectorAll("[data-aircraft]").forEach(button=>button.addEventListener("click",()=>{
      const type=button.dataset.aircraft;
      if(!aircraftCatalog[type])return;
      buildAircraft(type);
    }));
  }

  function setStatus(message){
    const node=$("flightStatusMessage");
    if(node)node.textContent=message;
  }

  function startEngine(){
    state.batteryOn=true;
    state.masterOn=true;
    state.fuelValve=true;
    state.magnetos=2;
    state.engineRunning=true;
    state.starter=false;
    setStatus("Engine started · release PARK BRAKE, set throttle, then raise the nose gently near take-off speed.");
    updateHUD();
  }

  function toggleEngine(){
    if(state.engineRunning){
      state.engineRunning=false;
      state.enginePower=0;
      setStatus("Engine shut down.");
      updateHUD();
    }else startEngine();
  }

  function getAirspeed(){
    return Math.hypot(state.east,state.up,state.north);
  }

  function updateHUD(){
    const speed=getAirspeed();
    state.airspeed=speed;
    const agl=Math.max(0,state.altitude-state.groundAltitude-(currentSpec().groundClearance||.25));
    if($("airspeedReadout"))$("airspeedReadout").textContent=Math.round(speed*1.943844);
    if($("altitudeReadout"))$("altitudeReadout").textContent=Math.round(agl);
    if($("headingReadout"))$("headingReadout").textContent=String(Math.round((degrees(state.heading)+360)%360)).padStart(3,"0")+"°";
    if($("cockpitAirspeed"))$("cockpitAirspeed").textContent=String(Math.round(speed*1.943844));
    if($("cockpitAltitude"))$("cockpitAltitude").textContent=String(Math.round(agl));
    if($("cockpitHeading"))$("cockpitHeading").textContent=String(Math.round((degrees(state.heading)+360)%360)).padStart(3,"0");
    if($("cockpitVertical"))$("cockpitVertical").textContent=state.verticalSpeed.toFixed(1);
    if($("cockpitRpm"))$("cockpitRpm").textContent=String(Math.round(state.rpm));
    if($("cockpitThrottleValue"))$("cockpitThrottleValue").textContent=Math.round(state.throttle*100)+"%";
    if($("cockpitThrottleReadout"))$("cockpitThrottleReadout").textContent=Math.round(state.throttle*100)+"%";
    if($("cockpitThrottle")&&document.activeElement!==$("cockpitThrottle"))$("cockpitThrottle").value=String(Math.round(state.throttle*100));
    if($("mixtureSlider")&&document.activeElement!==$("mixtureSlider"))$("mixtureSlider").value=String(Math.round(state.mixture*100));
    if($("mixtureReadout"))$("mixtureReadout").textContent=Math.round(state.mixture*100)+"%";
    if($("engineToggle"))$("engineToggle").textContent=state.engineRunning?"ENGINE SHUTDOWN · I":"ENGINE START · I";
    if($("cockpitEngineToggle"))$("cockpitEngineToggle").textContent=state.engineRunning?"ENGINE STOP":"ENGINE START";
    document.querySelectorAll("[data-cockpit-switch]").forEach(button=>{
      const key=button.dataset.cockpitSwitch;
      const value=key==="magnetos"?state.magnetos>0:Boolean(state[key]);
      button.classList.toggle("active",value);
      button.setAttribute("aria-pressed",String(value));
      if(key==="fuelValve")button.textContent=value?"FUEL ON":"FUEL OFF";
    });
    if($("verticalReadout"))$("verticalReadout").textContent=(state.verticalSpeed>=0?"+":"")+state.verticalSpeed.toFixed(1);
    if($("rpmReadout"))$("rpmReadout").textContent=Math.round(state.rpm);
    if($("throttleReadout"))$("throttleReadout").textContent=Math.round(state.throttle*100)+"%";
    if($("throttleSlider")&&document.activeElement!==$("throttleSlider"))$("throttleSlider").value=String(Math.round(state.throttle*100));
    if($("brakeToggle"))$("brakeToggle").classList.toggle("active",state.parkingBrake);
    if($("gearToggle")){
      const retractable=Boolean(currentSpec().retractableGear);
      $("gearToggle").disabled=!retractable;
      $("gearToggle").textContent=retractable?(state.gearDown?"GEAR DOWN":"GEAR UP"):"FIXED GEAR";
      $("gearToggle").classList.toggle("active",state.gearDown);
    }
    if($("flapToggle"))$("flapToggle").textContent=state.flaps>.5?"FLAPS 20°":"FLAPS UP";
    if($("flightPhase")){
      $("flightPhase").textContent=state.stall?"STALL WARNING":state.onGround?"ON GROUND":"AIRBORNE";
      $("flightPhase").classList.toggle("warning",state.stall);
    }
  }

  function updateFlightForces(dt){
    const spec=currentSpec();
    const mass=spec.mass;
    axes();
    velocity.set(state.east,state.up,state.north);
    const position={x:0,y:Math.max(0,state.altitude-state.groundAltitude),z:0};
    const config={
      stallSpeed:spec.stallSpeed,criticalAoA:spec.criticalAoA,
      wingArea:spec.wingArea,aspectRatio:spec.aspectRatio,
      cl0:spec.cl0,clSlope:spec.clSlope,clMax:spec.clMax,
      maxThrust:spec.maxThrust,cd0:spec.cd0,
      pitchAcceleration:spec.pitchAcceleration,
      rollAcceleration:spec.rollAcceleration,yawAcceleration:spec.yawAcceleration,
      halfX:spec.inertia[0],halfY:spec.inertia[1],halfZ:spec.inertia[2]
    };
    const result=computeAircraftForces({
      position,
      velocity:{x:velocity.x,y:velocity.y,z:velocity.z},
      forward:{x:forward.x,y:forward.y,z:forward.z},
      right:{x:right.x,y:right.y,z:right.z},
      up:{x:up.x,y:up.y,z:up.z},
      mass,
      throttle:state.engineRunning?state.enginePower:0,
      pitchInput:state.pitchInput,rollInput:state.rollInput,yawInput:state.yawInput,
      flaps:state.flaps,
      config
    });
    state.stall=result.stalled||result.stallWarning;
    force.set(result.force.x,result.force.y,result.force.z);
    const airspeed=getAirspeed();
    const bankLimit=state.aircraftType==="boeing737"||state.aircraftType==="airbusA320"?radians(38):radians(55);
    const targetBank=state.targetRoll*bankLimit;
    const targetPitch=state.targetPitch*radians(state.onGround?10:17);
    state.bankRate+=( (targetBank-state.bank)*8.2-state.bankRate*4.25)*dt;
    state.pitchRate+=( (targetPitch-state.pitch)*6.8-state.pitchRate*3.75)*dt;
    state.bank=clamp(state.bank+state.bankRate*dt,-bankLimit,bankLimit);
    state.pitch=clamp(state.pitch+state.pitchRate*dt,radians(-18),radians(state.onGround?12:22));

    // Coordinated turn rate: banking curves the flight path while rudder
    // provides a smaller independent yaw input. Both axes are rate damped.
    const coordinated=9.81*Math.tan(state.bank)/Math.max(airspeed,12);
    const rudderTarget=state.yawInput*spec.yawAcceleration*1.4;
    state.yawRate=approach(state.yawRate,coordinated+rudderTarget,2.8,dt);
    state.heading=(state.heading+state.yawRate*dt)%(Math.PI*2);

    // Rebuild axes after the smooth attitude update, so the force direction
    // and the visible airframe stay synchronised.
    axes();
    const nextSpeed=getAirspeed();
    const brake=state.parkingBrake?1:0;
    if(state.onGround){
      const forwardAcceleration=force.dot(forward)/mass;
      state.east+=forward.x*forwardAcceleration*dt;
      state.north+=forward.z*forwardAcceleration*dt;
      const rollingDrag=brake?8.5:0.035;
      const friction=Math.exp(-rollingDrag*dt);
      state.east*=friction;
      state.north*=friction;
      state.up=0;
      state.latitude+=state.north*dt/111320;
      const groundCosine=Math.max(.12,Math.cos(radians(state.latitude)));
      state.longitude+=state.east*dt/(111320*groundCosine);
      state.longitude=((state.longitude+180)%360+360)%360-180;
      state.altitude=state.groundAltitude+(currentSpec().groundClearance||.25);
      state.verticalSpeed=0;
      const liftDemand=result.dynamicPressure*spec.wingArea*result.liftCoefficient;
      const rotationSpeed=Math.max(19,spec.stallSpeed*1.05);
      if(!state.parkingBrake&&state.engineRunning&&nextSpeed>rotationSpeed&&
         liftDemand>mass*9.81*.72&&state.pitch>radians(2.5)){
        state.onGround=false;
        state.up=Math.max(1.8,state.up+1.8);
        setStatus("Liftoff · ease the nose up and keep the wings level.");
      }
    }else{
      state.east+=force.x/mass*dt;
      state.north+=force.z/mass*dt;
      state.up+=force.y/mass*dt-9.81*dt;
      state.latitude+=state.north*dt/111320;
      const cosine=Math.max(.12,Math.cos(radians(state.latitude)));
      state.longitude+=state.east*dt/(111320*cosine);
      state.longitude=((state.longitude+180)%360+360)%360-180;
      state.altitude+=state.up*dt;
      state.verticalSpeed=state.up;
      if(state.stall){
        state.pitchRate-=.08*dt;
        state.bankRate+=Math.sin(state.time*17)*.025*dt;
      }
      if(state.altitude<=state.groundAltitude+(currentSpec().groundClearance||.25)&&state.up<=0){
        state.altitude=state.groundAltitude+(currentSpec().groundClearance||.25);
        state.up=0;state.verticalSpeed=0;state.onGround=true;
        state.pitch*=.3;state.bank*=.35;state.pitchRate=0;state.bankRate=0;
        setStatus("Touchdown · reduce throttle and use the parking brake after slowing.");
      }
    }
    if(state.lastTerrainSample<state.time-.15){
      const sampled=groundHeight();
      if(Number.isFinite(sampled)){
        state.groundAltitude=sampled;
        if(state.onGround)state.altitude=sampled+(currentSpec().groundClearance||.25);
      }
      state.lastTerrainSample=state.time;
      void loadNearbyAirportSurfaces(false);
    }
    state.wheelRotation+=nextSpeed*dt/0.35;
    const surfaces={
      roll:state.rollInput,pitch:state.pitchInput,yaw:state.yawInput,flaps:state.flaps
    };
    state.parts?.update(dt,{
      enginePower:state.enginePower,engineRunning:state.engineRunning,rpm:state.rpm,
      magnetos:state.magnetos>0,fuelValve:state.fuelValve,doorOpen:state.doorOpen,
      navLights:state.navLights,beaconLights:state.beaconLights,strobeLights:state.strobeLights,
      landingLights:state.landingLights,gearDown:state.gearDown,
      surfaces,wheelsRotation:state.wheelRotation,time:state.time
    });
    state.parts?.group.rotation.set(-state.pitch,state.heading,-state.bank,"YXZ");
    state.parts?.group.position.set(0,0,0);
  }

  function sampleControls(dt){
    const throttleAxis=(keys.has("KeyW")?1:0)-(keys.has("KeyS")?1:0);
    state.throttleTarget=clamp(state.throttleTarget+throttleAxis*.45*dt,0,1);
    if(state.onGround&&state.engineRunning&&state.throttleTarget>.08)state.parkingBrake=false;
    if(state.mouseActive){
      state.targetRoll=clamp(state.mouseRoll+((keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0)),-1,1);
      state.targetPitch=clamp(state.mousePitch+((keys.has("ArrowUp")?1:0)-(keys.has("ArrowDown")?1:0)),-1,1);
    }else{
      state.targetRoll=clamp(state.yokeRoll+(keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0),-1,1);
      state.targetPitch=clamp(state.yokePitch+(keys.has("ArrowUp")?1:0)-(keys.has("ArrowDown")?1:0),-1,1);
    }
    state.targetYaw=(keys.has("ArrowRight")?1:0)-(keys.has("ArrowLeft")?1:0);
    state.pitchInput=approach(state.pitchInput,state.targetPitch,7.5,dt);
    state.rollInput=approach(state.rollInput,state.targetRoll,7.5,dt);
    state.yawInput=approach(state.yawInput,state.targetYaw,6.5,dt);
    const engineReady=state.batteryOn&&state.masterOn&&state.fuelValve&&state.magnetos>0;
    if(!engineReady)state.engineRunning=false;
    state.enginePower=approach(state.enginePower,state.engineRunning?state.throttleTarget*state.mixture:0,3.25,dt);
    state.throttle=state.throttleTarget;
    const targetRpm=state.engineRunning?700+state.enginePower*1850:0;
    state.rpm=approach(state.rpm,targetRpm,state.engineRunning?3.4:3.8,dt);
    sampleControls.lastUpdate=(sampleControls.lastUpdate||0)+dt;
  }

  function moveAircraft(dt){
    if(!state.parts)return;
    state.time+=dt;
    sampleControls(dt);
    updateFlightForces(dt);
    if(state.cameraMode==="chase"||state.cameraMode==="cockpit"){
      mapFollowAt+=dt;
      if(mapFollowAt>.033){
        mapFollowAt=0;
        const heading=degrees(state.heading);
        const ahead=state.cameraMode==="cockpit"?.00006:.00012;
        const targetLat=state.latitude+Math.cos(state.heading)*ahead;
        const targetLon=state.longitude+Math.sin(state.heading)*ahead/Math.max(.2,Math.cos(radians(state.latitude)));
        const bearing=heading+state.cameraLookYaw;
        const pitch=clamp((state.cameraMode==="cockpit"?74:58)+state.cameraLookPitch,42,82);
        const current=map.getCenter(),blend=.16;
        const lon=current.lng+(targetLon-current.lng)*blend;
        const lat=current.lat+(targetLat-current.lat)*blend;
        const currentBearing=map.getBearing();
        const bearingDelta=((bearing-currentBearing+540)%360)-180;
        const smoothBearing=currentBearing+clamp(bearingDelta*.18,-3.2,3.2);
        const zoom=Math.min(state.cameraZoom,map.getMaxZoom());
        if(Math.abs(lon-current.lng)>1e-7||Math.abs(lat-current.lat)>1e-7||
           Math.abs(bearingDelta)>.12||Math.abs(map.getZoom()-zoom)>.01||
           Math.abs(map.getPitch()-pitch)>.15){
          map.jumpTo({center:[lon,lat],zoom,bearing:smoothBearing,pitch});
        }
      }
    }
    if(state.time-lastUIUpdate>.08){lastUIUpdate=state.time;updateHUD();}
    if(state.time-miniMapUpdateAt>.12){miniMapUpdateAt=state.time;updateMapMarkers();}
  }

  function createLayer(){
    return {
      id:"flight-aircraft-3d",
      type:"custom",
      renderingMode:"3d",
      onAdd(_map,gl){
        state.scene=new THREE.Scene();
        state.camera=new THREE.Camera();
        state.renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,antialias:false});
        state.renderer.autoClear=false;
        state.renderer.setClearColor(0x000000,0);
        state.renderer.outputColorSpace=THREE.SRGBColorSpace;
        state.renderer.toneMapping=THREE.ACESFilmicToneMapping;
        state.renderer.toneMappingExposure=1.12;
        state.renderer.shadowMap.enabled=false;
        state.scene.add(new THREE.HemisphereLight(0xe5f5ff,0x48545a,1.55));
        const sun=new THREE.DirectionalLight(0xfff0d4,2.25);
        sun.position.set(-4,8,5);state.scene.add(sun);
        const rim=new THREE.DirectionalLight(0x8bc7e4,.75);
        rim.position.set(5,4,-6);state.scene.add(rim);
        state.parts=createAircraft(state.aircraftType);
        state.parts.group.name="Player aircraft";
        state.parts.group.traverse(object=>{if(object.isMesh)object.frustumCulled=false;});
        state.parts.group.visible=true;
        state.scene.add(state.parts.group);
        state.parts.group.rotation.set(0,state.heading,0);
        if(state.aircraftType==="cessna152")void buildAircraft("cessna152");
      },
      render(gl,matrixOrArgs){
        if(!state.renderer||!state.parts||map.getZoom()<4.6)return;
        let matrix=matrixOrArgs;
        if(matrixOrArgs?.defaultProjectionData?.mainMatrix)matrix=matrixOrArgs.defaultProjectionData.mainMatrix;
        if(matrixOrArgs?.modelViewProjectionMatrix)matrix=matrixOrArgs.modelViewProjectionMatrix;
        if(!matrix||matrix.length!==16)return;
        const mercator=maplibregl.MercatorCoordinate.fromLngLat(
          [state.longitude,state.latitude],state.altitude
        );
        const scale=mercator.meterInMercatorCoordinateUnits();
        modelTranslation.makeTranslation(mercator.x,mercator.y,mercator.z);
        modelRotation.makeRotationX(Math.PI/2);
        modelScale.makeScale(scale,scale,scale);
        modelOrigin.copy(modelTranslation).multiply(modelRotation).multiply(modelScale);
        state.camera.projectionMatrix.fromArray(matrix).multiply(modelOrigin);
        state.camera.projectionMatrixInverse.copy(state.camera.projectionMatrix).invert();
        state.camera.matrixWorld.identity();
        state.camera.matrixWorldInverse.identity();
        state.parts.group.visible=true;
        state.scene.updateMatrixWorld(true);
        state.renderer.resetState();
        state.renderer.render(state.scene,state.camera);
        state.renderer.resetState();
      },
      onRemove(){
        if(state.renderer){
          state.renderer.dispose();
          state.renderer=null;
        }
        state.scene=null;state.camera=null;state.parts=null;
      }
    };
  }

  function initAircraftPositionMarker(){
    if(aircraftPositionMarker)return;
    const element=document.createElement("div");
    element.className="aircraft-position-marker";
    element.setAttribute("aria-label","Aircraft position");
    element.textContent="✈";
    aircraftPositionMarker=new maplibregl.Marker({
      element,anchor:"center",rotationAlignment:"map"
    }).setLngLat([state.longitude,state.latitude]).addTo(map);
    aircraftPositionMarker.setRotation(degrees(state.heading));
  }

  function initMiniMap(){
    const container=$("miniMapWorld");
    if(!container||miniMapInstance)return;
    miniMapInstance=new maplibregl.Map({
      container:"miniMapWorld",
      style:{
        version:8,
        sources:{
          "mini-world-imagery":{
            type:"raster",
            tiles:["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
            tileSize:256,
            minzoom:0,
            maxzoom:18,
            attribution:'Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community'
          }
        },
        layers:[
          {id:"mini-world-background",type:"background",paint:{"background-color":"#102b3a"}},
          {id:"mini-world-imagery",type:"raster",source:"mini-world-imagery",paint:{"raster-fade-duration":0}}
        ]
      },
      center:[state.longitude,state.latitude],
      zoom:0.75,
      minZoom:0,
      maxZoom:18,
      pitch:0,
      bearing:0,
      renderWorldCopies:true,
      attributionControl:true,
      fadeDuration:0,
      pixelRatio:Math.min(window.devicePixelRatio||1,1.25),
      cooperativeGestures:false
    });
    miniMapInstance.addControl(new maplibregl.NavigationControl({
      showCompass:true,showZoom:true,visualizePitch:false
    }),"top-right");
    miniMapInstance.addControl(new maplibregl.FullscreenControl(),"top-right");
    miniMapInstance.addControl(new maplibregl.ScaleControl({maxWidth:85,unit:"metric"}),"bottom-left");
    miniMapInstance.on("load",()=>{
      try{miniMapInstance.setProjection({type:"globe"});}catch(_){}
      const element=document.createElement("div");
      element.className="mini-map-aircraft-marker";
      element.textContent="✈";
      miniMapMarker=new maplibregl.Marker({
        element,anchor:"center",rotationAlignment:"map"
      }).setLngLat([state.longitude,state.latitude]).addTo(miniMapInstance);
      miniMapMarker.setRotation(degrees(state.heading));
      miniMapInstance.resize();
      updateMiniMapReadout();
    });
  }

  function updateMiniMapReadout(){
    const node=$("miniMapCoordinates");
    if(node)node.textContent=state.latitude.toFixed(4)+"°, "+state.longitude.toFixed(4)+"°";
  }

  function updateMapMarkers(){
    const point=[state.longitude,state.latitude];
    const rotation=degrees(state.heading);
    if(aircraftPositionMarker){
      aircraftPositionMarker.setLngLat(point);
      aircraftPositionMarker.setRotation(rotation);
    }
    if(miniMapMarker){
      miniMapMarker.setLngLat(point);
      miniMapMarker.setRotation(rotation);
    }
    updateMiniMapReadout();
  }

  function drawMiniMap(){updateMapMarkers();}

  function centerMiniMapOnAircraft(){
    initMiniMap();
    if(!miniMapInstance)return;
    miniMapInstance.easeTo({
      center:[state.longitude,state.latitude],
      zoom:Math.max(6.2,miniMapInstance.getZoom()),
      bearing:0,pitch:0,duration:500
    });
  }

  function showWholeWorld(){
    initMiniMap();
    if(!miniMapInstance)return;
    miniMapInstance.easeTo({center:[0,20],zoom:0.75,bearing:0,pitch:0,duration:550});
  }

  function openDock(tab){
    $("searchPanel").hidden=true;
    $("gameDock").hidden=false;
    const active=tab||"aircraft";
    for(const name of ["aircraft","flight"]){
      const button=$("dock-"+name);
      const content=$(name+"Content");
      if(button)button.classList.toggle("active",name===active);
      if(content)content.hidden=name!==active;
    }
    if($("dockTitle"))$("dockTitle").textContent=active==="flight"?"FLIGHT SYSTEMS":"AIRCRAFT HANGAR";
  }
  function closeDock(){$("gameDock").hidden=true;}
  function toggleMiniMap(){
    const panel=$("miniMapPanel");
    panel.hidden=!panel.hidden;
    if(!panel.hidden){
      initMiniMap();
      requestAnimationFrame(()=>miniMapInstance?.resize());
      updateMapMarkers();
    }
  }

  function bindControls(){
    $("aircraftTab")?.addEventListener("click",()=>openDock("aircraft"));
    $("mapTab")?.addEventListener("click",()=>{
      closeDock();
      $("searchPanel").hidden=!$("searchPanel").hidden;
    });
    $("flightTab")?.addEventListener("click",()=>openDock("flight"));
    $("closeDock")?.addEventListener("click",closeDock);
    $("miniMapTab")?.addEventListener("click",toggleMiniMap);
    $("centerMiniMap")?.addEventListener("click",centerMiniMapOnAircraft);
    $("miniMapWorldButton")?.addEventListener("click",showWholeWorld);
    $("closeMiniMap")?.addEventListener("click",()=>{$("miniMapPanel").hidden=true;});
    $("closeMapPanel")?.addEventListener("click",()=>$("searchPanel").hidden=true);
    initMiniMap();
    initAircraftPositionMarker();
    $("centerAircraft")?.addEventListener("click",()=>{
      map.easeTo({center:[state.longitude,state.latitude],zoom:Math.max(15.5,map.getZoom()),pitch:58,bearing:degrees(state.heading),duration:700});
    });
    $("cameraSelect")?.addEventListener("change",event=>{
      state.cameraMode=event.target.value==="cockpit"?"cockpit":"chase";
      state.cameraLookYaw=0;state.cameraLookPitch=0;
      if($("cockpitView"))$("cockpitView").hidden=state.cameraMode!=="cockpit";
      document.body.classList.toggle("cockpit-active",state.cameraMode==="cockpit");
      if($("cockpitToggle"))$("cockpitToggle").classList.toggle("active",state.cameraMode==="cockpit");
      map.jumpTo({center:[state.longitude,state.latitude],zoom:state.cameraZoom,bearing:degrees(state.heading),pitch:state.cameraMode==="cockpit"?74:58});
      setStatus(state.cameraMode==="cockpit"?"Cockpit camera locked · drag the windscreen to look around.":"Chase camera locked to the aircraft.");
    });
    $("throttleSlider")?.addEventListener("input",event=>{
      state.throttleTarget=clamp(Number(event.target.value)/100,0,1);
      state.throttle=state.throttleTarget;
      updateHUD();
    });
    $("brakeToggle")?.addEventListener("click",()=>{
      state.parkingBrake=!state.parkingBrake;
      updateHUD();
      setStatus(state.parkingBrake?"Parking brake set.":"Parking brake released.");
    });
    $("gearToggle")?.addEventListener("click",()=>{
      if(!currentSpec().retractableGear){setStatus("This aircraft has fixed landing gear.");return;}
      if(state.onGround&&state.gearDown){setStatus("Take off before retracting the landing gear.");return;}
      state.gearDown=!state.gearDown;
      updateHUD();
    });
    $("flapToggle")?.addEventListener("click",()=>{
      state.flaps=state.flaps>.5?0:1;
      updateHUD();
    });
    $("engineToggle")?.addEventListener("click",toggleEngine);
    $("cockpitEngineToggle")?.addEventListener("click",toggleEngine);
    $("cockpitToggle")?.addEventListener("click",()=>{
      const cockpit=state.cameraMode!=="cockpit";
      state.cameraMode=cockpit?"cockpit":"chase";
      if($("cameraSelect"))$("cameraSelect").value=state.cameraMode;
      if($("cockpitView"))$("cockpitView").hidden=!cockpit;
      document.body.classList.toggle("cockpit-active",cockpit);
      $("cockpitToggle").classList.toggle("active",cockpit);
      state.cameraLookYaw=0;state.cameraLookPitch=0;
      map.jumpTo({center:[state.longitude,state.latitude],zoom:state.cameraZoom,bearing:degrees(state.heading),pitch:cockpit?74:58});
    });
    $("cockpitWindscreen")?.addEventListener("pointerdown",event=>{
      if(event.button!==0)return;
      state.lookPointer=event.pointerId;state.lookStart={x:event.clientX,y:event.clientY};
      $("cockpitWindscreen").setPointerCapture?.(event.pointerId);
    });
    $("cockpitWindscreen")?.addEventListener("pointermove",event=>{
      if(state.lookPointer!==event.pointerId)return;
      const dx=event.clientX-state.lookStart.x,dy=event.clientY-state.lookStart.y;
      state.lookStart={x:event.clientX,y:event.clientY};
      state.cameraLookYaw=clamp(state.cameraLookYaw+dx*.12,-42,42);
      state.cameraLookPitch=clamp(state.cameraLookPitch-dy*.08,-14,10);
    });
    const releaseLook=()=>{state.lookPointer=null;};
    $("cockpitWindscreen")?.addEventListener("pointerup",releaseLook);
    $("cockpitWindscreen")?.addEventListener("pointercancel",releaseLook);
    document.querySelectorAll("[data-cockpit-switch]").forEach(button=>button.addEventListener("click",()=>{
      const key=button.dataset.cockpitSwitch;
      if(!(key in state))return;
      if(key==="magnetos")state.magnetos=state.magnetos?0:2;
      else state[key]=!state[key];
      button.classList.toggle("active",Boolean(state[key]));
      button.setAttribute("aria-pressed",String(Boolean(state[key])));
      if(!state.batteryOn||!state.masterOn||!state.fuelValve||state.magnetos===0)state.engineRunning=false;
      updateHUD();
    }));
    $("starterButton")?.addEventListener("pointerdown",event=>{
      event.preventDefault();state.starter=true;
      state.batteryOn=true;state.masterOn=true;state.fuelValve=true;state.magnetos=2;
      state.engineRunning=true;
      setStatus("Starter engaged · engine is starting.");
      updateHUD();
    });
    const releaseStarter=()=>{state.starter=false;};
    $("starterButton")?.addEventListener("pointerup",releaseStarter);
    $("starterButton")?.addEventListener("pointerleave",releaseStarter);
    $("cockpitParkingBrake")?.addEventListener("click",()=>{
      state.parkingBrake=!state.parkingBrake;
      $("cockpitParkingBrake").classList.toggle("active",state.parkingBrake);
      $("cockpitParkingBrake").textContent=state.parkingBrake?"PARK BRAKE":"BRAKE RELEASED";
      updateHUD();
    });
    $("cockpitFlaps")?.addEventListener("click",()=>{
      state.flaps=state.flaps>.5?0:1;
      $("cockpitFlaps").classList.toggle("active",state.flaps>.5);
      $("cockpitFlaps").textContent=state.flaps>.5?"FLAPS 20°":"FLAPS UP";
      updateHUD();
    });
    const exitCockpit=()=>{
      state.cameraMode="chase";
      if($("cameraSelect"))$("cameraSelect").value="chase";
      if($("cockpitView"))$("cockpitView").hidden=true;
      document.body.classList.remove("cockpit-active");
      if($("cockpitToggle"))$("cockpitToggle").classList.remove("active");
    };
    $("cockpitChase")?.addEventListener("click",exitCockpit);
    $("cockpitClose")?.addEventListener("click",exitCockpit);
    $("doorButton")?.addEventListener("click",()=>{
      state.doorOpen=!state.doorOpen;
      $("doorButton").classList.toggle("active",state.doorOpen);
      $("doorButton").textContent=state.doorOpen?"DOOR OPEN":"DOOR CLOSED";
    });
    $("mixtureSlider")?.addEventListener("input",event=>{
      state.mixture=clamp(Number(event.target.value)/100,0,1);
      if($("mixtureReadout"))$("mixtureReadout").textContent=Math.round(state.mixture*100)+"%";
    });
    $("cockpitThrottle")?.addEventListener("input",event=>{
      state.throttleTarget=clamp(Number(event.target.value)/100,0,1);
      state.throttle=state.throttleTarget;updateHUD();
    });
    document.querySelectorAll("[data-yoke]").forEach(yoke=>{
      let pointer=null;
      yoke.addEventListener("pointerdown",event=>{
        pointer=event.pointerId;yoke.setPointerCapture?.(pointer);
      });
      yoke.addEventListener("pointermove",event=>{
        if(pointer!==event.pointerId)return;
        const rect=yoke.getBoundingClientRect();
        state.yokeRoll=clamp((event.clientX-(rect.left+rect.width/2))/(rect.width*.42),-1,1);
        state.yokePitch=clamp(-((event.clientY-(rect.top+rect.height/2))/(rect.height*.42)),-1,1);
        yoke.style.setProperty("--yoke-turn",(state.yokeRoll*65)+"deg");
        yoke.style.setProperty("--yoke-pitch",(state.yokePitch*8)+"px");
      });
      const release=()=>{pointer=null;state.yokeRoll=0;state.yokePitch=0;yoke.style.setProperty("--yoke-turn","0deg");yoke.style.setProperty("--yoke-pitch","0px");};
      yoke.addEventListener("pointerup",release);yoke.addEventListener("pointercancel",release);
    });
    document.addEventListener("keydown",event=>{
      const target=event.target;
      if(target&&["INPUT","SELECT","TEXTAREA","BUTTON"].includes(target.tagName))return;
      const code=event.code;
      if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(code))event.preventDefault();
      keys.add(code);
      if(code==="Space"){state.parkingBrake=true;updateHUD();}
      if(code==="KeyG"&&!event.repeat){
        if(!currentSpec().retractableGear)setStatus("This aircraft has fixed landing gear.");
        else if(state.onGround&&state.gearDown)setStatus("Take off before retracting the landing gear.");
        else state.gearDown=!state.gearDown;
      }
      if(code==="KeyF"&&!event.repeat)state.flaps=state.flaps>.5?0:1;
      if(code==="KeyI"&&!event.repeat)toggleEngine();
      updateHUD();
      if(code==="KeyF"||code==="KeyG")updateHUD();
    });
    document.addEventListener("keyup",event=>{
      keys.delete(event.code);
      if(event.code==="Space"){state.parkingBrake=false;updateHUD();}
    });
    window.addEventListener("blur",()=>{
      keys.clear();state.mouseActive=false;state.mousePitch=0;state.mouseRoll=0;
      state.targetPitch=0;state.targetRoll=0;state.targetYaw=0;state.yokePitch=0;state.yokeRoll=0;
    });
    map.dragRotate.disable();
    map.scrollZoom.disable();map.dragPan.disable();map.doubleClickZoom.disable();
    map.keyboard.disable();map.touchZoomRotate.disable();map.boxZoom.disable();
    state.cameraZoom=Math.min(18.1,map.getMaxZoom());
    const mapCanvas=map.getCanvas();
    mapCanvas.addEventListener("contextmenu",event=>event.preventDefault());
    mapCanvas.addEventListener("pointerdown",event=>{
      if(event.button!==2||state.cameraMode==="cockpit")return;
      state.mouseActive=true;
      mousePointerId=event.pointerId;
      mouseStart={x:event.clientX,y:event.clientY};
      state.mousePitch=0;state.mouseRoll=0;
      mapCanvas.setPointerCapture?.(event.pointerId);
    });
    mapCanvas.addEventListener("pointermove",event=>{
      if(!state.mouseActive||event.pointerId!==mousePointerId)return;
      const dx=event.clientX-mouseStart.x,dy=event.clientY-mouseStart.y;
      mouseStart={x:event.clientX,y:event.clientY};
      state.mouseRoll=clamp(state.mouseRoll+dx*.006,-1,1);
      state.mousePitch=clamp(state.mousePitch-dy*.006,-1,1);
    });
    const releaseMouse=()=>{
      state.mouseActive=false;mousePointerId=null;
      state.mousePitch=0;state.mouseRoll=0;
    };
    mapCanvas.addEventListener("pointerup",releaseMouse);
    mapCanvas.addEventListener("pointercancel",releaseMouse);
    mapCanvas.addEventListener("lostpointercapture",releaseMouse);
    window.addEventListener("resize",()=>miniMapInstance?.resize());
    if("ResizeObserver"in window){
      const observer=new ResizeObserver(()=>{if(!$("miniMapPanel").hidden)miniMapInstance?.resize();});
      observer.observe($("miniMapPanel"));
    }
  }

  function animationLoop(now){
    if(!isRunning)return;
    raf=requestAnimationFrame(animationLoop);
    const elapsed=Math.min(.05,Math.max(0,(now-lastFrame)/1000));
    lastFrame=now;
    accumulator+=elapsed;
    const fixedStep=1/60;
    while(accumulator>=fixedStep){
      moveAircraft(fixedStep);
      accumulator-=fixedStep;
    }
    map.triggerRepaint();
    // The independent minimap repaints itself; aircraft markers are refreshed on the fixed-step loop.
  }

  // The main map remains the existing MapLibre Earth. This layer draws the
  // aircraft into that same WebGL canvas and map depth buffer, at real
  // longitude/latitude and metre altitude coordinates.
  ensureAirportSurfaceLayers();
  const layer=createLayer();
  if(!map.getLayer(layer.id))map.addLayer(layer);
  state.layer=layer;
  state.groundAltitude=groundHeight();
  void loadNearbyAirportSurfaces(true);
  state.altitude=state.groundAltitude+(currentSpec().groundClearance||.25);
  bindControls();
  drawAircraftCards();
  updateHUD();
  isRunning=true;
  lastFrame=performance.now();
  raf=requestAnimationFrame(animationLoop);

  return {
    state,
    selectAircraft:buildAircraft,
    setCameraMode:mode=>{state.cameraMode=mode;},
    center:()=>map.easeTo({center:[state.longitude,state.latitude],zoom:Math.max(map.getZoom(),15.5),bearing:degrees(state.heading),pitch:58,duration:700}),
    stop:()=>{
      isRunning=false;
      cancelAnimationFrame(raf);
      if(miniMapInstance){miniMapInstance.remove();miniMapInstance=null;miniMapMarker=null;}
      if(aircraftPositionMarker){aircraftPositionMarker.remove();aircraftPositionMarker=null;}
      if(map.getLayer(layer.id))map.removeLayer(layer.id);
    }
  };
}
