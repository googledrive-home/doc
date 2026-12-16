import * as THREE from "https://unpkg.com/three@0.180.0/build/three.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { aircraftCatalog } from "./flight-aircraft.mjs";
import { createCessna152ContactGeometry, createTricycleContactPoints } from "./games/open-world/flight-ground.mjs";

const MODEL_PARTS = [1,2,3,4].map(index =>
  new URL("./assets/aircraft/cessna-152/model.obj.gz.part-" + index, import.meta.url)
);

let modelPromise = null;

function findCessna152MainWheelBounds(root) {
  const accumulators = [
    {count:0,min:new THREE.Vector3(Infinity,Infinity,Infinity),max:new THREE.Vector3(-Infinity,-Infinity,-Infinity)},
    {count:0,min:new THREE.Vector3(Infinity,Infinity,Infinity),max:new THREE.Vector3(-Infinity,-Infinity,-Infinity)}
  ];
  const point = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse(object=>{
    if(!object.isMesh||String(object.name||"").replace(/[^a-z0-9]/gi,"").toLowerCase()!=="elasticrubber")return;
    const positions=object.geometry?.getAttribute("position");
    if(!positions)return;
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i);
      object.localToWorld(point);
      root.worldToLocal(point);
      // The two dense clouds in the GLB's rubber material are the actual main
      // tyres. This filters them separately from the propeller at the nose.
      if(point.y<.05||point.y>.60||point.z<.90||point.z>1.70||
         Math.abs(point.x)<.85||Math.abs(point.x)>1.30)continue;
      const bounds=accumulators[point.x<0?0:1];
      bounds.count++;
      bounds.min.min(point);
      bounds.max.max(point);
    }
  });
  if(accumulators.some(bounds=>bounds.count<100)){
    throw new Error("The supplied GLB's two main tyre meshes could not be identified reliably.");
  }
  return accumulators.map(bounds=>({min:bounds.min,max:bounds.max}));
}

function addCessnaNoseGear(root,wheelInfo) {
  const wheel=new THREE.Group();
  wheel.name="Cessna 152 added nose wheel";
  wheel.position.set(wheelInfo.x,wheelInfo.y,wheelInfo.z);
  const rubber=new THREE.MeshStandardMaterial({color:0x171b1e,roughness:.94,metalness:.02});
  const steel=new THREE.MeshStandardMaterial({color:0xa9b4b9,roughness:.38,metalness:.72});
  const tyre=new THREE.Mesh(new THREE.CylinderGeometry(wheelInfo.radius,wheelInfo.radius,.115,24),rubber);
  tyre.rotation.z=Math.PI/2;
  wheel.add(tyre);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(wheelInfo.radius*.4,wheelInfo.radius*.4,.122,18),steel);
  hub.rotation.z=Math.PI/2;
  wheel.add(hub);
  const bolt=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.126,10),steel);
  bolt.rotation.z=Math.PI/2;
  wheel.add(bolt);
  root.add(wheel);

  const top=new THREE.Vector3(0,.91,wheelInfo.z-.30);
  const bottom=new THREE.Vector3(0,wheelInfo.y+wheelInfo.radius*.55,wheelInfo.z-.06);
  const direction=bottom.clone().sub(top);
  const strut=new THREE.Mesh(new THREE.CylinderGeometry(.032,.045,direction.length(),10),steel);
  strut.position.copy(top).add(bottom).multiplyScalar(.5);
  strut.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
  root.add(strut);
  for(const side of [-1,1]){
    const forkTop=new THREE.Vector3(side*.045,wheelInfo.y+wheelInfo.radius*.72,wheelInfo.z-.10);
    const forkBottom=new THREE.Vector3(side*.045,wheelInfo.y,wheelInfo.z);
    const forkDirection=forkBottom.clone().sub(forkTop);
    const fork=new THREE.Mesh(new THREE.CylinderGeometry(.012,.016,forkDirection.length(),8),steel);
    fork.position.copy(forkTop).add(forkBottom).multiplyScalar(.5);
    fork.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),forkDirection.normalize());
    root.add(fork);
  }
  return {wheel,strut};
}

