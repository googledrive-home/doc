// SPDX-License-Identifier: MIT
// Browser-facing typed-array facade for the Box3D WebAssembly build.
// Keep gameplay units in metres, m/s, kilograms and newtons.
const STATE_FLOATS = 14;
const RAY_FLOATS = 8;

export async function loadBox3DPhysics(options = {}) {
  const buildTag='20261130-vehicle-physics-2';
  const locateFile = options.locateFile || ((file, baseUrl) => {
    const url=new URL(file,baseUrl||import.meta.url);
    if(String(file).endsWith('.wasm'))url.searchParams.set('v',buildTag);
    return url.href;
  });
  const wasmLoader = await import('./box3d-physics-wasm.mjs?v=20261130-vehicle-physics-2');
  const Module = await wasmLoader.default({ locateFile });
  if (!(Module.HEAPF32 instanceof Float32Array) || !(Module.HEAP32 instanceof Int32Array)) {
    throw new Error('Box3D WebAssembly is missing its exported HEAPF32/HEAP32 memory views.');
  }
  const bind = (name, args, result = 'number') => Module.cwrap(name, result, args);

  const createWorldNative = bind('ow_physics_create_world', ['number', 'number', 'number']);
  const destroyWorldNative = bind('ow_physics_destroy_world', ['number'], 'void');
  const createBoxNative = bind('ow_physics_create_box_body',
    ['number','number','number','number','number','number','number','number','number','number','number','number']);
  const createSphereNative = bind('ow_physics_create_sphere_body',
    ['number','number','number','number','number','number','number','number','number']);
  const setGearShapeNative = bind('ow_physics_set_gear_contact_shape', ['number','number','number','number','number','number','number','number','number','number']);
  const addSphereNative = bind('ow_physics_add_sphere_shape',
    ['number','number','number','number','number','number','number','number','number']);
  const destroyBodyNative = bind('ow_physics_destroy_body', ['number','number']);
  const applyForceNative = bind('ow_physics_apply_force', ['number','number','number','number','number']);
  const applyTorqueNative = bind('ow_physics_apply_torque', ['number','number','number','number','number']);
  const setDampingNative = bind('ow_physics_set_body_damping', ['number','number','number','number']);
  const setVelocityNative = bind('ow_physics_set_body_velocity',
    ['number','number','number','number','number','number','number','number']);
  const setTransformNative = bind('ow_physics_set_body_transform',
    ['number','number','number','number','number','number','number','number','number']);
  const getStateNative = bind('ow_physics_get_body_state', ['number','number','number']);
  const getInterpolatedStateNative = bind('ow_physics_get_body_state_interpolated', ['number','number','number']);
  const stepWorldNative = bind('ow_physics_step_world', ['number','number']);
  const stepForcesNative = bind('ow_physics_step_body_forces',
    ['number','number','number','number','number','number','number','number','number']);
  const stepCarNative = bind('ow_physics_step_car',
    ['number','number','number','number','number','number','number']);
  const rayNative = bind('ow_physics_cast_ray',
    ['number','number','number','number','number','number','number','number']);
  const contactNative = bind('ow_physics_get_contact_counts', ['number','number']);

  const statePointer = Module._malloc(STATE_FLOATS * Float32Array.BYTES_PER_ELEMENT);
  const rayPointer = Module._malloc(RAY_FLOATS * Float32Array.BYTES_PER_ELEMENT);
  const contactPointer = Module._malloc(3 * Int32Array.BYTES_PER_ELEMENT);
  if (!statePointer || !rayPointer || !contactPointer) {
    if (statePointer) Module._free(statePointer);
    if (rayPointer) Module._free(rayPointer);
    if (contactPointer) Module._free(contactPointer);
    throw new Error('Unable to allocate Box3D WebAssembly transfer buffers.');
  }

  let disposed = false;
  const gearDefinitions = new Map();
  const check = () => {
    if (disposed) throw new Error('Box3D WebAssembly runtime has been disposed.');
  };

  return {
    module: Module,

    createWorld(gravity = { x: 0, y: -9.81, z: 0 }) {
      check();
      return createWorldNative(gravity.x, gravity.y, gravity.z);
    },

    destroyWorld(world) {
      check();
      if (world) destroyWorldNative(world);
    },

    createBox(world, spec) {
      check();
      return createBoxNative(world, spec.x, spec.y, spec.z, spec.yaw || 0,
        spec.halfX, spec.halfY, spec.halfZ, spec.density || 0,
        spec.friction ?? 0.8, spec.restitution ?? 0.02, spec.dynamic ? 1 : 0);
    },

    createSphere(world, spec) {
      check();
      return createSphereNative(world, spec.x, spec.y, spec.z, spec.radius,
        spec.density || 0, spec.friction ?? 0.8, spec.restitution ?? 0.02,
        spec.dynamic ? 1 : 0);
    },

    addSphere(world, body, spec) {
      check();
      return addSphereNative(world, body, spec.x, spec.y, spec.z, spec.radius,
        spec.density || 0, spec.friction ?? 0.8, spec.restitution ?? 0.02) !== 0;
    },

    createCar(world, x, y, z, yaw = 0, vehicleType = 'car') {
      check();
      const type=String(vehicleType||'car').toLowerCase();
      const profiles={
        car:{halfX:1.02,halfY:.43,halfZ:2.15,mass:1350,wheelRadius:.34},
        sedan:{halfX:1.02,halfY:.43,halfZ:2.15,mass:1350,wheelRadius:.34},
        taxi:{halfX:1.04,halfY:.45,halfZ:2.18,mass:1450,wheelRadius:.35},
        police:{halfX:1.06,halfY:.48,halfZ:2.2,mass:1550,wheelRadius:.36},
        sports:{halfX:1.02,halfY:.39,halfZ:2.24,mass:1420,wheelRadius:.33},
        electric:{halfX:1.04,halfY:.45,halfZ:2.18,mass:1680,wheelRadius:.35},
        suv:{halfX:1.1,halfY:.62,halfZ:2.42,mass:2250,wheelRadius:.42},
        pickup:{halfX:1.12,halfY:.62,halfZ:2.55,mass:2450,wheelRadius:.43},
        van:{halfX:1.18,halfY:.78,halfZ:2.85,mass:2950,wheelRadius:.44},
        ambulance:{halfX:1.2,halfY:.8,halfZ:2.92,mass:3300,wheelRadius:.45},
        truck:{halfX:1.3,halfY:.92,halfZ:3.55,mass:6800,wheelRadius:.49},
        garbage:{halfX:1.34,halfY:1.05,halfZ:3.8,mass:8200,wheelRadius:.5},
        fire:{halfX:1.34,halfY:1.02,halfZ:3.95,mass:8500,wheelRadius:.5},
        bus:{halfX:1.3,halfY:1.25,halfZ:4.85,mass:10500,wheelRadius:.52},
        coach:{halfX:1.35,halfY:1.38,halfZ:5.55,mass:13500,wheelRadius:.54}
      };
      const profile=profiles[type]||profiles.car;
      const {halfX,halfY,halfZ,mass,wheelRadius}=profile;
      const offsetY=halfY+wheelRadius-.02,density=mass/(8*halfX*halfY*halfZ);
      const body=createBoxNative(world,x,y+offsetY,z,yaw,halfX,halfY,halfZ,density,.78,.005,1);
      if(!body)return 0;
      setDampingNative(world,body,.045,.82);
      const wheel={radius:wheelRadius,density:0,friction:.92,restitution:0};
      const wheelX=halfX*.72,wheelY=-halfY+.08,wheelZ=halfZ*.66;
      const placements=[
        {x:-wheelX,y:wheelY,z:-wheelZ},{x:wheelX,y:wheelY,z:-wheelZ},
        {x:-wheelX,y:wheelY,z:wheelZ},{x:wheelX,y:wheelY,z:wheelZ}
      ];
      for(const position of placements){
        if(!addSphereNative(world,body,position.x,position.y,position.z,wheel.radius,
          wheel.density,wheel.friction,wheel.restitution)){
          destroyBodyNative(world,body);return 0;
        }
      }
      return {body,offsetY};
    },

    createAircraft(world, kind, type, x, y, z, yaw = 0) {
      check();
      const presets = kind === 'helicopter'
        ? { halfX: 1.9, halfY: 0.68, halfZ: 4.6, mass: String(type).toLowerCase().includes('rescue') ? 2600 : 1750, offsetY: 0.88 }
        : type === 'boeing737'
          ? { halfX: 17.8, halfY: 1.35, halfZ: 19.5, mass: 62000, offsetY: 1.9 }
          : type === 'f16'
            ? { halfX: 5.1, halfY: 0.72, halfZ: 7.8, mass: 9200, offsetY: 1.0 }
            : { halfX: 7.8, halfY: 0.76, halfZ: 5.6, mass: 1110, offsetY: 1.2 };
      const volume = 8 * presets.halfX * presets.halfY * presets.halfZ;
      const density = presets.mass / volume;
      const body = createBoxNative(world, x, y + presets.offsetY, z, yaw,
        presets.halfX, presets.halfY, presets.halfZ, density, 0.55, 0.01, 1);
      if (!body) return 0;
      setDampingNative(world, body, kind === 'helicopter' ? 0.10 : 0.035,
        kind === 'helicopter' ? 0.10 : type === 'boeing737' ? 0.035 : type === 'f16' ? 0.07 : 0.06);
      const gear = kind === 'helicopter'
        ? [{ x: -.78, y: -.46, z: -1.65, radius: .15 }, { x: .78, y: -.46, z: -1.65, radius: .15 },
           { x: -.78, y: -.46, z: 1.65, radius: .15 }, { x: .78, y: -.46, z: 1.65, radius: .15 }]
        : type === 'boeing737'
          ? [{ x: -3.4, y: -2.15, z: -10.0, radius: .38 }, { x: 3.4, y: -2.15, z: -10.0, radius: .38 },
             { x: -3.4, y: -2.15, z: 3.5, radius: .38 }, { x: 3.4, y: -2.15, z: 3.5, radius: .38 },
             { x: 0, y: -2.15, z: 14.0, radius: .30 }]
          : type === 'f16'
            ? [{ x: -1.25, y: -1.0, z: -2.4, radius: .22 }, { x: 1.25, y: -1.0, z: -2.4, radius: .22 },
               { x: 0, y: -1.0, z: 4.8, radius: .22 }]
            : [{ x: -.85, y: -1.15, z: 1.15, radius: .23 }, { x: .85, y: -1.15, z: 1.15, radius: .23 },
               { x: 0, y: -1.15, z: -4.05, radius: .21 }];
      let gearReady = true;
      gear.forEach((point,index)=>{
        if(!setGearShapeNative(world,body,index,1,point.x,point.y,point.z,
          point.radius,.72,.02))gearReady=false;
      });
      if(!gearReady){destroyBodyNative(world,body);return 0;}
      gearDefinitions.set(`${world}:${body}`,gear);
      return body;
    },

    setAircraftGear(world,body,deployed) {
      check();
      const gear=gearDefinitions.get(`${world}:${body}`);
      if(!gear)return false;
      let ok=true;
      gear.forEach((point,index)=>{
        if(!setGearShapeNative(world,body,index,deployed?1:0,point.x,point.y,point.z,
          point.radius,.72,.02))ok=false;
      });
      return ok;
    },

    destroyBody(world, body) {
      check();
      gearDefinitions.delete(`${world}:${body}`);
      return destroyBodyNative(world, body) !== 0;
    },

    applyForce(world, body, x, y, z) {
      check();
      return applyForceNative(world, body, x, y, z) !== 0;
    },

    applyTorque(world, body, x, y, z) {
      check();
      return applyTorqueNative(world, body, x, y, z) !== 0;
    },

    setDamping(world, body, linear, angular) {
      check();
      return setDampingNative(world, body, linear, angular) !== 0;
    },

    setVelocity(world, body, linear, angular = { x: 0, y: 0, z: 0 }) {
      check();
      return setVelocityNative(world, body, linear.x, linear.y, linear.z,
        angular.x, angular.y, angular.z) !== 0;
    },

    setTransform(world, body, position, quaternion) {
      check();
      return setTransformNative(world, body, position.x, position.y, position.z,
        quaternion.x, quaternion.y, quaternion.z, quaternion.w) !== 0;
    },

    readBodyState(world, body) {
      check();
      if (!getStateNative(world, body, statePointer)) return null;
      const start = statePointer >>> 2;
      const values = Module.HEAPF32.subarray(start, start + STATE_FLOATS);
      return {
        position: { x: values[0], y: values[1], z: values[2] },
        quaternion: { x: values[3], y: values[4], z: values[5], w: values[6] },
        velocity: { x: values[7], y: values[8], z: values[9] },
        angularVelocity: { x: values[10], y: values[11], z: values[12] },
        mass: values[13]
      };
    },

    readInterpolatedBodyState(world, body) {
      check();
      if (!getInterpolatedStateNative(world, body, statePointer)) return null;
      const start = statePointer >>> 2;
      const values = Module.HEAPF32.subarray(start, start + STATE_FLOATS);
      return {
        position: { x: values[0], y: values[1], z: values[2] },
        quaternion: { x: values[3], y: values[4], z: values[5], w: values[6] },
        velocity: { x: values[7], y: values[8], z: values[9] },
        angularVelocity: { x: values[10], y: values[11], z: values[12] },
        mass: values[13]
      };
    },

    stepWorld(world, dt) {
      check();
      return stepWorldNative(world, dt);
    },

    stepBodyForces(world, body, dt, force, torque) {
      check();
      return stepForcesNative(world, body, dt, force.x, force.y, force.z,
        torque.x, torque.y, torque.z);
    },

    stepCar(world, body, dt, throttle, steering, brake, grip) {
      check();
      return stepCarNative(world, body, dt, throttle, steering, brake, grip);
    },

    castRay(world, origin, translation) {
      check();
      if (!rayNative(world, origin.x, origin.y, origin.z,
        translation.x, translation.y, translation.z, rayPointer)) return null;
      const start = rayPointer >>> 2;
      const values = Module.HEAPF32.subarray(start, start + RAY_FLOATS);
      return {
        hit: values[0] > 0.5,
        point: { x: values[1], y: values[2], z: values[3] },
        normal: { x: values[4], y: values[5], z: values[6] },
        fraction: values[7]
      };
    },

    getContactCounts(world) {
      check();
      if (!contactNative(world, contactPointer)) return null;
      const start = contactPointer >>> 2;
      const values = Module.HEAP32.subarray(start, start + 3);
      return { begin: values[0], end: values[1], hit: values[2] };
    },

    dispose() {
      if (disposed) return;
      Module._free(statePointer);
      Module._free(rayPointer);
      Module._free(contactPointer);
      disposed = true;
    }
  };
}
