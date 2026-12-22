import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";
import { createAircraft, createBackupCessna152, aircraftCatalog } from "./flight-aircraft.mjs";
import { loadCessna152 } from "./flight-cessna152.mjs";
import { computeAircraftForces, integrateAircraftState } from "./games/open-world/flight-physics.mjs";
import { getContactDatumOffset, solveLandingGearContact, sampleRunwayElevation, rotateLandingPoint, reconcileGroundDatum, resolveTerrainPenetration } from "./games/open-world/flight-ground.mjs";
import { createWorldFollowCameraOptions } from "./games/open-world/camera-rig.mjs";
import { createFlightEnvironment } from "./flight-sim-environment.mjs";
import { createFlightWeatherRenderer } from "./flight-sim-weather-renderer.mjs";
import { calculateAutopilotTargets } from "./flight-sim-avionics.mjs";
import { calculateStormEffects, calculateFogState, calculateSolarLighting, createFlightSkyEffects } from "./flight-sim-atmosphere.mjs";
import {
  parseOsmBuildingElements, parseOsmAirportElements, parseOsmServiceRoads,
  parseOsmWaterElements, createAirportVehicleFleet, stepAirportVehicles,
  shouldRetainTerrainSampleDuringProjectionHandoff
} from "./flight-sim-world-scenery.mjs";

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const radians=degrees=>degrees*Math.PI/180;
const degrees=radiansValue=>radiansValue*180/Math.PI;
const approach=(current,target,rate,dt)=>current+(target-current)*(1-Math.exp(-rate*dt));
const $=id=>document.getElementById(id);

const AIRCRAFT=[
  {id:"cessna152",name:"Cessna 152",role:"Two-seat trainer",detail:"Supplied 3D model · high wing · interactive cockpit"},
  {id:"boeing737",name:"Boeing 737-800",role:"Passenger jet",detail:"Twin-engine · swept wing · retractable landing gear"},
  {id:"airbusA320",name:"Airbus A320",role:"Passenger jet",detail:"Twin-engine · fly-by-wire · retractable landing gear"},
  {id:"airbusA380",name:"Airbus A380",role:"Superjumbo",detail:"Four engines · double deck · multi-bogie landing gear"},
  {id:"f16",name:"F-16 Flight Test",role:"Single-engine jet",detail:"Unarmed flight-test configuration · retractable gear · animated flight controls"}
];