async function readCompressedObj() {


  const responses = await Promise.all(MODEL_PARTS.map(url => fetch(url, { cache: "force-cache" })));
  for (const response of responses) {
    if (!response.ok) throw new Error("Cessna 152 model part could not be loaded (" + response.status + ").");
  }
  const chunks = await Promise.all(responses.map(response => response.arrayBuffer()));
  const length = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  const packed = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    packed.set(new Uint8Array(chunk), offset);
    offset += chunk.byteLength;
  }
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser does not support gzip decompression for the Cessna model.");
  }
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}

function parseMtl(source) {
  const definitions = new Map();
  let current = null;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    const key = parts.shift();
    if (key === "newmtl") {
      current = { name: parts.join(" "), color: "#b8c3c6", roughness: .52, metalness: .08, opacity: 1 };
      definitions.set(current.name, current);
    } else if (current && key === "Kd") {
      const rgb = parts.slice(0,3).map(Number);
      if (rgb.every(Number.isFinite)) current.color = new THREE.Color(rgb[0],rgb[1],rgb[2]);
    } else if (current && key === "Ns") {
      const shininess = Math.max(0,Math.min(1000,Number(parts[0])||0));
      current.roughness = Math.max(.08,1-Math.sqrt(shininess/1000));
    } else if (current && key === "d") current.opacity = Math.max(0,Math.min(1,Number(parts[0])||1));
    else if (current && key === "Tr") current.opacity = 1-Math.max(0,Math.min(1,Number(parts[0])||0));
  }
  return new Map([...definitions].map(([name,item]) => [name,new THREE.MeshPhysicalMaterial({
    color: item.color, roughness: item.roughness, metalness: item.metalness,
    transparent: item.opacity < 1, opacity: item.opacity, side: THREE.DoubleSide,
    clearcoat: .35
  })]));
}

const SURFACE_TEXTURE_FILES = [
  "cessna152-livery.svg",
  "cessna152-metal.svg",
  "cessna152-rubber.svg",
  "cessna152-cabin.svg"
];
let surfaceTexturePromise = null;

async function loadSurfaceTextures() {
  if (!surfaceTexturePromise) {
    surfaceTexturePromise = (async () => {
      const textureLoader = new THREE.TextureLoader();
      const root = new URL("./assets/aircraft/cessna-152/textures/", import.meta.url);
      const [livery, metal, rubber, cabin] = await Promise.all(
        SURFACE_TEXTURE_FILES.map(file =>
          textureLoader.loadAsync(new URL(file, root).href)
        )
      );
      const textures = { livery, metal, rubber, cabin };
      for (const texture of Object.values(textures)) {
        // GLTF UVs use their native image orientation. TextureLoader defaults
        // flipY=true, so disable it to keep every authored UV island aligned.
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.anisotropy = 8;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.userData.sharedFlightAssetTexture = true;
        texture.needsUpdate = true;
      }
      return textures;
    })();
  }
  return surfaceTexturePromise;
}

function applyCessnaSurfaceTextures(model, textures) {
  const surfaces = {
    Oil_Painting: { texture: textures.livery, asset: SURFACE_TEXTURE_FILES[0], roughness: .62, metalness: .04 },
    Metal_01_Material: { texture: textures.metal, asset: SURFACE_TEXTURE_FILES[1], roughness: .44, metalness: .32 },
    Steel: { texture: textures.metal, asset: SURFACE_TEXTURE_FILES[1], roughness: .38, metalness: .48 },
    Elastic_Rubber: { texture: textures.rubber, asset: SURFACE_TEXTURE_FILES[2], roughness: .94, metalness: 0 },
    "Material.002": { texture: textures.cabin, asset: SURFACE_TEXTURE_FILES[3], roughness: .84, metalness: .03 }
  };
  const applied = new Set();
  const bindings = [];
  model.traverse(object => {
    if (!object.isMesh) return;
    const candidateNames = [];
    for (let node = object; node && node !== model; node = node.parent) {
      if (node.name) candidateNames.push(node.name);
      if (node.geometry?.name) candidateNames.push(node.geometry.name);
    }
    const normalizeSurfaceName = value =>
      String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const surfaceName = Object.keys(surfaces).find(name => {
      const normalizedName = normalizeSurfaceName(name);
      return candidateNames.some(candidate => {
        const normalizedCandidate = normalizeSurfaceName(candidate);
        return normalizedCandidate === normalizedName ||
          normalizedCandidate.startsWith(normalizedName);
      });
    });
    const surface = surfaceName ? surfaces[surfaceName] : null;
    if (!surface) {
      bindings.push({ mesh: object.name || "(unnamed mesh)", texture: null, candidates: candidateNames });
      return;
    }
    const decorate = original => {
      const material = original?.clone
        ? original.clone()
        : new THREE.MeshStandardMaterial();
      material.map = surface.texture;
      material.color.set(0xffffff);
      material.roughness = surface.roughness;
      material.metalness = surface.metalness;
      material.side = THREE.DoubleSide;
      if ("clearcoat" in material) material.clearcoat = surface.metalness < .1 ? .28 : .12;
      material.needsUpdate = true;
      return material;
    };
    object.material = Array.isArray(object.material)
      ? object.material.map(decorate)
      : decorate(object.material);
    object.userData.surfaceTexture = surface.asset;
    bindings.push({ mesh: object.name || "(unnamed mesh)", group: surfaceName, texture: surface.asset });
    applied.add(surface.asset);
  });
  model.userData.surfaceTextures = [...applied].sort();
  model.userData.surfaceTextureBindings = bindings;
  model.userData.surfaceTextureStatus = applied.size === SURFACE_TEXTURE_FILES.length
    ? "complete"
    : "partial";
  return model.userData.surfaceTextures;
}

