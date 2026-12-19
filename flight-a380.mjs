import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const ASSET_ROOT = new URL("./assets/aircraft/a380/", import.meta.url);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
let modelPromise=null;

function nodeByName(root,pattern){
 let match=null;
 root.traverse(object=>{
  if(!match&&pattern.test(String(object.name||"")))match=object;
 });
 return match;
}
function collectNodes(root,pattern){
 const found=[];
 root.traverse(object=>{
  if(pattern.test(String(object.name||"")))found.push(object);
 });
 return found;
}
function copyTransform(object){
 return {
  position:object.position.clone(),
  rotation:object.rotation.clone(),
  scale:object.scale.clone()
 };
}
function animateTransform(object,base,progress,offset){
 object.position.copy(base.position);
 object.rotation.copy(base.rotation);
 object.scale.copy(base.scale);
 object.position.y+=offset.y*progress;
 object.rotation.x+=offset.rotationX*progress;
 object.rotation.z+=offset.rotationZ*progress;
}
async function loadTexture(file){
 const loader=new THREE.TextureLoader();
 const texture=await loader.loadAsync(new URL(file,ASSET_ROOT).href);
 texture.flipY=false;
 texture.colorSpace=THREE.SRGBColorSpace;
 texture.wrapS=THREE.ClampToEdgeWrapping;
 texture.wrapT=THREE.ClampToEdgeWrapping;
 texture.anisotropy=4;
 texture.generateMipmaps=true;
 texture.minFilter=THREE.LinearMipmapLinearFilter;
 texture.magFilter=THREE.LinearFilter;
 texture.userData.sharedFlightAssetTexture=true;
 texture.needsUpdate=true;
 return texture;
}
async function attachRecoveredTextures(root){
 const [fuselage,engine,flaps,doors]=await Promise.all([
  loadTexture("a380-fuselage.webp").catch(()=>null),
  loadTexture("a380-engine.webp").catch(()=>null),
  loadTexture("a380-flaps.webp").catch(()=>null),
  loadTexture("a380-doors.webp").catch(()=>null)
 ]);
 root.traverse(object=>{
  if(!object.isMesh||!object.material)return;
  const name=String(object.name||"").toLowerCase();
  const materials=Array.isArray(object.material)?object.material:[object.material];
  const stronglyBlue=materials.some(source=>{
   const colour=source?.color;
   return Boolean(colour&&colour.b>.42&&colour.b>colour.r*1.3&&colour.b>colour.g*1.18);
  });
  const mechanical=/engine|turbine|cone|pylon|gear|wheel|tyre|tire|bogie|oleo|strut|landing/.test(name);
  const texture=name.includes("fuselage")?fuselage:
   /engine|turbine|cone|pylon/.test(name)?engine:
   /flap|fluger/.test(name)?flaps:
   /door/.test(name)?doors:null;
  if(!texture&&!stronglyBlue)return;
  const apply=source=>{
   const next=source.clone();
   if(texture){
    next.map=texture;
    // Preserve the recovered texture colours; a saturated blue FBX material
    // tint multiplies the texture and makes engines/wing fittings glow blue.
    next.color?.setHex(0xffffff);
   }else if(stronglyBlue&&mechanical){
    next.color?.setHex(0x929b9c);
   }else if(stronglyBlue){
    next.color?.setHex(0x818b8f);
   }
   next.roughness=Math.max(.38,Number(source.roughness)||.55);
   next.metalness=Math.min(.28,Number(source.metalness)||.08);
   next.needsUpdate=true;
   return next;
  };
  object.material=Array.isArray(object.material)
   ?object.material.map(apply):apply(object.material);
 });
 return {fuselage:Boolean(fuselage),engine:Boolean(engine),flaps:Boolean(flaps),doors:Boolean(doors)};
}
async function createModel(){
 const loader=new GLTFLoader();
 loader.setMeshoptDecoder(MeshoptDecoder);
 const gltf=await loader.loadAsync(new URL("a380.glb",ASSET_ROOT).href);
 const model=gltf.scene||gltf.scenes?.[0];
 if(!model)throw new Error("The recovered A380 GLB does not contain a scene.");

 model.updateMatrixWorld(true);
 const sourceBounds=new THREE.Box3().setFromObject(model);
 const sourceSize=sourceBounds.getSize(new THREE.Vector3());
 const centre=sourceBounds.getCenter(new THREE.Vector3());
 if(![sourceSize.x,sourceSize.y,sourceSize.z].every(Number.isFinite)||
    sourceSize.x<1000||sourceSize.y<1000||sourceSize.z<1000){
  throw new Error("The A380 FBX-to-GLB transform is not in the expected source-unit range.");
 }
 const target={wingspan:79.75,height:24.09,length:72.72};
 const scale={
  x:target.wingspan/sourceSize.x,
  y:target.height/sourceSize.y,
  z:target.length/sourceSize.z
 };
 model.scale.set(scale.x,scale.y,scale.z);
 model.position.set(-centre.x*scale.x,-centre.y*scale.y,-centre.z*scale.z);
 model.updateMatrixWorld(true);
 model.name="A380 · supplied Lufthansa FBX";

 // The source FBX includes a studio camera and sun. The simulator has its own
 // environment lighting and world camera, so these must not be duplicated.
 const remove=[];
 model.traverse(object=>{
  if(object.isCamera||object.isLight)remove.push(object);
  if(object.isMesh){
   object.castShadow=false;
   object.receiveShadow=false;
   object.frustumCulled=true;
   const materials=Array.isArray(object.material)?object.material:[object.material];
   for(const material of materials){
    if(!material)continue;
    if("roughness" in material)material.roughness=clamp(Number(material.roughness)||.55,.35,.9);
    if("metalness" in material)material.metalness=clamp(Number(material.metalness)||.08,0,.35);
    if("side" in material)material.side=THREE.FrontSide;
   }
  }
 });
 for(const object of remove)object.parent?.remove(object);

 let textureStatus={fuselage:false,engine:false,flaps:false};
 try{textureStatus=await attachRecoveredTextures(model);}
 catch(error){console.warn("Some recovered A380 texture maps could not be applied; using model material colours.",error);}

 const group=new THREE.Group();
 group.name="Airbus A380 · optimised supplied model";
 group.add(model);

 // A380 uses four main-gear assemblies (two body, two wing) and a twin-wheel
 // nose assembly. Each datum represents one bogie/load path in the contact
 // solver; the bogies themselves remain part of the supplied mesh.
 const contactPoints=[
  {x:-14.5,y:-11.0,z:-5.8,radius:1.05},
  {x:-3.6,y:-11.0,z:-5.8,radius:1.05},
  {x:3.6,y:-11.0,z:-5.8,radius:1.05},
  {x:14.5,y:-11.0,z:-5.8,radius:1.05},
  {x:0,y:-11.0,z:27.5,radius:1.05}
 ];

 const gearDown=nodeByName(model,/(lndg.*gr.*down|landing.*gear.*down|gear.*down)/i);
 const gearSemi=nodeByName(model,/(landing.*gr.*semi|gear.*semi)/i);
 const doorsFlight=nodeByName(model,/doors.*inflight/i);
 const doorsOpen=nodeByName(model,/doors.*open/i);
 const doorsSemi=nodeByName(model,/doors.*semi/i);
 const sourceGearNodes=[gearDown,gearSemi,doorsFlight,doorsOpen,doorsSemi].filter(Boolean);
 const gearHome=new Map(sourceGearNodes.map(object=>[object,copyTransform(object)]));
 const sourceFlapNodes=[
  nodeByName(model,/(flaos|flaps).*inflight/i),
  nodeByName(model,/flaps.*lndg/i)
 ].filter(Boolean);
 const fanNodes=collectNodes(model,/turbine/i).filter(object=>object.isMesh);
 const fanHome=fanNodes.map(object=>({object,rotation:object.rotation.clone()}));
 const wheelNodes=collectNodes(model,/(wheel|tyre|tire)/i).filter(object=>object.isMesh);
 const wheelHome=wheelNodes.map(object=>({object,rotation:object.rotation.clone()}));
 // The source has no animation tracks, so add light, metre-scale control
 // surfaces that hinge on the existing wing and tail geometry.
 const controlMaterial=new THREE.MeshStandardMaterial({color:0xc6d0d3,roughness:.48,metalness:.22});
 const gearMetal=new THREE.MeshStandardMaterial({color:0x86949b,roughness:.38,metalness:.72});
 const tyreMaterial=new THREE.MeshStandardMaterial({color:0x171d20,roughness:.94,metalness:.02});
 const fallbackGearAssemblies=[];
 const fallbackWheelNodes=[];
 const fallbackWheelHome=[];
 const fallbackFlapPivots=[];
 function makeControlSurface(parent,name,geometry,position){
  const pivot=new THREE.Group();pivot.name=name;pivot.position.set(...position);parent.add(pivot);
  const mesh=new THREE.Mesh(geometry,controlMaterial);mesh.castShadow=false;mesh.receiveShadow=false;pivot.add(mesh);
  return pivot;
 }
 function addFallbackWheel(parent,name,x,y,z,radius){
  const wheel=new THREE.Group();
  wheel.name=name;
  wheel.position.set(x,y,z);
  const tyre=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,radius*.36,16),tyreMaterial);
  tyre.rotation.z=Math.PI/2;
  tyre.castShadow=false;tyre.receiveShadow=false;
  wheel.add(tyre);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(radius*.48,radius*.48,radius*.39,14),gearMetal);
  hub.rotation.z=Math.PI/2;
  wheel.add(hub);
  parent.add(wheel);
  fallbackWheelNodes.push(wheel);
  fallbackWheelHome.push({object:wheel,rotation:wheel.rotation.clone()});
 }
 function addFallbackGearAssembly(point,index){
  const assembly=new THREE.Group();
  assembly.name="A380 animated landing gear bogie "+(index+1);
  assembly.position.set(point.x,0,point.z);
  group.add(assembly);
  const nose=index===4;
  const strutLength=nose?4.5:5.8;
  const strut=new THREE.Mesh(new THREE.CylinderGeometry(nose?.13:.17,nose?.20:.24,strutLength,12),gearMetal);
  strut.position.y=nose?-8.55:-8.1;
  strut.castShadow=false;strut.receiveShadow=false;
  assembly.add(strut);
  const brace=new THREE.Mesh(new THREE.CylinderGeometry(.075,.075,nose?2.0:2.7,8),gearMetal);
  brace.position.set(0,nose?-9.45:-9.45,nose?-.55:.65);
  brace.rotation.x=nose?-.22:.28;
  assembly.add(brace);
  if(nose){
   addFallbackWheel(assembly,"A380 nose tyre left",-.46,-11.27,0,.78);
   addFallbackWheel(assembly,"A380 nose tyre right",.46,-11.27,0,.78);
  }else{
   const across=index===1||index===2?[-.57,.57]:[-.53,.53];
   const rows=index===1||index===2?[-1.0,0,1.0]:[-.78,.78];
   for(const lateral of across)for(const row of rows){
    addFallbackWheel(assembly,"A380 main tyre "+(fallbackWheelNodes.length+1),
      lateral,-11.0,row,1.05);
   }
  }
  fallbackGearAssemblies.push(assembly);
 }
 // Some FBX importers flatten helper groups into meshes and discard their
 // original node names. Keep the supplied airframe, but author working wheel
 // bogies and hinged flaps in metre space whenever the source nodes are absent.
 if(sourceGearNodes.length<2){
  contactPoints.forEach((point,index)=>addFallbackGearAssembly(point,index));
 }
 const gearNodes=[...sourceGearNodes,...fallbackGearAssemblies];
 const sourceFlapPivots=sourceFlapNodes;
 if(sourceFlapNodes.length===0){
  for(const side of [-1,1]){
   const flap=makeControlSurface(group,"A380 animated flap "+(side<0?"left":"right"),
    new THREE.BoxGeometry(13.2,.16,2.4),[side*18.6,-.35,-7.1]);
   flap.children[0].position.z=-1.05;
   fallbackFlapPivots.push(flap);
  }
 }
 const flapNodes=[...sourceFlapNodes,...fallbackFlapPivots];
 const flapHome=new Map(flapNodes.map(object=>[object,copyTransform(object)]));
 const animation={
  gearBlend:1,fanAngle:0,flapBlend:0,wheelAngle:0,
  gearNodeCount:gearNodes.length,flapNodeCount:flapNodes.length,
  fallbackGearCount:fallbackGearAssemblies.length,fallbackFlapCount:fallbackFlapPivots.length,
  wheelNodeCount:wheelNodes.length+fallbackWheelNodes.length,
  engineFanCount:fanNodes.length
 };
 const elevator=makeControlSurface(group,"A380 animated elevator",new THREE.BoxGeometry(27,.11,2.25),[0,2.25,-33.2]);
 elevator.children[0].position.z=-.9;
 const rudder=makeControlSurface(group,"A380 animated rudder",new THREE.BoxGeometry(.13,5.6,2.5),[0,5.25,-34.2]);
 const ailerons=[-1,1].map(side=>{
  const pivot=makeControlSurface(group,"A380 animated aileron "+(side<0?"left":"right"),new THREE.BoxGeometry(8,.11,1.9),[side*29.5,.2,-7.3]);
  pivot.children[0].position.z=-.72;
  return {pivot,side};
 });
 const parts={
  group,contactPoints,spec:null,type:"airbusA380",
  contactCGZ:4.2,modelSource:"optimised supplied A380 FBX→GLB",
  measuredDimensionsMetres:target,sourceDimensions:sourceSize.toArray(),
  textureStatus,animation,engineFans:fanNodes,gearNodes,flapNodes,
  fallbackGearAssemblies,fallbackWheelNodes,fallbackFlapPivots,
  update(delta,state={}){
   const dt=clamp(Number(delta)||0,0,.06);
   const engine=state.engineRunning===false?0:clamp(Number(state.enginePower)||0,0,1);
   const gearTarget=state.gearDown===false?0:1;
   const flapTarget=clamp(Number(state.surfaces?.flaps)||0,0,1);
   animation.gearBlend+=(gearTarget-animation.gearBlend)*(1-Math.exp(-dt*2.25));
   animation.flapBlend+=(flapTarget-animation.flapBlend)*(1-Math.exp(-dt*3.2));
   animation.fanAngle+=dt*(engine>.01?35+engine*180:0);
   animation.wheelAngle+=dt*(Number(state.groundSpeed)||0)/1.05;
   for(const object of fanNodes){
    object.rotation.z+=dt*(engine>.01?35+engine*180:0);
   }
   for(const {object,rotation} of wheelHome)object.rotation.copy(rotation).add(new THREE.Euler(animation.wheelAngle,0,0));
   for(const {object,rotation} of fallbackWheelHome){
    object.rotation.copy(rotation);
    object.rotation.x+=animation.wheelAngle;
   }
   for(const assembly of fallbackGearAssemblies){
    assembly.position.y=(1-animation.gearBlend)*6.4;
   }
   for(const object of [gearDown,gearSemi].filter(Boolean)){
    const base=gearHome.get(object);
    const progress=1-animation.gearBlend;
    animateTransform(object,base,progress,{y:.62/scale.y,rotationX:.48,rotationZ:0});
   }
   if(doorsFlight&&gearHome.has(doorsFlight)){
    const base=gearHome.get(doorsFlight);
    animateTransform(doorsFlight,base,animation.gearBlend,{y:0,rotationX:.34,rotationZ:0});
   }
   if(doorsOpen&&gearHome.has(doorsOpen)){
    const base=gearHome.get(doorsOpen);
    animateTransform(doorsOpen,base,animation.gearBlend,{y:0,rotationX:-.38,rotationZ:0});
   }
   if(doorsSemi&&gearHome.has(doorsSemi)){
    const base=gearHome.get(doorsSemi);
    const transition=Math.sin(Math.PI*animation.gearBlend);
    animateTransform(doorsSemi,base,transition,{y:0,rotationX:.16,rotationZ:0});
   }
   for(const object of flapNodes){
    const base=flapHome.get(object);
    animateTransform(object,base,animation.flapBlend,{y:0,rotationX:-.42,rotationZ:0});
   }
   for(const item of ailerons)item.pivot.rotation.z=-item.side*(Number(state.surfaces?.roll)||0)*.3;
   elevator.rotation.x=-(Number(state.surfaces?.pitch)||0)*.26;
   rudder.rotation.y=(Number(state.surfaces?.yaw)||0)*.22;
   // The FBX has no baked animation channels. These named engine, gear and
   // flap parts are animated procedurally by the same fixed-step flight state.
  }
 };
 group.userData.aircraftType="airbusA380";
 group.userData.sourceFormat="FBX";
 group.userData.runtimeFormat="GLB + KHR_meshopt_compression";
 group.userData.sourceAnimationTracks=0;
 group.userData.proceduralAnimations=true;
 group.userData.sourceVertexCount=1769128;
 group.userData.measuredDimensionsMetres=target;
 return parts;
}
export async function loadA380(){
 if(!modelPromise)modelPromise=createModel().catch(error=>{modelPromise=null;throw error;});
 return modelPromise;
}