export function installFlightSimulator(map,maplibregl){
  // Preserve the elevated centre supplied by the aircraft-follow loop.
  map.setCenterClampedToGround?.(false);
  const state={
    latitude:47.4438,longitude:-122.3088,altitude:130.6,groundAltitude:130,
    contactDatumOffset:0,cgHeight:1.08,cgAltitude:131.68,agl:1.08,contactPoints:[],wheelGroundAltitudes:[],gearCompression:[],gearStaticCompression:0,
    groundContact:false,groundContactForce:0,groundSpeed:0,airspeed:0,angleOfAttack:0,sideslip:0,runwaySurface:null,
    east:0,up:0,north:0,heading:radians(160),pitch:0,bank:0,
    yawRate:0,pitchRate:0,bankRate:0,
    throttle:0,throttleTarget:0,mixture:1,enginePower:0,engineRunning:false,
    batteryOn:false,masterOn:false,magnetos:0,fuelValve:true,starter:false,carbHeat:false,
    navLights:false,beaconLights:false,strobeLights:false,landingLights:false,doorOpen:false,
    parkingBrake:true,gearDown:true,flaps:0,onGround:true,stall:false,
    airspeed:0,rpm:0,verticalSpeed:0,fuelRemaining:100,wind:{x:0,y:0,z:0},turbulence:0,flightAssist:false,stallAssist:false,
    pitchInput:0,rollInput:0,yawInput:0,
    targetPitch:0,targetRoll:0,targetYaw:0,
    autopilot:{enabled:false,headingHold:false,altitudeHold:false,headingTargetDeg:160,altitudeTargetM:500},
    mousePitch:0,mouseRoll:0,mouseActive:false,
    time:0,lastTerrainSample:0,lastCameraUpdate:0,
    aircraftType:"cessna152",parts:null,layer:null,renderer:null,scene:null,camera:null,
    cameraMode:"chase",cameraZoom:20.5,cameraLookYaw:0,cameraLookPitch:0,
    cameraLookX:0,cameraLookY:0,cameraLookZ:-2,
    cameraAltitudeZoom:0,cameraTargetElevation:0,externalCameraRenderer:false,shadowMesh:null,
    customLayerRegistered:false,customLayerOnAdd:false,customLayerRenderInvocations:0,
    customLayerRendererReady:false,customLayerLastExitReason:"not-rendered",
    cameraOrbitBearing:0,cameraOrbitPitch:60,cameraMapBearing:0,cameraMapPitch:0,
    mapLayerRenderCount:0,renderedAircraftWorldScale:0,renderedAircraftWorldSpan:0,
    renderedAircraftNdc:null,
    weatherRenderer:null,weatherRendererReady:false,cloudExposure:0,weatherRenderDiagnostics:null,
    skyEffects:null,skyEffectsReady:false,hemisphereLight:null,sunLight:null,
    solarLighting:null,stormEffects:null,fogState:null,terrainTrap:0,
    lastAppliedFogAmount:-1,lastAppliedFogRange:-1,lastAppliedNightLighting:-1,
    worldBuildingCount:0,airportServiceRoadCount:0,airportVehicleCount:0,
    airportBuildingsLoaded:false,terrainSnowlineM:Infinity,terrainSnowCellCount:0,
    snowAccumulationM:0,airportVehicles:[],sceneryOptions:{buildingsEnabled:true},
    lastTerrainProjection:null,terrainProjectionGraceUntil:0,
    lastValidTerrainElevation:null,lastValidTerrainLocation:null,
    terrainZeroFallbackCount:0,terrainDiscontinuityFallbackCount:0,
    yokeRoll:0,yokePitch:0,lookPointer:null,lookStart:{x:0,y:0},wheelRotation:0
  };
  const environment = createFlightEnvironment({
    latitude: state.latitude, longitude: state.longitude, altitudeM: state.altitude
  });
  state.environment = environment.getCurrentEnvironment();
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
  let lastEnvironmentSync=0;
  let lastWeatherUpdateAt=0;
  let lastMapTriggerAt=0;
  let accumulator=0;
  let lastUIUpdate=0;
  let airportSurfaceLoading=false;
  let airportSurfaceAttemptAt=-Infinity;
  let airportSurfaceCentre=[state.latitude-1,state.longitude-1];
  let worldBuildingsCache={type:"FeatureCollection",features:[]};
  const nearbySceneryCache=new Map();
  let lastAirportVehicleUpdateAt=0;
  let lastTerrainSnowUpdateAt=0;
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
  function runwayElevationAtPosition(){
    const runway=state.runwaySurface;
    if(!runway)return NaN;
    const latScale=111320,lonScale=111320*Math.max(.12,Math.cos(radians(state.latitude)));
    const east=(state.longitude-runway.longitude)*lonScale;
    const north=(state.latitude-runway.latitude)*latScale;
    return sampleRunwayElevation(runway,east,north);
  }
  function groundHeightAt(lon,lat){
    const projection=map.getProjection?.()?.type||"mercator";
    const now=performance.now();
    if(projection!==state.lastTerrainProjection){
      state.lastTerrainProjection=projection;
      // MapLibre can briefly report a zero-height parent tile while swapping
      // DEM coverage between Globe and Mercator. Preserve the last valid
      // aircraft-area elevation for a short handoff window at the same place.
      state.terrainProjectionGraceUntil=now+4500;
    }
    try{
      const height=map.queryTerrainElevation([lon,lat],{exaggerated:true});
      if(Number.isFinite(height)){
        const previous=state.lastValidTerrainLocation;
        if(Number.isFinite(Number(state.lastValidTerrainElevation))&&previous){
          const north=(lat-previous.latitude)*111320;
          const east=(lon-previous.longitude)*111320*Math.max(.12,Math.cos(radians(lat)));
          const distanceMetres=Math.hypot(east,north);
          const retained=shouldRetainTerrainSampleDuringProjectionHandoff({
            sampledHeight:height,
            previousHeight:state.lastValidTerrainElevation,
            distanceMetres,
            now,
            graceUntil:state.terrainProjectionGraceUntil,
            discontinuityThresholdM:18
          });
          if(retained){
            if(height<=.01&&Number(state.lastValidTerrainElevation)>10)state.terrainZeroFallbackCount++;
            if(Math.abs(height-state.lastValidTerrainElevation)>18)state.terrainDiscontinuityFallbackCount++;
            return NaN;
          }
        }
        state.lastValidTerrainElevation=height;
        state.lastValidTerrainLocation={longitude:lon,latitude:lat};
        return height;
      }
    }catch(_){}
    return NaN;
  }
  function groundHeight(){
    // Match MapLibre's visible, exaggerated terrain first. Published runway
    // elevations are a fallback when the DEM tile is not ready; using raw
    // runway MSL against an exaggerated terrain mesh creates false wheel gaps.
    const terrainHeight=groundHeightAt(state.longitude,state.latitude);
    if(Number.isFinite(terrainHeight))return terrainHeight;
    const runwayHeight=runwayElevationAtPosition();
    return Number.isFinite(runwayHeight)?runwayHeight:state.groundAltitude;
  }
  function sampleWheelGroundHeights(contactPoints){
    const cosine=Math.max(.12,Math.cos(radians(state.latitude)));
    const latScale=111320,lonScale=111320*cosine;
    const runway=state.runwaySurface;
    const runwayEast=runway?(state.longitude-runway.longitude)*lonScale:0;
    const runwayNorth=runway?(state.latitude-runway.latitude)*latScale:0;
    return contactPoints.map(point=>{
      const offset=rotateLandingPoint(point,state.pitch,state.bank,state.heading);
      const wheelLat=state.latitude+offset.z/latScale;
      const wheelLon=state.longitude+offset.x/lonScale;
      // Query the exact terrain mesh under each tyre first. This includes
      // MapLibre terrain exaggeration and its local DEM flattening.
      const terrainHeight=groundHeightAt(wheelLon,wheelLat);
      if(Number.isFinite(terrainHeight))return terrainHeight;
      if(runway){
        const runwayHeight=sampleRunwayElevation(runway,runwayEast+offset.x,runwayNorth+offset.z);
        if(Number.isFinite(runwayHeight))return runwayHeight;
      }
      return state.groundAltitude;
    });
  }


  function ensureAirportVehicleIcons(){
    const definitions={
      baggage:{body:"#d4b46c",width:8,height:15},
      bus:{body:"#e4bf55",width:15,height:26},
      fuel:{body:"#d59a4e",width:13,height:24},
      tug:{body:"#c9d3d8",width:11,height:18},
      maintenance:{body:"#79a58e",width:12,height:21},
      follow_me:{body:"#e98a55",width:12,height:20}
    };
    for(const [kind,definition] of Object.entries(definitions)){
      const id="airport-vehicle-"+kind;
      if(map.hasImage?.(id))continue;
      const canvas=document.createElement("canvas");
      canvas.width=24;canvas.height=32;
      const ctx=canvas.getContext("2d");
      if(!ctx)continue;
      const x=(24-definition.width)/2,y=(32-definition.height)/2;
      ctx.fillStyle="#17232b";
      ctx.fillRect(x-1,y-1,definition.width+2,definition.height+2);
      ctx.fillStyle=definition.body;
      ctx.fillRect(x,y,definition.width,definition.height);
      ctx.fillStyle="#253944";
      ctx.fillRect(x+2,y+3,Math.max(3,definition.width-4),4);
      ctx.fillStyle="#e8f2f2";
      ctx.fillRect(x+2,y+4,Math.max(3,definition.width-4),2);
      ctx.fillStyle="#202c32";
      ctx.fillRect(x+1,y+definition.height-5,Math.max(3,definition.width-2),3);
      ctx.fillStyle="#f2df9e";
      ctx.fillRect(x+2,y+1,3,2);
      ctx.fillRect(x+definition.width-5,y+1,3,2);
      try{map.addImage(id,ctx.getImageData(0,0,24,32),{pixelRatio:2});}catch(_){}
    }
  }

  function ensureAirportSurfaceLayers(){
    if(!map.isStyleLoaded())return;
    ensureAirportVehicleIcons();
    if(!map.getSource("aerodrome-surfaces")){
      map.addSource("aerodrome-surfaces",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
      map.addLayer({
        id:"aerodrome-ground-surfaces",type:"fill",source:"aerodrome-surfaces",
        filter:["in",["get","kind"],["literal",["runway","taxiway","apron","helipad"]]],
        paint:{"fill-color":["case",
          ["==",["get","kind"],"runway"],"#30383d",
          ["==",["get","kind"],"taxiway"],"#444b50",
          ["==",["get","kind"],"helipad"],"#35584a",
          ["match",["get","surface"],"concrete","#777a79","cement","#777a79","grass","#526a43","gravel","#716d62","dirt","#786c56","asphalt","#55595b","#62676a"]],
          "fill-opacity":.98,
          "fill-outline-color":["match",["get","kind"],"runway","#b5b9b6","taxiway","#a2a69f","#4e5556"]}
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
        id:"aerodrome-taxiway-centreline",type:"line",source:"aerodrome-centres",
        filter:["==",["get","kind"],"taxiway"],
        paint:{"line-color":"#e7c85f","line-width":.75,"line-dasharray":[1.8,2.4],"line-opacity":.86}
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
        paint:{"fill-extrusion-color":["match",["get","kind"],
          "terminal","#aeb9bc","hangar","#687b88","tower","#bac3c5",
          "cargo","#818b8e","fire_station","#a35f4e","operations","#9b9c90","#899394"],
          "fill-extrusion-height":["get","height"],"fill-extrusion-base":["coalesce",["get","minHeight"],0],"fill-extrusion-opacity":.96}
      });
    }
    // Local OSM scenery sources are populated only when the aircraft enters
    // a new geographical chunk. GeoJSON is bounded before it reaches MapLibre.
    const ensureGeoJsonSource=(id,extra={})=>{
      if(!map.getSource(id))map.addSource(id,{type:"geojson",data:{type:"FeatureCollection",features:[]},...extra});
    };
    ensureGeoJsonSource("world-buildings",{buffer:0,tolerance:1.5,maxzoom:15});
    if(!map.getLayer("world-building-footprints")){
      map.addLayer({
        id:"world-building-footprints",type:"fill",source:"world-buildings",minzoom:9.5,maxzoom:11.7,
        paint:{
          "fill-color":["match",["get","kind"],
            "residential","#9c9b8d","apartments","#9eaaac","office","#8b9fae",
            "commercial","#9c9c91","retail","#a9a18b","industrial","#777f80",
            "hotel","#a89c9e","civic","#a6a79a","landmark","#b5a27f","#9c9b8d"],
          "fill-opacity":.72,"fill-outline-color":"#333e45"
        }
      });
    }
    if(!map.getLayer("world-building-extrusions")){
      map.addLayer({
        id:"world-building-extrusions",type:"fill-extrusion",source:"world-buildings",minzoom:11.6,
        paint:{
          "fill-extrusion-color":["case",
            ["==",["get","kind"],"industrial"],
              ["match",["get","colourVariant"],0,"#687980",1,"#7b8889",2,"#5f727b",3,"#808786",4,"#68757b","#6d7a7e"],
            ["==",["get","kind"],"office"],
              ["match",["get","colourVariant"],0,"#6f8da1",1,"#7898a9",2,"#748a9a",3,"#627f93",4,"#879eaa","#6e8999"],
            ["==",["get","kind"],"landmark"],
              ["match",["get","roofMaterial"],"metal","#8e9999","copper","#9d8068","tile","#a8765e","#b29a76"],
            ["match",["get","colourVariant"],0,"#a8a18e",1,"#9eabb1",2,"#b5a98e",3,"#9d9a87",4,"#ad9b9a","#969b9a"]],
          "fill-extrusion-height":["+",["get","height"],
            ["case",["in",["get","roofShape"],["literal",["gabled","hipped","pyramidal"]]],2,0]],
          "fill-extrusion-base":["get","minHeight"],
          "fill-extrusion-opacity":.94,
          "fill-extrusion-vertical-gradient":true
        }
      });
    }
    if(!map.getLayer("world-landmark-labels")){
      map.addLayer({
        id:"world-landmark-labels",type:"symbol",source:"world-buildings",minzoom:12.7,
        filter:["==",["get","kind"],"landmark"],
        layout:{
          "text-field":["coalesce",["get","name"],"LANDMARK"],
          "text-size":["interpolate",["linear"],["zoom"],12.7,8,17,12],
          "text-max-width":11,"text-offset":[0,.2],
          "text-font":["Open Sans Semibold","Arial Unicode MS Regular"],
          "text-allow-overlap":false
        },
        paint:{"text-color":"#f4dfae","text-halo-color":"#27333a","text-halo-width":1.3}
      });
    }
    ensureGeoJsonSource("world-water");
    if(!map.getLayer("world-water-polygons")){
      map.addLayer({
        id:"world-water-polygons",type:"fill",source:"world-water",minzoom:7,
        paint:{"fill-color":["match",["get","kind"],"lake","#4d8497","reservoir","#407e94","#528ba0"],
          "fill-opacity":.78,"fill-outline-color":"#82b4c4"}
      });
    }
    ensureGeoJsonSource("world-rivers");
    if(!map.getLayer("world-river-lines")){
      map.addLayer({
        id:"world-river-lines",type:"line",source:"world-rivers",minzoom:7,
        paint:{"line-color":"#65a4ba","line-width":["interpolate",["linear"],["zoom"],7,.6,13,2.2,17,4],
          "line-opacity":.8}
      });
    }
    ensureGeoJsonSource("world-coastlines");
    if(!map.getLayer("world-coastline-lines")){
      map.addLayer({
        id:"world-coastline-lines",type:"line",source:"world-coastlines",minzoom:5,
        paint:{"line-color":"#c5d4c0","line-width":["interpolate",["linear"],["zoom"],5,.55,10,1.3,15,2.3],
          "line-opacity":.86,"line-blur":.2}
      });
    }
    ensureGeoJsonSource("world-cliffs");
    if(!map.getLayer("world-cliff-lines")){
      map.addLayer({
        id:"world-cliff-lines",type:"line",source:"world-cliffs",minzoom:9,
        paint:{"line-color":"#a58d72","line-width":["interpolate",["linear"],["zoom"],9,.7,15,2],
          "line-dasharray":[1.2,1.3],"line-opacity":.82}
      });
    }
    ensureGeoJsonSource("world-beaches");
    if(!map.getLayer("world-beach-polygons")){
      map.addLayer({
        id:"world-beach-polygons",type:"fill",source:"world-beaches",minzoom:10,
        paint:{"fill-color":"#d9c69a","fill-opacity":.64,"fill-outline-color":"#c4b18a"}
      });
    }
    ensureGeoJsonSource("terrain-snow-cover");
    if(!map.getLayer("terrain-snow-cover-polygons")){
      map.addLayer({
        id:"terrain-snow-cover-polygons",type:"fill",source:"terrain-snow-cover",minzoom:3,
        paint:{"fill-color":["match",["get","kind"],"snow","#eff5f4","#eff5f4"],
          "fill-opacity":["interpolate",["linear"],["zoom"],3,.24,12,.48,17,.62],
          "fill-outline-color":"#d4e4e7"}
      });
    }
    ensureGeoJsonSource("aerodrome-stands");
    if(!map.getLayer("aerodrome-aircraft-stands")){
      map.addLayer({
        id:"aerodrome-aircraft-stands",type:"symbol",source:"aerodrome-stands",minzoom:14,
        layout:{"text-field":["coalesce",["get","ref"],"GATE"],"text-size":9,
          "text-font":["Open Sans Semibold","Arial Unicode MS Regular"],"text-allow-overlap":false},
        paint:{"text-color":"#f2d88c","text-halo-color":"#27343a","text-halo-width":1.1}
      });
    }
    ensureGeoJsonSource("aerodrome-thresholds");
    if(!map.getLayer("aerodrome-runway-thresholds")){
      map.addLayer({
        id:"aerodrome-runway-thresholds",type:"symbol",source:"aerodrome-thresholds",minzoom:13,
        layout:{"text-field":["coalesce",["get","ref"],"THR"],"text-size":10,
          "text-font":["Open Sans Semibold","Arial Unicode MS Regular"],"text-allow-overlap":false},
        paint:{"text-color":"#f6f4e8","text-halo-color":"#202a30","text-halo-width":1.3}
      });
    }
    ensureGeoJsonSource("aerodrome-holding-positions");
    if(!map.getLayer("aerodrome-holding-positions-points")){
      map.addLayer({
        id:"aerodrome-holding-positions-points",type:"circle",source:"aerodrome-holding-positions",minzoom:14,
        paint:{"circle-radius":3.5,"circle-color":"#f3d36f","circle-stroke-color":"#26343b","circle-stroke-width":1}
      });
    }
    ensureGeoJsonSource("aerodrome-jet-bridges");
    if(!map.getLayer("aerodrome-jet-bridge-lines")){
      map.addLayer({
        id:"aerodrome-jet-bridge-lines",type:"line",source:"aerodrome-jet-bridges",minzoom:14,
        paint:{"line-color":"#aebbc0","line-width":["interpolate",["linear"],["zoom"],14,1,19,3],"line-opacity":.95}
      });
    }
    ensureGeoJsonSource("airport-service-roads");
    if(!map.getLayer("airport-service-road-lines")){
      map.addLayer({
        id:"airport-service-road-lines",type:"line",source:"airport-service-roads",minzoom:14,
        paint:{"line-color":"#d4a96b","line-width":["interpolate",["linear"],["zoom"],14,.6,19,1.8],
          "line-dasharray":[2,2],"line-opacity":.72}
      });
    }
    ensureGeoJsonSource("airport-service-vehicles");
    if(!map.getLayer("airport-service-vehicle-points")){
      map.addLayer({
        id:"airport-service-vehicle-points",type:"circle",source:"airport-service-vehicles",minzoom:14,
        paint:{"circle-radius":["interpolate",["linear"],["zoom"],14,2.2,19,4.5],
          "circle-color":["match",["get","kind"],"bus","#f2d66e","fuel","#d69f52","tug","#d5dce0",
            "baggage","#d4b46c","maintenance","#8eb7a0","follow_me","#ef9a5e","#d4dce0"],
          "circle-stroke-color":"#1b2830","circle-stroke-width":1}
      });
    }
    if(!map.getLayer("airport-service-vehicle-labels")){
      map.addLayer({
        id:"airport-service-vehicle-labels",type:"symbol",source:"airport-service-vehicles",minzoom:16,
        layout:{"text-field":["get","label"],"text-size":8,"text-offset":[0,1.1],
          "text-font":["Open Sans Semibold","Arial Unicode MS Regular"],"text-allow-overlap":false},
        paint:{"text-color":"#f4e6bd","text-halo-color":"#27353b","text-halo-width":1}
      });
    }
    if(!map.getLayer("airport-service-vehicle-icons")){
      map.addLayer({
        id:"airport-service-vehicle-icons",type:"symbol",source:"airport-service-vehicles",minzoom:14,
        layout:{
          "icon-image":["match",["get","kind"],
            "baggage","airport-vehicle-baggage","bus","airport-vehicle-bus",
            "fuel","airport-vehicle-fuel","tug","airport-vehicle-tug",
            "maintenance","airport-vehicle-maintenance","follow_me","airport-vehicle-follow_me",
            "airport-vehicle-baggage"],
          "icon-size":["interpolate",["linear"],["zoom"],14,.58,19,.92],
          "icon-rotate":["get","bearing"],"icon-rotation-alignment":"map",
          "icon-allow-overlap":true,"icon-ignore-placement":true
        }
      });
    }

    // Night layers reuse the airport's real mapped runway, taxiway and building features.
    if(map.getSource("aerodrome-surfaces")&&!map.getLayer("aerodrome-night-runway-edge")){
      map.addLayer({
        id:"aerodrome-night-runway-edge",type:"line",source:"aerodrome-surfaces",
        filter:["==",["get","kind"],"runway"],
        paint:{"line-color":"#ffd58a","line-width":["interpolate",["linear"],["zoom"],10,.6,16,2.4],"line-blur":.8,"line-opacity":0}
      });
    }
    if(map.getSource("aerodrome-surfaces")&&!map.getLayer("aerodrome-night-taxiway-edge")){
      map.addLayer({
        id:"aerodrome-night-taxiway-edge",type:"line",source:"aerodrome-surfaces",
        filter:["==",["get","kind"],"taxiway"],
        paint:{"line-color":"#f3d18c","line-width":["interpolate",["linear"],["zoom"],12,.4,17,1.5],"line-blur":.45,"line-opacity":0}
      });
    }
    if(map.getSource("aerodrome-buildings")&&!map.getLayer("aerodrome-night-terminal-glow")){
      map.addLayer({
        id:"aerodrome-night-terminal-glow",type:"fill-extrusion",source:"aerodrome-buildings",
        filter:["in",["get","kind"],["literal",["terminal","hangar"]]],
        paint:{"fill-extrusion-color":"#e7b66e","fill-extrusion-height":["get","height"],"fill-extrusion-base":0,"fill-extrusion-opacity":0}
      });
    }
  }

  function setAirportNightLighting(amount){
    if(!map.isStyleLoaded())return;
    const level=clamp(Number(amount)||0,0,1);
    for(const id of ["aerodrome-night-runway-edge","aerodrome-night-taxiway-edge"]){
      if(map.getLayer(id))map.setPaintProperty(id,"line-opacity",level * (id.includes("runway") ? .88 : .48));
    }
    if(map.getLayer("aerodrome-night-terminal-glow")){
      map.setPaintProperty("aerodrome-night-terminal-glow","fill-extrusion-opacity",level*.28);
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

  function parseAirportSurfaceElements(elements,centreLat,centreLon,quality){
    const caps={saver:260,balanced:440,high:700};
    const maxFeatures=caps[quality]||caps.saver;
    const result=parseOsmAirportElements(elements,{
      centreLat,centreLon,radiusMetres:5200,maxFeatures
    });
    return {
      surfaces:result.surfaces.features,
      centres:result.centres.features,
      buildings:result.buildings.features,
      stands:result.stands.features,
      thresholds:result.thresholds.features,
      holding:result.holding.features,
      bridges:result.bridges.features
    };
  }

  function updateTerrainSnowCover(now=performance.now()){
    if(!map.isStyleLoaded()||!map.getSource("terrain-snow-cover"))return;
    if(now-lastTerrainSnowUpdateAt<30000)return;
    const delta=lastTerrainSnowUpdateAt?clamp((now-lastTerrainSnowUpdateAt)/1000,0,120):30;
    lastTerrainSnowUpdateAt=now;
    const world=state.environment||environment.getCurrentEnvironment();
    const temperature=Number.isFinite(Number(world.temperatureC))?Number(world.temperatureC):12;
    const snowing=world.precipitation==="snow"&&Number(world.weatherIntensity)>.04;
    if(snowing&&temperature<=1){
      state.snowAccumulationM=clamp(state.snowAccumulationM+delta*(Number(world.weatherIntensity)||0)*.000012,0,1.2);
    }else if(temperature>1){
      state.snowAccumulationM=Math.max(0,state.snowAccumulationM-delta*(temperature-1)*.0000015);
    }
    if(map.getZoom()<4.6){
      state.terrainSnowCellCount=0;
      state.terrainSnowlineM=Infinity;
      map.getSource("terrain-snow-cover")?.setData({type:"FeatureCollection",features:[]});
      return;
    }
    const season=String(world.season||"spring").toLowerCase();
    const seasonOffset=season==="winter"?-1050:season==="spring"?-350:season==="autumn"?-180:520;
    const latitudeFactor=Math.min(1200,Math.abs(state.latitude)*16);
    const snowline=clamp(3800-latitudeFactor-temperature*48+seasonOffset-state.snowAccumulationM*260,150,7000);
    state.terrainSnowlineM=snowline;
    const features=[];
    const spacing=850,half=310;
    const cosine=Math.max(.15,Math.cos(radians(state.latitude)));
    const latStep=spacing/111320;
    const lonStep=spacing/(111320*cosine);
    const latHalf=half/111320;
    const lonHalf=half/(111320*cosine);
    const seasonCoverage=season==="winter"?1:season==="spring"?.68:season==="autumn"?.48:.25;
    for(let row=-3;row<=3;row++){
      for(let col=-3;col<=3;col++){
        const latitude=clamp(state.latitude+row*latStep,-89.8,89.8);
        const longitude=((state.longitude+col*lonStep+540)%360)-180;
        let elevation=NaN;
        try{elevation=map.queryTerrainElevation([longitude,latitude],{exaggerated:false});}catch(_){}
        if(!Number.isFinite(elevation)||elevation<snowline)continue;
        const coverage=clamp(seasonCoverage*(.36+(elevation-snowline)/1800*.56+state.snowAccumulationM*.25),0,1);
        const noise=(Math.sin((row+31)*127.1+(col+19)*311.7)*43758.5453)%1;
        if(Math.abs(noise)>coverage)continue;
        const west=longitude-lonHalf,east=longitude+lonHalf;
        const south=latitude-latHalf,north=latitude+latHalf;
        features.push({
          type:"Feature",
          properties:{kind:"snow",elevationM:Math.round(elevation),snowlineM:Math.round(snowline)},
          geometry:{type:"Polygon",coordinates:[[[west,south],[east,south],[east,north],[west,north],[west,south]]]}
        });
      }
    }
    state.terrainSnowCellCount=features.length;
    map.getSource("terrain-snow-cover")?.setData({type:"FeatureCollection",features});
  }

  function applyNearbySceneryBundle(bundle,lat,lon,quality){
    const caps={saver:220,balanced:390,high:620};
    const surfaceCaps={saver:260,balanced:440,high:700};
    const vehicleCaps={saver:3,balanced:6,high:9};
    const buildingCap=caps[quality]||caps.saver;
    const surfaceCap=surfaceCaps[quality]||surfaceCaps.saver;
    const result=bundle.airport;
    const worldBuildings=bundle.buildings;
    const water=bundle.water;
    const serviceRoads=bundle.serviceRoads;
    worldBuildingsCache=worldBuildings;
    state.worldBuildingCount=worldBuildings.features.length;
    state.airportBuildingsLoaded=result.buildings.length>0;
    state.airportVehicles=createAirportVehicleFleet(serviceRoads,vehicleCaps[quality]||vehicleCaps.saver);
    state.airportServiceRoadCount=serviceRoads.features.length;
    state.airportVehicleCount=state.airportVehicles.length;
    map.getSource("aerodrome-surfaces")?.setData({
      type:"FeatureCollection",features:result.surfaces.slice(0,surfaceCap)
    });
    map.getSource("aerodrome-centres")?.setData({
      type:"FeatureCollection",features:result.centres.slice(0,surfaceCap)
    });
    map.getSource("aerodrome-buildings")?.setData({
      type:"FeatureCollection",features:result.buildings.slice(0,Math.max(32,Math.round(surfaceCap*.5)))
    });
    map.getSource("aerodrome-stands")?.setData({
      type:"FeatureCollection",features:result.stands.slice(0,surfaceCap)
    });
    map.getSource("aerodrome-thresholds")?.setData({
      type:"FeatureCollection",features:result.thresholds.slice(0,surfaceCap)
    });
    map.getSource("aerodrome-holding-positions")?.setData({
      type:"FeatureCollection",features:result.holding.slice(0,surfaceCap)
    });
    map.getSource("aerodrome-jet-bridges")?.setData({
      type:"FeatureCollection",features:result.bridges.slice(0,surfaceCap)
    });
    map.getSource("world-buildings")?.setData({
      type:"FeatureCollection",
      features:state.sceneryOptions.buildingsEnabled?worldBuildings.features.slice(0,buildingCap):[]
    });
    map.getSource("world-water")?.setData(water.water);
    map.getSource("world-rivers")?.setData(water.rivers);
    map.getSource("world-coastlines")?.setData(water.coastlines);
    map.getSource("world-cliffs")?.setData(water.cliffs);
    map.getSource("world-beaches")?.setData(water.beaches);
    map.getSource("airport-service-roads")?.setData(serviceRoads);
    map.getSource("airport-service-vehicles")?.setData(stepAirportVehicles(state.airportVehicles,0));
    airportSurfaceCentre=[lat,lon];
    lastAirportVehicleUpdateAt=performance.now();
    const visibleBuildings=state.sceneryOptions.buildingsEnabled
      ?Math.min(buildingCap,worldBuildings.features.length):0;
    if(result.surfaces.length||visibleBuildings){
      setStatus(
        "Nearby scenery loaded · "+visibleBuildings+" OSM buildings · "+
        result.surfaces.length+" airport surfaces · "+result.stands.length+" stands/gates · "+
        state.airportVehicleCount+" service vehicles."
      );
    }
  }

  async function loadNearbyAirportSurfaces(force=false){
    if(!map.isStyleLoaded()||airportSurfaceLoading)return;
    const lat=state.latitude,lon=state.longitude;
    const dy=(lat-airportSurfaceCentre[0])*111320;
    const dx=(lon-airportSurfaceCentre[1])*111320*Math.max(.12,Math.cos(radians(lat)));
    if(!force&&Math.hypot(dx,dy)<1800)return;
    if(!force&&state.time-airportSurfaceAttemptAt<20)return;
    airportSurfaceAttemptAt=state.time;
    const quality=document.querySelector('input[name="quality"]:checked')?.value||"saver";
    const chunkKey=Math.floor((lat+90)/.045)+":"+Math.floor((lon+180)/.045);
    if(!force&&nearbySceneryCache.has(chunkKey)){
      const cached=nearbySceneryCache.get(chunkKey);
      nearbySceneryCache.delete(chunkKey);
      nearbySceneryCache.set(chunkKey,cached);
      applyNearbySceneryBundle(cached,lat,lon,quality);
      return;
    }
    airportSurfaceLoading=true;
    const query='[out:json][timeout:20][maxsize:16000000];('+
      'way(around:5200,'+lat+','+lon+')["aeroway"~"^(runway|taxiway|apron|helipad|jet_bridge|service_road)$"];'+
      'way(around:5200,'+lat+','+lon+')["building"~"^(hangar|terminal|control_tower|industrial|warehouse|cargo|fire_station|service)$"];'+
      'way(around:2800,'+lat+','+lon+')["building"];'+
      'way(around:4800,'+lat+','+lon+')["natural"~"^(water|beach|coastline|cliff)$"];'+
      'way(around:4800,'+lat+','+lon+')["waterway"~"^(river|canal|stream|ditch)$"];'+
      'way(around:5200,'+lat+','+lon+')["highway"="service"]["service"~"^(airport|parking_aisle|airport_service)$"];'+
      'node(around:5200,'+lat+','+lon+')["aeroway"~"^(parking_position|aircraft_stand|gate|holding_position)$"];'+
      ');out body geom;';
    try{
      let response=null;
      for(const endpoint of ["https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter"]){
        try{
          response=await fetch(endpoint+"?data="+encodeURIComponent(query),{headers:{"Accept":"application/json"},cache:"force-cache"});
          if(response.ok)break;
        }catch(_){}
      }
      if(!response||!response.ok)throw new Error("OpenStreetMap aerodrome data unavailable.");
      const data=await response.json();
      const airport=parseAirportSurfaceElements(data.elements,lat,lon,"high");
      const buildingElements=(data.elements||[]).filter(element=>{
        const tags=element.tags||{};
        return tags.building&&!tags.aeroway&&tags.amenity!=="terminal";
      });
      const buildings=parseOsmBuildingElements(buildingElements,{
        centreLat:lat,centreLon:lon,radiusMetres:2800,maxFeatures:620
      });
      const water=parseOsmWaterElements(data.elements,{
        centreLat:lat,centreLon:lon,radiusMetres:4800
      });
      const serviceRoads=parseOsmServiceRoads(data.elements,{
        centreLat:lat,centreLon:lon,radiusMetres:5200,maxFeatures:48
      });
      const bundle={airport,buildings,water,serviceRoads};
      nearbySceneryCache.set(chunkKey,bundle);
      while(nearbySceneryCache.size>3){
        const oldest=nearbySceneryCache.keys().next().value;
        nearbySceneryCache.delete(oldest);
      }
      applyNearbySceneryBundle(bundle,lat,lon,quality);
    }catch(error){
      console.warn("Nearby airport surfaces could not be loaded.",error);
      if(force)setStatus("No detailed runway mapping is available here yet; satellite and 3D terrain remain on.");
    }finally{airportSurfaceLoading=false;}
  }

  async function buildAircraft(type){
    state.aircraftType=aircraftCatalog[type]?type:"cessna152";
    let nextParts,modelLoaded=true;
    if(state.aircraftType==="cessna152"){
      setStatus("Preparing Cessna 152 · loading the supplied GLB and checking its baked metre-scale transform…");
      try{nextParts=await loadCessna152();}
      catch(error){
        modelLoaded=false;
        console.warn("Primary and backup Cessna GLB/legacy model loading failed; using the built-in emergency aircraft.",error);
        nextParts=createBackupCessna152();
      }
    }else if(state.aircraftType==="airbusA380"){
      setStatus("Preparing Airbus A380 · loading the optimised supplied FBX model…");
      try{
        const {loadA380}=await import("./flight-a380.mjs");
        nextParts=await loadA380();
      }catch(error){
        modelLoaded=false;
        console.warn("The supplied A380 GLB could not be loaded; switching to the four-engine procedural fallback.",error);
        nextParts=createAircraft("airbusA380");
      }
    }else nextParts=createAircraft(state.aircraftType);
    if(state.parts?.group){
      state.scene?.remove(state.parts.group);
      state.parts.group.traverse(object=>{
        if(object.geometry)object.geometry.dispose();
        if(object.material){
          const materials=Array.isArray(object.material)?object.material:[object.material];
          for(const material of materials){
            if(material.map && !material.map.userData?.sharedFlightAssetTexture)material.map.dispose();
            material.dispose();
          }
        }
      });
    }
    state.parts=nextParts;
    state.parts.group.traverse(object=>{if(object.isMesh)object.frustumCulled=state.aircraftType==="airbusA380";});
    state.scene?.add(state.parts.group);
    state.parts.group.visible=true;
    const spec=currentSpec();
    state.contactPoints=Array.isArray(nextParts.contactPoints)&&nextParts.contactPoints.length?nextParts.contactPoints.map(point=>({...point})): [
      {x:-.82,y:.05,z:-.65,radius:.28},{x:.82,y:.05,z:-.65,radius:.28},{x:0,y:0,z:3.55,radius:.23}
    ];
    state.contactDatumOffset=getContactDatumOffset(state.contactPoints);
    state.wheelGroundAltitudes=[];state.lastTerrainSample=-Infinity;
    state.cgHeight=Number(spec.cgHeight)||1.08;
    state.gearCompression=[];state.gearStaticCompression=0;state.groundContact=true;
    state.parts.group.position.set(0,state.contactDatumOffset,0);state.parts.group.rotation.set(0,0,0);
    state.east=0;state.up=0;state.north=0;
    state.pitch=0;state.bank=0;state.heading=radians(160);
    state.pitchRate=0;state.bankRate=0;state.yawRate=0;
    state.cameraLookYaw=0;state.cameraLookPitch=0;
    state.throttle=0;state.throttleTarget=0;state.mixture=1;state.enginePower=0;
    state.engineRunning=false;state.batteryOn=false;state.masterOn=false;state.magnetos=0;
    state.fuelValve=true;state.starter=false;state.navLights=false;state.beaconLights=false;
    state.strobeLights=false;state.landingLights=false;state.doorOpen=false;
    state.parkingBrake=true;state.gearDown=true;state.flaps=0;state.onGround=true;
    state.altitude=state.groundAltitude;state.cgAltitude=state.altitude+state.cgHeight;state.agl=state.cgHeight;
    state.stall=false;state.airspeed=0;state.verticalSpeed=0;state.rpm=0;state.fuelRemaining=100;
    state.autopilot={enabled:false,headingHold:false,altitudeHold:false,headingTargetDeg:160,altitudeTargetM:500};
    state.parts.update(0,{enginePower:0,engineRunning:false,surfaces:{}});
    drawAircraftCards();updateHUD();
    const readyMessage=state.aircraftType==="airbusA380"
      ?(modelLoaded?"Airbus A380 supplied FBX model loaded · W/S throttle, A/D bank, ↑/↓ pitch, ←/→ rudder.":"A380 procedural fallback active · supplied model could not be loaded.")
      :state.aircraftType==="cessna152"
       ?(modelLoaded?`Cessna 152 ${nextParts.modelSource || "3D"} model loaded · press I to start; W/S throttle, A/D bank, ↑/↓ pitch and ←/→ rudder.`:"Emergency procedural Cessna 152 active · both supplied GLB paths and the legacy model failed to load.")
       :`${currentSpec().name} ready · W/S throttle, A/D bank, ↑/↓ pitch and ←/→ rudder.`;
    setStatus(readyMessage);
    map.triggerRepaint();
  }
  function aircraftPreviewSvg(id){
    const cessna=id==="cessna152",a380=id==="airbusA380",f16=id==="f16";
    const body=cessna
      ? '<path d="M148 8 C153 8 156 16 158 31 L163 91 L155 104 L145 104 L137 91 L142 31 C144 16 145 8 148 8Z"/><path d="M18 49 L124 42 L140 39 L145 45 L141 59 L124 57 L18 56Z"/><path d="M278 49 L172 42 L156 39 L151 45 L155 59 L172 57 L278 56Z"/><path d="M126 88 L145 83 L151 83 L170 88 L174 95 L151 92 L128 95Z"/>'
      :a380
       ? '<path d="M148 3 C154 3 158 18 160 39 L169 91 L160 107 L136 107 L127 91 L136 39 C138 18 142 3 148 3Z"/><path d="M145 40 L13 69 L9 81 L20 88 L142 62 L154 62 L276 88 L287 81 L283 69 L155 40Z"/><path d="M136 89 L78 103 L73 109 L86 112 L147 101 L153 101 L214 112 L227 109 L222 103 L160 89Z"/>'
       :f16
        ? '<path d="M148 5 L155 19 L158 62 L154 98 L142 98 L138 62 L141 19Z"/><path d="M144 44 L112 64 L75 85 L82 91 L143 75 L153 75 L214 91 L221 85 L184 64 L152 44Z"/><path d="M142 82 L119 105 L124 110 L147 99 L153 99 L176 110 L181 105 L158 82Z"/>'
        : '<path d="M148 5 C154 5 158 19 160 39 L170 87 L162 101 L134 101 L126 87 L136 39 C138 19 142 5 148 5Z"/><path d="M145 43 L23 76 L16 84 L25 90 L143 63 L153 63 L271 90 L280 84 L273 76 L155 43Z"/><path d="M137 80 L87 99 L83 105 L91 109 L147 94 L153 94 L209 109 L217 105 L213 99 L159 80Z"/>';
    const engines=a380
      ?'<g fill="#53646b" stroke="#d4e3e9" stroke-width="1"><ellipse cx="91" cy="65" rx="5" ry="9"/><ellipse cx="119" cy="61" rx="5" ry="9"/><ellipse cx="177" cy="61" rx="5" ry="9"/><ellipse cx="205" cy="65" rx="5" ry="9"/></g>'
      :f16?'<ellipse cx="148" cy="94" rx="5" ry="8" fill="#53646b" stroke="#d4e3e9"/>':'';
    const windows=a380
      ?'<g fill="#65d6eb" opacity=".8"><path d="M145 18 L151 18 L151 42 L145 42Z"/><path d="M145 46 L151 46 L151 83 L145 83Z"/></g>'
      :'';
    const title=cessna?"Cessna 152 top view":a380?"Airbus A380 top view":f16?"F-16 Flight Test top view":"Twin-engine jet top view";
    return '<svg viewBox="0 0 296 116" role="img" aria-label="'+title+'" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="aircraft-metal" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#f3f7f8"/><stop offset=".48" stop-color="#91aebd"/><stop offset="1" stop-color="#344d5b"/></linearGradient></defs><g fill="url(#aircraft-metal)" stroke="#d4e3e9" stroke-width="1.4" stroke-linejoin="round">'+body+'</g><g fill="#65d6eb" opacity=".9"><path d="M144 21 L152 21 L151 38 L145 38Z"/><path d="M136 53 L94 62 L81 65 L87 68 L138 60Z"/><path d="M160 53 L202 62 L215 65 L209 68 L158 60Z"/></g>'+windows+engines+'<path d="M148 8 L148 104" stroke="#193442" stroke-width="1.2" opacity=".7"/></svg>';
  }
  function drawAircraftCards(){
    const root=$("aircraftCards");
    if(!root)return;
    root.innerHTML=AIRCRAFT.map(plane=>{
      const active=plane.id===state.aircraftType;
      return '<button type="button" class="aircraft-card'+(active?' active':'')+'" data-aircraft="'+plane.id+'" aria-pressed="'+active+'">'+
        '<span class="aircraft-preview">'+aircraftPreviewSvg(plane.id)+'</span>'+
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

  function getAirspeed(){return Number(state.airspeed)||0;}
  function getGroundSpeed(){return Math.hypot(state.east,state.north);}

  function updateHUD(){
    const speed=getAirspeed();
    const agl=Math.max(0,state.cgAltitude-state.groundAltitude);
    const msl=Math.max(0,state.cgAltitude);
    if($("airspeedReadout"))$("airspeedReadout").textContent=Math.round(speed*1.943844);
    if($("altitudeReadout"))$("altitudeReadout").textContent=Math.round(agl);
    if($("altitudeMslReadout"))$("altitudeMslReadout").textContent=Math.round(msl);
    if($("groundSpeedReadout"))$("groundSpeedReadout").textContent=Math.round((state.groundSpeed||0)*1.943844);
    if($("angleOfAttackReadout"))$("angleOfAttackReadout").textContent=(state.angleOfAttack*180/Math.PI).toFixed(1);
    if($("headingReadout"))$("headingReadout").textContent=String(Math.round((degrees(state.heading)+360)%360)).padStart(3,"0")+"°";
    if($("cockpitAirspeed"))$("cockpitAirspeed").textContent=String(Math.round(speed*1.943844));
    if($("cockpitAltitude"))$("cockpitAltitude").textContent=String(Math.round(agl));
    if($("cockpitAltitudeMsl"))$("cockpitAltitudeMsl").textContent=String(Math.round(msl));
    if($("cockpitGroundSpeed"))$("cockpitGroundSpeed").textContent=String(Math.round((state.groundSpeed||0)*1.943844));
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
    const spec=currentSpec(),mass=spec.mass;
    const rawContacts=state.contactPoints.length?state.contactPoints:(state.parts?.contactPoints||[]);
    // Retracted aircraft have no tyre-ground contacts. Keeping the gear-down
    // points active made airborne retractable aircraft continue to collide
    // with the runway and could hold the aircraft above the terrain.
    const contactAvailable=!spec.retractableGear||state.gearDown;
    const contactPoints=contactAvailable
      ?rawContacts.map(point=>({...point,y:point.y+state.contactDatumOffset})):[];
    const terrainSampleInterval=state.onGround?.05:.10;
    if(state.lastTerrainSample<state.time-terrainSampleInterval){
      const sampled=groundHeight();
      if(Number.isFinite(sampled)){
        // Reconcile the aircraft datum with the exact DEM height used by
        // per-wheel contact sampling. Airborne altitude remains absolute.
        const rebased=reconcileGroundDatum(state.altitude,state.groundAltitude,sampled,state.onGround);
        state.altitude=rebased.altitude;
        state.groundAltitude=rebased.groundAltitude;
      }
      state.wheelGroundAltitudes=sampleWheelGroundHeights(contactPoints);
      state.lastTerrainSample=state.time;
      void loadNearbyAirportSurfaces(false);
    }
    axes();
    const groundAltitudes=state.wheelGroundAltitudes.length===contactPoints.length?state.wheelGroundAltitudes:null;
    const base=state.wind||{x:0,y:0,z:0};
    const baseTurbulence=clamp(Number(state.turbulence)||0,0,1);
    const stormTurbulence=clamp(Number(state.stormEffects?.turbulence)||0,0,.82);
    const turbulence=clamp(baseTurbulence+stormTurbulence,0,1);
    const gust=state.stormEffects?.gust||{x:0,y:0,z:0};
    const wind={
      x:base.x+Math.sin(state.time*7.3)*turbulence*2.4+(Number(gust.x)||0),
      y:base.y+Math.cos(state.time*9.1)*turbulence*1.1+(Number(gust.y)||0),
      z:base.z+Math.cos(state.time*5.7)*turbulence*2+(Number(gust.z)||0)
    };
    const velocity={x:state.east,y:state.up,z:state.north};
    const config={stallSpeed:spec.stallSpeed,criticalAoA:spec.criticalAoA,stallDropRate:spec.stallDropRate,wingArea:spec.wingArea,aspectRatio:spec.aspectRatio,cl0:spec.cl0,clSlope:spec.clSlope,clMax:spec.clMax,maxThrust:spec.maxThrust,cd0:spec.cd0,propeller:spec.propeller,pitchAcceleration:spec.pitchAcceleration,rollAcceleration:spec.rollAcceleration,yawAcceleration:spec.yawAcceleration,halfX:spec.inertia[0],halfY:spec.inertia[1],halfZ:spec.inertia[2]};
    const afterburner=state.aircraftType==="f16"&&state.engineRunning&&state.enginePower>=.9;
    const aeroEstimate=computeAircraftForces({
      position:{x:0,y:Math.max(0,state.altitude+state.cgHeight),z:0},
      velocity,forward:{x:forward.x,y:forward.y,z:forward.z},
      right:{x:right.x,y:right.y,z:right.z},up:{x:up.x,y:up.y,z:up.z},
      mass,throttle:state.engineRunning?state.enginePower:0,afterburner,
      pitchInput:state.pitchInput,rollInput:state.rollInput,yawInput:state.yawInput,
      flaps:state.flaps,wind,onGround:state.onGround,
      heightAGL:Math.max(0,state.altitude+state.cgHeight-state.groundAltitude),config
    });
    const supportLoad=Math.max(0,mass*9.80665-aeroEstimate.force.y);
    const gearConfig={springRate:spec.landingGearSpringRate,damperRate:spec.landingGearDamperRate,maxCompression:spec.landingGearMaxCompression};
    const ground=solveLandingGearContact({contactPoints,groundAltitudes,mass,altitude:state.altitude,groundAltitude:state.groundAltitude,pitch:state.pitch,bank:state.bank,heading:state.heading,pitchRate:state.pitchRate,bankRate:state.bankRate,verticalSpeed:state.up,velocity,dt,parkingBrake:state.parkingBrake,steering:state.yawInput,wheelbase:spec.length*.43,maxSteeringAngle:spec.maxSteeringAngle,steeringAuthority:spec.steeringAuthority,cgZ:Number(state.parts?.contactCGZ)||0,supportLoad,...gearConfig});
    const previousGround=state.onGround;
    const integrated=integrateAircraftState({velocity,pitch:state.pitch,bank:state.bank,heading:state.heading,pitchRate:state.pitchRate,bankRate:state.bankRate,yawRate:state.yawRate},{
      position:{x:0,y:Math.max(0,state.altitude+state.cgHeight),z:0},mass,throttle:state.engineRunning?state.enginePower:0,afterburner,
      pitchInput:state.pitchInput,rollInput:state.rollInput,yawInput:state.yawInput,flaps:state.flaps,wind,onGround:ground.onGround,
      heightAGL:Math.max(0,state.altitude+state.cgHeight-state.groundAltitude),config,groundForce:ground.groundForce,groundMoments:ground.moments
    },dt);
    const next=integrated.state,result=integrated.forces;
    state.east=next.velocity.x;state.up=next.velocity.y;state.north=next.velocity.z;
    state.pitch=next.pitch;state.bank=next.bank;state.heading=next.heading;
    state.pitchRate=next.pitchRate;state.bankRate=next.bankRate;state.yawRate=next.yawRate;
    state.altitude+=state.up*dt;state.latitude+=state.north*dt/111320;
    const cosine=Math.max(.12,Math.cos(radians(state.latitude)));
    state.longitude+=state.east*dt/(111320*cosine);state.longitude=((state.longitude+180)%360+360)%360-180;
    const afterSupport=Math.max(0,mass*9.80665-(result?.force.y||0));
    let afterGround=solveLandingGearContact({contactPoints,groundAltitudes,mass,altitude:state.altitude,groundAltitude:state.groundAltitude,pitch:state.pitch,bank:state.bank,heading:state.heading,pitchRate:state.pitchRate,bankRate:state.bankRate,verticalSpeed:state.up,velocity:{x:state.east,y:state.up,z:state.north},dt,parkingBrake:state.parkingBrake,steering:state.yawInput,wheelbase:spec.length*.43,maxSteeringAngle:spec.maxSteeringAngle,steeringAuthority:spec.steeringAuthority,cgZ:Number(state.parts?.contactCGZ)||0,supportLoad:afterSupport,...gearConfig});
    // A fast aircraft can cross several metres between DEM samples. If a
    // wheel is already below the latest real terrain sample while near the
    // surface, recover only the penetration amount and remove downward speed.
    const nearTerrain=state.altitude-state.groundAltitude<Math.max(18,spec.cgHeight*2.5);
    if(nearTerrain&&afterGround.minGap<-.35){
      const recovery=resolveTerrainPenetration({
        altitude:state.altitude,groundAltitude:state.groundAltitude,
        contactPoints,groundAltitudes,pitch:state.pitch,bank:state.bank,heading:state.heading
      });
      if(recovery.corrected){
        state.altitude=recovery.altitude;
        if(state.up<0)state.up=0;
        state.terrainPenetrationRecoveryCount=(state.terrainPenetrationRecoveryCount||0)+1;
        afterGround=solveLandingGearContact({contactPoints,groundAltitudes,mass,altitude:state.altitude,groundAltitude:state.groundAltitude,pitch:state.pitch,bank:state.bank,heading:state.heading,pitchRate:state.pitchRate,bankRate:state.bankRate,verticalSpeed:state.up,velocity:{x:state.east,y:state.up,z:state.north},dt,parkingBrake:state.parkingBrake,steering:state.yawInput,wheelbase:spec.length*.43,maxSteeringAngle:spec.maxSteeringAngle,steeringAuthority:spec.steeringAuthority,cgZ:Number(state.parts?.contactCGZ)||0,supportLoad:afterSupport,...gearConfig});
      }
    }
    state.cgAltitude=state.altitude+state.cgHeight;
    state.agl=Math.max(0,state.cgAltitude-state.groundAltitude);
    state.onGround=afterGround.onGround;state.groundContact=afterGround.onGround;state.groundContactForce=afterGround.normalForce;
    state.minGearGap=afterGround.minGap;state.wheelContactCount=afterGround.contactCount;
    state.wheelGaps=afterGround.gaps;state.wheelLoads=afterGround.loads;
    state.gearCompression=afterGround.compression;state.gearStaticCompression=afterGround.staticCompression;
    state.airspeed=result?.airspeed||0;state.groundSpeed=getGroundSpeed();
    state.angleOfAttack=result?.angleOfAttack||0;state.sideslip=result?.sideslip||0;state.stall=Boolean(result?.stalled||result?.stallWarning);state.verticalSpeed=state.up;
    if(state.stallAssist&&result?.stalled){state.pitchInput=Math.min(state.pitchInput,-.2);state.rollInput*=.94;}
    if(!previousGround&&state.onGround)setStatus("Touchdown · landing gear absorbed the contact; reduce throttle and brake smoothly.");
    else if(previousGround&&!state.onGround)setStatus("Liftoff · tyre contact unloaded as aerodynamic lift exceeded the supported weight.");
    const surfaces={roll:state.rollInput,pitch:state.pitchInput,yaw:state.yawInput,steering:state.onGround?state.yawInput:0,flaps:state.flaps};
    state.wheelRotation+=state.groundSpeed*dt/.35;
    state.parts?.update(dt,{enginePower:state.enginePower,engineRunning:state.engineRunning,afterburner,rpm:state.rpm,magnetos:state.magnetos>0,fuelValve:state.fuelValve,doorOpen:state.doorOpen,navLights:state.navLights,beaconLights:state.beaconLights,strobeLights:state.strobeLights,landingLights:state.landingLights,gearDown:state.gearDown,surfaces,wheelsRotation:state.wheelRotation,time:state.time,groundSpeed:state.groundSpeed,gearCompression:state.gearCompression,gearStaticCompression:state.gearStaticCompression});
    state.parts?.group.rotation.set(-state.pitch,state.heading,-state.bank,"YXZ");
    state.parts?.group.position.set(0,state.contactDatumOffset,0);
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
    // The game autopilot controls only heading/altitude axes selected by the
    // player. It does not operate on the ground and never controls throttle,
    // gear, flaps or landing; pilot inputs remain available when it is off.
    const autopilotTargets=calculateAutopilotTargets(state,state.autopilot);
    if(autopilotTargets.active){
      if(autopilotTargets.targetRoll!==null)state.targetRoll=autopilotTargets.targetRoll;
      if(autopilotTargets.targetPitch!==null)state.targetPitch=autopilotTargets.targetPitch;
      state.targetYaw=0;
    }
    if(state.flightAssist){
      // Keep keyboard and yoke deflections proportional rather than allowing
      // a full key press to command an abrupt trainer-aircraft manoeuvre.
      state.targetRoll=clamp(state.targetRoll,-.55,.55);
      state.targetPitch=clamp(state.targetPitch,-.4,.4);
      // A released roll input commands a gentle return to wings-level.
      if(Math.abs(state.targetRoll)<.035){
        state.targetRoll=clamp(-Math.sin(state.bank)*1.15,-.32,.32);
      }
    }
    state.pitchInput=approach(state.pitchInput,state.targetPitch,7.5,dt);
    state.rollInput=approach(state.rollInput,state.targetRoll,7.5,dt);
    state.yawInput=approach(state.yawInput,state.targetYaw,6.5,dt);
    const engineReady=state.batteryOn&&state.masterOn&&state.fuelValve&&state.magnetos>0;
    if(!engineReady)state.engineRunning=false;
    if(state.engineRunning){state.fuelRemaining=Math.max(0,(state.fuelRemaining??100)-dt*(.004+state.enginePower*.018));if(state.fuelRemaining<=0){state.engineRunning=false;setStatus("Fuel exhausted · engine stopped.");}}
    state.enginePower=approach(state.enginePower,state.engineRunning?state.throttleTarget*state.mixture:0,3.25,dt);
    state.throttle=state.throttleTarget;
    const targetRpm=state.engineRunning?700+state.enginePower*1850:0;
    state.rpm=approach(state.rpm,targetRpm,state.engineRunning?3.4:3.8,dt);
    sampleControls.lastUpdate=(sampleControls.lastUpdate||0)+dt;
  }

  function updateWorldCamera(force=false){
    if(state.cameraMode==="map")return;
    const profiles={
      chase:{bearing:0,pitch:68,zoom:0},
      close:{bearing:0,pitch:70,zoom:.1},
      far:{bearing:0,pitch:62,zoom:-1.1},
      leftWing:{bearing:-70,pitch:68,zoom:0},
      rightWing:{bearing:70,pitch:68,zoom:0},
      tail:{bearing:180,pitch:66,zoom:0},
      nose:{bearing:0,pitch:66,zoom:0},
      overhead:{bearing:0,pitch:0,zoom:.1},
      orbit:{bearing:Number(state.cameraOrbitBearing)||0,pitch:clamp(Number(state.cameraOrbitPitch)||60,5,82),zoom:0},
      free:{bearing:Number(state.cameraOrbitBearing)||0,pitch:clamp(Number(state.cameraOrbitPitch)||60,5,82),zoom:0},
      cockpit:{bearing:0,pitch:22,zoom:0}
    };
    const profile=profiles[state.cameraMode]||profiles.chase;
    const bearing=degrees(state.heading)+profile.bearing+clamp(Number(state.cameraLookX)||0,-180,180);
    const pitch=clamp(profile.pitch+clamp(Number(state.cameraLookY)||0,-68,20),0,map.getMaxPitch());
    const current=map.getCenter();
    const targetLat=state.latitude,targetLon=state.longitude;
    const cameraAGL=Math.max(0,state.altitude-state.groundAltitude);
    state.cameraAltitudeZoom=0;
    const zoom=clamp(state.cameraZoom+profile.zoom+clamp(Number(state.cameraLookZ)||0,-10,3),8.5,map.getMaxZoom());
    const sampledGroundElevation=groundHeightAt(targetLon,targetLat);
    const cameraGroundElevation=Number.isFinite(sampledGroundElevation)?sampledGroundElevation:0;
    const cameraOptions=createWorldFollowCameraOptions({
      longitude:targetLon,latitude:targetLat,groundElevation:cameraGroundElevation,
      aircraftAGL:cameraAGL,zoom,bearing,pitch
    });
    const bearingDelta=((bearing-map.getBearing()+540)%360)-180;
    const elevationDelta=Number.isFinite(state.cameraTargetElevation)
      ?Math.abs(state.cameraTargetElevation-cameraOptions.elevation):Infinity;
    const centreDeltaMetres=Math.hypot(
      (targetLon-current.lng)*111320*Math.max(.12,Math.cos(radians(targetLat))),
      (targetLat-current.lat)*111320
    );
    if(force||centreDeltaMetres>.55||Math.abs(bearingDelta)>.3||
       Math.abs(map.getZoom()-zoom)>.025||Math.abs(map.getPitch()-pitch)>.3||
       elevationDelta>.35){
      map.jumpTo(cameraOptions);
    }
    state.cameraMapBearing=bearing;
    state.cameraTargetElevation=cameraOptions.elevation;
    state.cameraMapPitch=map.getPitch();
    state.cameraMapMaxPitch=map.getMaxPitch();
    state.cameraMapZoom=map.getZoom();
    state.renderedCameraMode=state.cameraMode;
  }

  function moveAircraft(dt){
    if(!state.parts)return;
    state.time+=dt;
    sampleControls(dt);
    updateFlightForces(dt);
    if(state.cameraMode!=="map"){
      mapFollowAt+=dt;
      if(mapFollowAt>.05){
        mapFollowAt=0;
        updateWorldCamera();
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
        state.customLayerOnAdd=true;
        state.scene=new THREE.Scene();
        state.camera=new THREE.Camera();
        state.renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,antialias:false});
        state.customLayerRendererReady=Boolean(state.renderer);
        state.renderer.autoClear=false;
        state.renderer.setClearColor(0x000000,0);
        state.renderer.outputColorSpace=THREE.SRGBColorSpace;
        state.renderer.toneMapping=THREE.ACESFilmicToneMapping;
        state.renderer.toneMappingExposure=1.12;
        state.renderer.shadowMap.enabled=false;
        state.hemisphereLight=new THREE.HemisphereLight(0xe5f5ff,0x48545a,1.2);
        state.scene.add(state.hemisphereLight);
        state.sunLight=new THREE.DirectionalLight(0xfff0d4,1.8);
        state.sunLight.position.set(-4,8,5);state.scene.add(state.sunLight);
        const rim=new THREE.DirectionalLight(0x8bc7e4,.5);
        rim.position.set(5,4,-6);state.scene.add(rim);
        state.skyEffects=createFlightSkyEffects(THREE);
        state.skyEffectsReady=Boolean(state.skyEffects);
        if(state.skyEffects)state.scene.add(state.skyEffects.group);
        const selectedQuality=document.querySelector('input[name="quality"]:checked')?.value||"saver";
        const weatherRenderer=createFlightWeatherRenderer(THREE,{
          quality:selectedQuality,
          cloudsEnabled:$("cloudToggle")?.checked!==false,
          precipitationEnabled:true
        });
        state.weatherRenderer=weatherRenderer;
        state.weatherRendererReady=true;
        state.scene.add(weatherRenderer.group);
        const shadowMaterial=new THREE.MeshBasicMaterial({
          color:0x14202a,transparent:true,opacity:.34,depthWrite:false,
          polygonOffset:true,polygonOffsetFactor:-1,side:THREE.DoubleSide
        });
        const shadowGeometry=new THREE.PlaneGeometry(4.2,1.55);
        // MapLibre's model matrix maps aircraft-local Y to world altitude.
        // Rotate the plane into the aircraft XZ ground plane before applying
        // heading, otherwise the shadow stands vertically after projection.
        shadowGeometry.rotateX(-Math.PI/2);
        state.shadowMesh=new THREE.Mesh(shadowGeometry,shadowMaterial);
        state.shadowMesh.name="Aircraft ground shadow";
        state.shadowMesh.renderOrder=0;
        state.shadowMesh.visible=false;
        state.scene.add(state.shadowMesh);
        state.parts=createAircraft(state.aircraftType);
        state.contactPoints=state.parts.contactPoints||[];
        state.contactDatumOffset=getContactDatumOffset(state.contactPoints);
        state.cgHeight=Number(state.parts.spec?.cgHeight)||1.08;
        state.parts.group.position.set(0,state.contactDatumOffset,0);
        state.parts.group.name="Player aircraft";
        state.parts.group.traverse(object=>{if(object.isMesh)object.frustumCulled=state.aircraftType==="airbusA380";});
        state.parts.group.visible=true;
        state.scene.add(state.parts.group);
        state.parts.group.rotation.set(0,state.heading,0);
        if(state.aircraftType==="cessna152")void buildAircraft("cessna152");
      },
      render(gl,matrixOrArgs){
        state.customLayerRenderInvocations++;
        if(!state.renderer||!state.parts||map.getZoom()<4.6){
          state.customLayerLastExitReason="missing-renderer-parts-or-zoom";
          return;
        }
        // The model matrix below is specifically Mercator-world based. Never
        // draw it while MapLibre is still in Globe projection: that mismatch
        // was the reason the model vanished while the location marker remained.
        const activeProjection=map.getProjection?.()?.type||"mercator";
        state.renderProjection=activeProjection;
        if(activeProjection!=="mercator"){
          state.customLayerLastExitReason="non-mercator-projection";
          state.parts.group.visible=false;
          if(state.shadowMesh)state.shadowMesh.visible=false;
          map.triggerRepaint();
          return;
        }
        // Exterior aircraft and its contact shadow must be rendered in the
        // same Mercator projection/depth buffer as the runway and terrain.
        // Only the interior cockpit uses the separate overlay renderer.
        if(state.externalCameraRenderer){
          state.customLayerLastExitReason="external-camera-renderer-active";
          state.parts.group.visible=false;
          if(state.shadowMesh)state.shadowMesh.visible=false;
          return;
        }
        // The airport view is explicitly Mercator. For this simple custom
        // layer MapLibre documents defaultProjectionData.mainMatrix as the
        // correct world-to-clip matrix. modelViewProjectionMatrix is intended
        // for the more general 3D feature pipeline and was pushing the model
        // outside the viewport in this renderer.
        const matrix=matrixOrArgs?.defaultProjectionData?.mainMatrix ||
          matrixOrArgs?.modelViewProjectionMatrix || matrixOrArgs;
        if(!matrix||matrix.length!==16){
          state.customLayerLastExitReason="missing-maplibre-matrix";
          return;
        }
        state.customLayerLastExitReason="rendering";
        // Physics altitude is stored against the simulator's runway/MSL
        // datum. The map may still be drawing flat imagery at zero elevation
        // while its DEM tile is unavailable. Anchor the model to the height
        // MapLibre actually renders, then add only the aircraft's AGL offset.
        // Once a terrain sample arrives, this follows the same exaggerated
        // elevation used by the visible map terrain.
        let mapGroundElevation=0;
        try{
          const sampled=map.queryTerrainElevation(
            [state.longitude,state.latitude],{exaggerated:true}
          );
          if(Number.isFinite(sampled))mapGroundElevation=sampled;
        }catch(_){}
        const aircraftAGL=state.altitude-state.groundAltitude;
        const renderedBaseElevation=mapGroundElevation+aircraftAGL;
        state.mapGroundElevation=mapGroundElevation;
        state.renderedAircraftAGL=aircraftAGL;
        state.renderedAircraftBaseElevation=renderedBaseElevation;
        const mercator=maplibregl.MercatorCoordinate.fromLngLat(
          [state.longitude,state.latitude],renderedBaseElevation
        );
        const scale=mercator.meterInMercatorCoordinateUnits();
        state.renderedAircraftWorldScale=scale;
        state.renderedAircraftWorldSpan=(Number(state.parts.modelDimensionsMetres?.[0])||10.144836)*scale;
        state.mapLayerRenderCount=(state.mapLayerRenderCount||0)+1;
        modelTranslation.makeTranslation(mercator.x,mercator.y,mercator.z);
        // Aircraft geometry is Y-up with its nose along +Z. Rotating by
        // +90 degrees maps local up to Mercator +Z and the nose to Mercator
        // -Y (north). Mercator Y already increases south, so do not flip it
        // again: a positive uniform scale preserves the compass heading.
        modelRotation.makeRotationX(Math.PI/2);
        modelScale.makeScale(scale,scale,scale);
        modelOrigin.copy(modelTranslation).multiply(modelScale).multiply(modelRotation);
        state.camera.projectionMatrix.fromArray(matrix).multiply(modelOrigin);
        state.camera.projectionMatrixInverse.copy(state.camera.projectionMatrix).invert();
        state.camera.matrixWorld.identity();
        state.camera.matrixWorldInverse.identity();
        state.parts.group.visible=true;
        state.parts.group.updateMatrixWorld(true);
        state.scene.updateMatrixWorld(true);
        // Calculate the actual projected model bounds, rather than treating
        // "renderer drew triangles" as proof that the airplane is on screen.
        const aircraftBounds=new THREE.Box3().setFromObject(state.parts.group);
        const projectedCorners=[];
        for(let mask=0;mask<8;mask++){
          const corner=new THREE.Vector3(
            mask&1?aircraftBounds.max.x:aircraftBounds.min.x,
            mask&2?aircraftBounds.max.y:aircraftBounds.min.y,
            mask&4?aircraftBounds.max.z:aircraftBounds.min.z
          ).project(state.camera);
          if(Number.isFinite(corner.x+corner.y+corner.z))projectedCorners.push(corner);
        }
        if(projectedCorners.length){
          const minX=Math.min(...projectedCorners.map(point=>point.x));
          const maxX=Math.max(...projectedCorners.map(point=>point.x));
          const minY=Math.min(...projectedCorners.map(point=>point.y));
          const maxY=Math.max(...projectedCorners.map(point=>point.y));
          const width=map.getCanvas().clientWidth,height=map.getCanvas().clientHeight;
          state.renderedAircraftScreenBounds={
            left:(minX+1)*.5*width,
            right:(maxX+1)*.5*width,
            top:(1-maxY)*.5*height,
            bottom:(1-minY)*.5*height,
            width:(maxX-minX)*.5*width,
            height:(maxY-minY)*.5*height,
            inFront:projectedCorners.some(point=>point.z>=-1&&point.z<=1)
          };
        }else state.renderedAircraftScreenBounds=null;
        // Project the aircraft CG for diagnostics. This is supplementary to
        // the projected full model bounds used by the browser test.
        const projectedCentre=new THREE.Vector3(0,1.08,0)
          .applyMatrix4(state.parts.group.matrixWorld)
          .project(state.camera);
        state.renderedAircraftNdc={x:projectedCentre.x,y:projectedCentre.y,z:projectedCentre.z};
        const mapPoint=map.project([state.longitude,state.latitude]);
        const canvas=map.getCanvas();
        const layerIds=(map.getStyle()?.layers||[]).map(layer=>layer.id);
        state.renderedMapDiagnostics={
          projection:map.getProjection?.()?.type||"unknown",
          zoom:map.getZoom(),pitch:map.getPitch(),
          mapPoint:{x:mapPoint.x,y:mapPoint.y},
          expectedNdc:{
            x:mapPoint.x/Math.max(1,canvas.clientWidth)*2-1,
            y:1-mapPoint.y/Math.max(1,canvas.clientHeight)*2
          },
          aircraftNdc:state.renderedAircraftNdc,
          customLayerIndex:layerIds.indexOf("flight-aircraft-3d"),
          lastLayerIndex:layerIds.length-1,
          layersAfterAircraft:layerIds.slice(layerIds.indexOf("flight-aircraft-3d")+1)
        };
        if(state.shadowMesh){
          const agl=Math.max(0,state.altitude-state.groundAltitude);
          state.shadowMesh.visible=true;
          state.shadowMesh.position.set(0,state.groundAltitude-state.altitude+.045,0);
          state.shadowMesh.rotation.set(0,state.heading,0);
          const spread=1+Math.min(8,Math.sqrt(agl)*.22);
          state.shadowMesh.scale.set(spread,spread,1);
          state.shadowMesh.material.opacity=.34*Math.exp(-agl/260);
        }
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
        if(state.shadowMesh){
          state.shadowMesh.geometry.dispose();
          state.shadowMesh.material.dispose();
          state.shadowMesh=null;
        }
        if(state.weatherRenderer){
          state.weatherRenderer.dispose();
          state.weatherRenderer=null;
          state.weatherRendererReady=false;
        }
        if(state.skyEffects){
          state.skyEffects.dispose();
          state.skyEffects=null;
          state.skyEffectsReady=false;
        }
        state.hemisphereLight=null;
        state.sunLight=null;
        state.scene=null;state.camera=null;state.parts=null;
      }
    };
  }

  function isWorldAircraftVisible(){
    return Boolean(state.customLayerRenderInvocations>0&&state.parts?.group?.visible&&
      map.getZoom()>=4.6&&map.getProjection?.()?.type==="mercator"&&
      !state.externalCameraRenderer);
  }

  function initAircraftPositionMarker(){
    if(aircraftPositionMarker||isWorldAircraftVisible())return;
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
        glyphs:"https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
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
      pixelRatio:Math.min(window.devicePixelRatio||1,1),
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
      window.dispatchEvent(new CustomEvent("flight-radar-ready",{detail:miniMapInstance}));
    });
  }

  function updateMiniMapReadout(){
    const node=$("miniMapCoordinates");
    if(node)node.textContent=state.latitude.toFixed(4)+"°, "+state.longitude.toFixed(4)+"°";
  }

  function updateMapMarkers(){
    const point=[state.longitude,state.latitude];
    const rotation=degrees(state.heading);
    if(isWorldAircraftVisible()){
      if(aircraftPositionMarker){aircraftPositionMarker.remove();aircraftPositionMarker=null;}
    }else if(!aircraftPositionMarker){
      initAircraftPositionMarker();
    }
    if(aircraftPositionMarker){
      aircraftPositionMarker.setLngLat(point);
      aircraftPositionMarker.setRotation(rotation);
    }
    if(miniMapMarker && !$("miniMapPanel")?.hidden){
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
    if(!$("miniMapPanel").hidden)toggleMiniMap();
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
    document.body.classList.toggle("radar-active",!panel.hidden);
    if(!panel.hidden){
      closeDock();
      initMiniMap();
      if(miniMapInstance?.isStyleLoaded()){
        requestAnimationFrame(()=>{
          miniMapInstance?.resize();
          window.dispatchEvent(new CustomEvent("flight-radar-ready",{detail:miniMapInstance}));
        });
      }
      updateMapMarkers();
    }else if(miniMapInstance){
      // Removing a worldwide GeoJSON map with airport labels can block the UI
      // while MapLibre tears down its WebGL resources. Keep the lazily-created
      // instance for reuse, stop in-flight transitions, and let display:none
      // suspend its drawing until Radar is opened again.
      miniMapInstance.stop();
      window.dispatchEvent(new CustomEvent("flight-radar-closed"));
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
    $("closeMiniMap")?.addEventListener("click",toggleMiniMap);
    $("closeMapPanel")?.addEventListener("click",()=>$("searchPanel").hidden=true);
    // Radar gets its own MapLibre instance only while its panel is open.
    initAircraftPositionMarker();
    $("centerAircraft")?.addEventListener("click",()=>{
      map.easeTo({center:[state.longitude,state.latitude],zoom:Math.max(15.5,map.getZoom()),pitch:58,bearing:degrees(state.heading),duration:700});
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
    window.addEventListener("keydown",event=>{
      const target=event.target;
      // Keep text/range/select controls usable, but do not let a recently
      // clicked button (ENGINE, BRAKE, etc.) swallow the flight keys.
      if(target&&["INPUT","SELECT","TEXTAREA"].includes(target.tagName))return;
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
    },true);
    // Capture flight keys before MapLibre or other canvas handlers can
    // consume arrow keys for map navigation. The simulator owns these axes.
    window.addEventListener("keyup",event=>{
      keys.delete(event.code);
      if(event.code==="Space"){state.parkingBrake=false;updateHUD();}
    },true);
    window.addEventListener("blur",()=>{
      keys.clear();state.mouseActive=false;state.mousePitch=0;state.mouseRoll=0;
      state.targetPitch=0;state.targetRoll=0;state.targetYaw=0;state.yokePitch=0;state.yokeRoll=0;
    });
    map.dragRotate.disable();
    map.scrollZoom.disable();map.dragPan.disable();map.doubleClickZoom.disable();
    map.keyboard.disable();map.touchZoomRotate.disable();map.boxZoom.disable();
    state.cameraZoom=clamp(Math.max(20.5,Number(state.cameraZoom)||0),15.5,map.getMaxZoom());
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
    window.addEventListener("resize",()=>{
      if(!miniMapInstance || $("miniMapPanel")?.hidden)return;
      miniMapInstance.resize();
    });
    if("ResizeObserver"in window){
      const observer=new ResizeObserver(()=>{if(!$("miniMapPanel").hidden)miniMapInstance?.resize();});
      observer.observe($("miniMapPanel"));
    }
  }

  function animationLoop(now){
    if(!isRunning)return;
    // Schedule exactly one callback per frame. Scheduling before this branch
    // and again inside it allowed duplicate loops to survive tab backgrounding.
    if(document.hidden){
      lastFrame=now;
      accumulator=0;
      raf=requestAnimationFrame(animationLoop);
      return;
    }
    // Preserve simulation time on slower devices with bounded fixed-step
    // catch-up. A long background pause is capped to avoid an unbounded loop.
    const elapsed=Math.min(.2,Math.max(0,(now-lastFrame)/1000));
    lastFrame=now;
    accumulator+=elapsed;
    const fixedStep=1/60;
    let steps=0;
    while(accumulator>=fixedStep&&steps<12){
      moveAircraft(fixedStep);
      accumulator-=fixedStep;
      steps++;
    }
    // Environment calculations are intentionally throttled to 1 Hz: the
    // flight model stays at 60 Hz without making the older Chromebook do
    // celestial calculations on every rendered frame.
    if(now-lastEnvironmentSync>=1000){
      const environmentDelta=lastEnvironmentSync?Math.max(0,(now-lastEnvironmentSync)/1000):1;
      environment.advanceTime(environmentDelta);
      environment.updateLocation({latitude:state.latitude,longitude:state.longitude,altitudeM:state.altitude});
      state.environment=environment.getCurrentEnvironment();
      const world=state.environment;
      const clockReadout=$("worldClockReadout");
      if(clockReadout){
        clockReadout.textContent="UTC "+world.worldDate+" "+world.utcTime+
          " · Local mean solar "+world.localTime+" · "+world.season;
      }
      state.solarLighting=calculateSolarLighting(world);
      state.stormEffects=calculateStormEffects(
        world,state.latitude,state.longitude,state.altitude,world.timestamp
      );
      const lighting=state.solarLighting;
      if(state.hemisphereLight)state.hemisphereLight.intensity=lighting.hemisphereIntensity;
      if(state.sunLight){
        state.sunLight.color.set(lighting.sunColor);
        state.sunLight.intensity=lighting.sunIntensity*2.05;
        state.sunLight.position.set(
          lighting.sunDirection.x*12000,
          lighting.sunDirection.y*12000,
          lighting.sunDirection.z*12000
        );
      }

      try{
        map.setSky?.({
          "sky-color":lighting.skyColor,
          "sky-horizon-blend":.16+lighting.twilightFactor*.52,
          "horizon-color":lighting.horizonColor,
          "horizon-fog-blend":.15+(1-world.sun.elevationFactor)*.58,
          "fog-color":lighting.nightFactor>.5?"#31445b":lighting.horizonColor,
          "fog-ground-blend":.06+lighting.nightFactor*.18,
          "atmosphere-blend":.38+lighting.dayFactor*.48
        });
      }catch(_){}
      const airportLighting=Math.max(
        lighting.airportLightOpacity,
        (Number(state.fogState?.amount)||0)*.58
      );
      if(Math.abs(airportLighting-state.lastAppliedNightLighting)>.025){
        setAirportNightLighting(airportLighting);
        state.lastAppliedNightLighting=airportLighting;
      }
      // Sample only already-loaded DEM heights. No terrain requests are made here.
      try{
        const centre=map.queryTerrainElevation([state.longitude,state.latitude],{exaggerated:true});
        const neighbours=[
          map.queryTerrainElevation([state.longitude-.015,state.latitude],{exaggerated:true}),
          map.queryTerrainElevation([state.longitude+.015,state.latitude],{exaggerated:true}),
          map.queryTerrainElevation([state.longitude,state.latitude-.015],{exaggerated:true}),
          map.queryTerrainElevation([state.longitude,state.latitude+.015],{exaggerated:true})
        ].filter(Number.isFinite);
        state.terrainTrap=Number.isFinite(centre)&&neighbours.length>=3
          ?clamp((neighbours.reduce((sum,value)=>sum+value,0)/neighbours.length-centre)/220,0,1):0;
      }catch(_){state.terrainTrap=0;}
      lastEnvironmentSync=now;
    }
    // Weather geometry and particles are updated at a bounded 20 Hz. The
    // existing MapLibre/Three renderer remains the only WebGL context.
    if(state.weatherRenderer&&now-lastWeatherUpdateAt>=50){
      const weatherDelta=lastWeatherUpdateAt?Math.min(.2,(now-lastWeatherUpdateAt)/1000):.09;
      const world=state.environment||environment.getCurrentEnvironment();
      const stormIntensity=clamp(Number(state.stormEffects?.intensity)||0,0,1);
      const stormPrecipitation=stormIntensity>.18
        ?(Number(world.temperatureC)<=1?"snow":"rain"):world.precipitation;
      const weatherEnvironment=stormIntensity>.18
        ?{...world,precipitation:world.precipitation==="none"?stormPrecipitation:world.precipitation,
          weatherIntensity:Math.max(Number(world.weatherIntensity)||0,stormIntensity)}
        :world;
      const diagnostics=state.weatherRenderer.update({
        environment:weatherEnvironment,
        latitude:state.latitude,longitude:state.longitude,altitudeM:state.altitude,
        originAltitudeM:state.altitude,deltaSeconds:weatherDelta,elapsedSeconds:now/1000
      });
      state.cloudExposure=diagnostics.exposure;
      state.weatherRenderDiagnostics=diagnostics;
      state.fogState=calculateFogState(world,{
        altitudeAGL:state.altitude-state.groundAltitude,
        terrainTrap:state.terrainTrap,
        cloudExposure:state.cloudExposure
      });
      const immersion=$("weatherImmersion");
      if(immersion)immersion.style.opacity=String(state.cloudExposure*.34);
      if(state.skyEffects){
        state.skyEffects.update({
          environment:world,
          lighting:state.solarLighting||calculateSolarLighting(world),
          stormEffects:state.stormEffects,
          deltaSeconds:weatherDelta,
          elapsedSeconds:(Number(world.timestamp)||Date.now())/1000
        });
      }
      if(Math.abs(state.fogState.amount-state.lastAppliedFogAmount)>.035 ||
         Math.abs(state.fogState.rangeFar-state.lastAppliedFogRange)>.25){
        try{
          const night=Number(state.solarLighting?.nightFactor)||0;
          const fogColour=night>.65?"#35475b":state.fogState.amount>.35?"#aebfc8":"#c4d8e2";
          map.setFog?.({
            color:fogColour,
            "horizon-blend":state.fogState.horizonBlend,
            range:[1,Math.max(1.5,state.fogState.rangeFar)]
          });
        }catch(_){}
        state.lastAppliedFogAmount=state.fogState.amount;
        state.lastAppliedFogRange=state.fogState.rangeFar;
      }
      lastWeatherUpdateAt=now;
    }
    if(now-lastAirportVehicleUpdateAt>=500){
      const deltaSeconds=lastAirportVehicleUpdateAt?Math.min(1,(now-lastAirportVehicleUpdateAt)/1000):.5;
      if(state.airportVehicles.length){
        map.getSource("airport-service-vehicles")?.setData(
          stepAirportVehicles(state.airportVehicles,deltaSeconds)
        );
      }
      lastAirportVehicleUpdateAt=now;
    }
    updateTerrainSnowCover(now);
    // Keep fixed-step physics at 60 Hz, but cap forced map redraws to 40 Hz.
    if(steps>0 && now-lastMapTriggerAt>=1000/30){
      map.triggerRepaint();
      lastMapTriggerAt=now;
    }
    raf=requestAnimationFrame(animationLoop);
  }

  // The main map remains the existing MapLibre Earth. This layer draws the
  // aircraft into that same WebGL canvas and map depth buffer, at real
  // longitude/latitude and metre altitude coordinates.
  ensureAirportSurfaceLayers();
  const layer=createLayer();
  if(!map.getLayer(layer.id))map.addLayer(layer);
  state.layer=layer;
  state.customLayerRegistered=Boolean(map.getLayer(layer.id));
  state.groundAltitude=groundHeight();
  void loadNearbyAirportSurfaces(true);
  state.altitude=state.groundAltitude;
  state.cgAltitude=state.altitude+state.cgHeight;
  state.agl=state.cgHeight;
  bindControls();
  drawAircraftCards();
  updateHUD();
  isRunning=true;
  lastFrame=performance.now();
  raf=requestAnimationFrame(animationLoop);

  return {
    state,
    environment,
    getEnvironment:()=>environment.getCurrentEnvironment(),
    setWeatherOptions:options=>{
      state.weatherRenderer?.setOptions(options);
      map.triggerRepaint();
    },
    setSceneryOptions:options=>{
      const previous=state.sceneryOptions.buildingsEnabled;
      Object.assign(state.sceneryOptions,options||{});
      const enabled=state.sceneryOptions.buildingsEnabled!==false;
      if(previous===enabled)return;
      state.sceneryOptions.buildingsEnabled=enabled;
      const visibility=enabled?"visible":"none";
      if(map.getLayer("world-building-footprints"))map.setLayoutProperty("world-building-footprints","visibility",visibility);
      if(map.getLayer("world-building-extrusions"))map.setLayoutProperty("world-building-extrusions","visibility",visibility);
      map.getSource("world-buildings")?.setData(
        enabled?worldBuildingsCache:{type:"FeatureCollection",features:[]}
      );
      map.triggerRepaint();
    },
    setWorldTime:patch=>{
      state.environment=environment.updateTime(patch||{});
      state.solarLighting=calculateSolarLighting(state.environment);
      map.triggerRepaint();
      return state.environment;
    },
    getAtmosphereDiagnostics:()=>({
      solarLighting:state.solarLighting,
      stormEffects:state.stormEffects,
      fogState:state.fogState,
      terrainTrap:state.terrainTrap
    }),
    getWeatherDiagnostics:()=>state.weatherRenderer?.getDiagnostics()||null,
    selectAircraft:buildAircraft,
    updateCamera:()=>updateWorldCamera(true),
    getMiniMap:()=>miniMapInstance,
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