function applyFallbackSurfaceColours(model) {
  const fallback = {
    Oil_Painting: 0xe7edf0,
    Metal_01_Material: 0xc4cdd2,
    Steel: 0xaeb9bf,
    Elastic_Rubber: 0x252b2f,
    "Material.002": 0x394750
  };
  model.traverse(object => {
    if (!object.isMesh || !(object.name in fallback)) return;
    const decorate = original => {
      const material = original?.clone ? original.clone() : new THREE.MeshStandardMaterial();
      material.color.setHex(fallback[object.name]);
      material.roughness = object.name === "Elastic_Rubber" ? .94 : .7;
      material.metalness = object.name === "Steel" ? .42 : .04;
      material.needsUpdate = true;
      return material;
    };
    object.material = Array.isArray(object.material)
      ? object.material.map(decorate)
      : decorate(object.material);
  });
  model.userData.surfaceTextures = [];
  model.userData.surfaceTextureStatus = "colour-fallback";
}

async function loadGlbModel(url, assetVariant) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url.href);
  const model = gltf.scene || gltf.scenes?.[0];
  if (!model) throw new Error("The Cessna GLB did not contain a scene.");

  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const measured = [dimensions.x, dimensions.y, dimensions.z];
  const expected = [10.144836, 2.557312, 7.392578];
  if (measured.some((value, index) =>
    !Number.isFinite(value) || Math.abs(value - expected[index]) > 0.15
  )) {
    throw new Error(
      "Cessna GLB bounds do not match the metre-scale aircraft manifest: " +
      measured.map(value => value.toFixed(3)).join(" × ") + " m"
    );
  }

  model.name = assetVariant === "backup-glb"
    ? "Cessna 152 · backup GLB"
    : "Cessna 152 · supplied GLB";
  model.userData.sourceFormat = "glb";
  model.userData.transformBaked = true;
  model.userData.assetVariant = assetVariant;
  model.userData.measuredDimensionsMetres = {
    wingspan: dimensions.x,
    height: dimensions.y,
    length: dimensions.z
  };
  model.userData.sourceUrl = url.href;
  model.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    object.frustumCulled = false;
  });
  try {
    const textures = await loadSurfaceTextures();
    applyCessnaSurfaceTextures(model, textures);
  } catch (error) {
    console.warn("Cessna surface textures could not be loaded; applying bright material-colour fallbacks.", error);
    applyFallbackSurfaceColours(model);
  }
  return model;
}

async function loadPrimaryModel() {
  const primaryGlb = new URL("./assets/aircraft/cessna-152/cessna152.glb", import.meta.url);
  try {
    return await loadGlbModel(primaryGlb, "primary-glb");
  } catch (error) {
    console.warn("Primary Cessna GLB failed validation or loading; trying the independent backup URL.", error);
  }

  const backupGlb = new URL("./assets/aircraft/cessna-152/cessna152-backup.glb", import.meta.url);
  try {
    return await loadGlbModel(backupGlb, "backup-glb");
  } catch (error) {
    console.warn("Backup Cessna GLB could not be loaded; trying the legacy OBJ package.", error);
  }

  const suppliedObj = new URL("./assets/aircraft/cessna-152/cessna+152(2).obj", import.meta.url);
  try {
    const response = await fetch(suppliedObj, { cache: "force-cache" });
    if (response.ok) {
      const objText = await response.text();
      const suppliedMtl = new URL("./assets/aircraft/cessna-152/cessna+152(2).mtl", import.meta.url);
      let library = null;
      try {
        const mtlResponse = await fetch(suppliedMtl, { cache: "force-cache" });
        if (mtlResponse.ok) library = parseMtl(await mtlResponse.text());
      } catch (_) {}
      const model = parseObj(objText, library);
      model.name = "Cessna 152 · supplied legacy OBJ model";
      model.userData.sourceFormat = "obj";
      model.userData.transformBaked = false;
      model.userData.assetVariant = "legacy-obj";
      return model;
    }
  } catch (error) {
    console.warn("Optional supplied Cessna OBJ could not be loaded; trying packaged model fragments.", error);
  }

  const legacyModel = parseObj(await readCompressedObj());
  legacyModel.userData.sourceFormat = "obj";
  legacyModel.userData.transformBaked = false;
  legacyModel.userData.assetVariant = "compressed-obj";
  return legacyModel;
}

function materialFor(name) {
  const key = String(name || "").toLowerCase();
  if (key.includes("rubber")) {
    return new THREE.MeshPhysicalMaterial({ color: 0x171a1c, roughness: .88, metalness: .02 });
  }
  if (key.includes("steel") || key.includes("metal")) {
    return new THREE.MeshPhysicalMaterial({ color: 0xb8c4c8, roughness: .3, metalness: .72, clearcoat: .35 });
  }
  if (key.includes("oil") || key.includes("paint")) {
    return new THREE.MeshPhysicalMaterial({ color: 0xe7e9e4, roughness: .38, metalness: .12, clearcoat: .72, clearcoatRoughness: .22 });
  }
  return new THREE.MeshPhysicalMaterial({ color: 0xb8c3c6, roughness: .46, metalness: .24, clearcoat: .25 });
}

function parseObj(source, materialLibrary = null) {
  const positions = [[0,0,0]];
  const uvs = [[0,0]];
  const normals = [[0,1,0]];
  const buckets = new Map();
  let objectName = "Cessna 152";
  let materialName = "Oil_Painting";
  const getBucket = () => {
    const key = objectName + "::" + materialName;
    if (!buckets.has(key)) buckets.set(key, { name:key, positions:[], uvs:[], normals:[], hasNormals:true });
    return buckets.get(key);
  };
  const resolveIndex = (value, length) => {
    const index = Number(value);
    return index < 0 ? length + index : index;
  };
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    const command = parts.shift();
    if (command === "v") positions.push(parts.slice(0,3).map(Number));
    else if (command === "vt") uvs.push(parts.slice(0,2).map(Number));
    else if (command === "vn") normals.push(parts.slice(0,3).map(Number));
    else if (command === "o" || command === "g") objectName = parts.join(" ") || "Cessna 152";
    else if (command === "usemtl") materialName = parts.join(" ") || "Oil_Painting";
    else if (command === "f") {
      const refs = parts.map(token => {
        const [v,vt,vn] = token.split("/");
        return {
          p:positions[resolveIndex(v, positions.length)],
          uv:vt ? uvs[resolveIndex(vt, uvs.length)] : null,
          n:vn ? normals[resolveIndex(vn, normals.length)] : null
        };
      });
      const bucket = getBucket();
      for (let i=1; i<refs.length-1; i++) {
        for (const vertex of [refs[0], refs[i], refs[i+1]]) {
          bucket.positions.push(...vertex.p);
          if (vertex.uv) bucket.uvs.push(...vertex.uv);
          else bucket.uvs.push(0,0);
          if (vertex.n) bucket.normals.push(...vertex.n);
          else { bucket.hasNormals=false; bucket.normals.push(0,0,0); }
        }
      }
    }
  }
  const root = new THREE.Group();
  root.name = "Cessna 152 · supplied OBJ model";
  for (const bucket of buckets.values()) {
    if (!bucket.positions.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(bucket.positions,3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(bucket.uvs,2));
    if (bucket.hasNormals) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(bucket.normals,3));
    else geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const assigned = materialLibrary && materialLibrary.get(bucket.name.split("::")[1]);
    const mesh = new THREE.Mesh(geometry, assigned || materialFor(bucket.name.split("::")[1]));
    mesh.name = bucket.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  if (!root.children.length) throw new Error("Cessna 152 OBJ did not contain any mesh faces.");
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const vertices = root.children.reduce((sum,mesh)=>sum+(mesh.geometry?.getAttribute("position")?.count||0),0);
  if (vertices < 60 || !Number.isFinite(size.x+size.y+size.z) || Math.max(size.x,size.y,size.z) < .2) {
    throw new Error("Cessna 152 OBJ contains no usable aircraft geometry.");
  }
  return root;
}

function addCockpitGlazing(root) {
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x93c9dd, roughness: .09, metalness: .08, transparent: true,
    opacity: .22, transmission: .68, thickness: .035, ior: 1.42,
    clearcoat: 1, side: THREE.DoubleSide, depthWrite: false
  });
  const frame = new THREE.MeshStandardMaterial({ color: 0xd9ded9, roughness:.48, metalness:.18 });
  const canopy = new THREE.Group();
  canopy.name = "Cessna 152 windshield glazing";
  // Forward windshield panes and a slim centre mullion. They sit above the
  // source cockpit shell and remain transparent to preserve the outside view.
  for (const side of [-1,1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(.145,.215), glass);
    pane.position.set(side*.073,.205,.315);
    pane.rotation.x = -.12;
    canopy.add(pane);
    const post = new THREE.Mesh(new THREE.BoxGeometry(.012,.25,.018), frame);
    post.position.set(side*.151,.205,.315);
    post.rotation.x = -.12;
    canopy.add(post);
  }
  const centre = new THREE.Mesh(new THREE.BoxGeometry(.012,.24,.02), frame);
  centre.position.set(0,.205,.325);
  canopy.add(centre);
  root.add(canopy);
}

function addAnimatedHardware(root) {
  root.traverse(object=>{
    if(object.name.startsWith("Cube.001::"))object.visible=false;
  });
  const propeller = new THREE.Group();
  propeller.name = "Cessna 152 animated propeller";
  propeller.position.set(0,-.012,.79);
  const bladeMaterial = new THREE.MeshPhysicalMaterial({ color:0x20262a, roughness:.32, metalness:.36, clearcoat:.55 });
  const tipMaterial = new THREE.MeshStandardMaterial({ color:0xf0d57a, roughness:.38, metalness:.12 });
  for (let i=0;i<2;i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(.055,.58,.018), bladeMaterial);
    blade.position.y = i===0?.30:-.30;
    blade.rotation.z = i===0?-.085:Math.PI-.085;
    propeller.add(blade);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(.06,.055,.02),tipMaterial);
    tip.position.y = i===0?.56:-.56;
    propeller.add(tip);
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(.052,16,12),new THREE.MeshStandardMaterial({color:0xbac5c8,metalness:.8,roughness:.22}));
  propeller.add(hub);
  root.add(propeller);

  const doorPivot = new THREE.Group();
  doorPivot.name = "Cessna 152 passenger door hinge";
  doorPivot.position.set(-.17,.06,.04);
  const door = new THREE.Mesh(new THREE.BoxGeometry(.014,.23,.33),new THREE.MeshPhysicalMaterial({color:0xd8ded9,roughness:.42,metalness:.12}));
  door.position.set(-.006,.025,-.015);
  doorPivot.add(door);
  root.add(doorPivot);

  const navLights = [];
  for (const side of [-1,1]) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(.025,12,8),new THREE.MeshBasicMaterial({color:side<0?0xff3344:0x36e58c}));
    light.position.set(side*.5,.02,-.04);
    root.add(light);
    navLights.push(light);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(.026,12,8),new THREE.MeshBasicMaterial({color:0xff3544}));
  beacon.position.set(0,.42,-.25);
  root.add(beacon);
  const strobes=[];
  for(const side of [-1,1]){
    const strobe=new THREE.Mesh(new THREE.SphereGeometry(.023,10,8),new THREE.MeshBasicMaterial({color:0xffffff}));
    strobe.position.set(side*.52,.045,-.055);
    root.add(strobe);strobes.push(strobe);
  }
  const landing = new THREE.SpotLight(0xfff0c7,0,24,Math.PI/7,.45,1.2);
  landing.position.set(0,-.08,.58);
  landing.target.position.set(0,-.12,5);
  root.add(landing);
  root.add(landing.target);

  return {
    propeller, doorPivot, navLights, beacon, landing, strobes,
    update(dt,state={}) {
      const running = state.engineRunning !== false;
      const rpm = running ? Math.max(0,Number(state.rpm)||0) : 0;
      if (running && state.magnetos !== false && state.fuelValve !== false) {
        propeller.rotation.z += dt * rpm * Math.PI * 2 / 60;
      }
      doorPivot.rotation.y = THREE.MathUtils.damp(doorPivot.rotation.y,state.doorOpen?-.95:0,7,dt);
      for (const light of navLights) light.visible = Boolean(state.navLights);
      beacon.visible = Boolean(state.beaconLights) && Math.sin((state.time||0)*9)>-.55;
      for(const strobe of strobes)strobe.visible=Boolean(state.strobeLights)&&Math.sin((state.time||0)*19)>.93;
      landing.intensity = state.landingLights ? 5 : 0;
      landing.visible = Boolean(state.landingLights);
    }
  };
}

export async function loadCessna152() {
  if (!modelPromise) modelPromise = loadPrimaryModel();
  const mesh = await modelPromise;
  const isBakedGlb = mesh.userData?.transformBaked === true;

  const root = new THREE.Group();
  root.name = "Cessna 152";
  root.add(mesh);

  // The GLB already contains the exact OBJ scale and translation recorded in
  // aircraft.json. Keep its vertices untouched. Legacy appendages were authored
  // in the old OBJ's source space, so place them in a separate transformed group.
  let attachmentParent = mesh;
  if (isBakedGlb) {
    attachmentParent = new THREE.Group();
    attachmentParent.name = "Cessna 152 · source-space appendages";
    attachmentParent.scale.setScalar(3.06);
    attachmentParent.position.set(0, 1.315, 1.31);
    root.add(attachmentParent);
  } else {
    mesh.scale.setScalar(3.06);
    mesh.position.set(0, 1.315, 1.31);
  }

  addCockpitGlazing(attachmentParent);
  const hardware = addAnimatedHardware(attachmentParent);
  root.updateMatrixWorld(true);

  let contactGeometry;
  let noseGear=null;
  if(isBakedGlb){
    const measuredMainWheels=findCessna152MainWheelBounds(root);
    contactGeometry=createCessna152ContactGeometry(measuredMainWheels,2.85);
    noseGear=addCessnaNoseGear(root,contactGeometry.noseWheel);
  }else{
    const bounds=new THREE.Box3().setFromObject(mesh);
    contactGeometry={contactPoints:createTricycleContactPoints(bounds),cgZ:0,noseWheel:null};
  }
  const contactPoints=contactGeometry.contactPoints;

  return {
    group: root,
    contactPoints,
    contactCGZ:contactGeometry.cgZ,
    propeller: hardware.propeller,
    engineFans: [],
    wheels: noseGear?[noseGear.wheel]:[],
    noseWheel: noseGear?.wheel || null,
    flaps: [],
    ailerons: [],
    elevator: null,
    rudder: null,
    gearParts: noseGear?[noseGear.strut]:[],
    spec: aircraftCatalog.cessna152,
    type: "cessna152",
    modelSource: mesh.userData?.assetVariant || mesh.userData?.sourceFormat || "unknown",
    modelDimensionsMetres: mesh.userData?.measuredDimensionsMetres || null,
    textureAssets: mesh.userData?.surfaceTextures || [],
    textureStatus: mesh.userData?.surfaceTextureStatus || "legacy-materials",
    textureMeshBindings: mesh.userData?.surfaceTextureBindings || [],
    attachmentStatus: isBakedGlb ? "measured-main-gear-plus-authored-nose-gear" : "legacy",
    update(dt, state = {}) {
      hardware.update(dt, state);
      const surfaces = state.surfaces || {};
      if(noseGear?.wheel){
        noseGear.wheel.rotation.set(
          Number(state.wheelsRotation)||0,
          Math.max(-1,Math.min(1,Number(surfaces.steering)||0))*.58,
          0
        );
      }
      for (const object of mesh.children) {
        if (/aileron|elevator|rudder/i.test(object.name)) {
          object.rotation.x = THREE.MathUtils.damp(
            object.rotation.x, (surfaces.pitch || 0) * .08, 5, dt
          );
        }
      }
    }
  };
}
