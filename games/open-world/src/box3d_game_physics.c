// SPDX-License-Identifier: MIT
// Adapter boundary between game code and Box3D's supported public C API.
#include "box3d_game_physics.h"
#include <box3d/box3d.h>
#include <box3d/collision.h>
#include <math.h>
#include <stdbool.h>
#include <stddef.h>
#include <string.h>
#define OW_MAX_WORLDS 8
#define OW_MAX_BODIES_PER_WORLD 2048
#define OW_FIXED_STEP (1.0f/60.0f)
#define OW_SUB_STEPS 4
#define OW_MAX_FRAME_DELTA 0.25f
typedef struct OwBodySlot {
    b3BodyId id;
    b3ShapeId gear_shapes[6];
    b3Pos previous_position;
    b3Quat previous_rotation;
    bool used;
} OwBodySlot;
typedef struct OwWorldSlot {
    b3WorldId id;
    float accumulator;
    bool used;
    OwBodySlot bodies[OW_MAX_BODIES_PER_WORLD];
} OwWorldSlot;
static OwWorldSlot g_worlds[OW_MAX_WORLDS];
static bool ow_finite(float value){return isfinite(value)!=0;}
static float ow_clamp(float v,float lo,float hi){return v<lo?lo:(v>hi?hi:v);}
static OwWorldSlot* ow_get_world(uint32_t h){
    if(h==0||h>OW_MAX_WORLDS)return NULL;
    OwWorldSlot* s=&g_worlds[h-1];
    return s->used&&b3World_IsValid(s->id)?s:NULL;
}
static OwBodySlot* ow_get_body(OwWorldSlot* w,uint32_t h){
    if(!w||h==0||h>OW_MAX_BODIES_PER_WORLD)return NULL;
    OwBodySlot* s=&w->bodies[h-1];
    return s->used&&b3Body_IsValid(s->id)?s:NULL;
}
static void ow_capture_previous_states(OwWorldSlot* w){
    if(!w)return;
    for(uint32_t i=0;i<OW_MAX_BODIES_PER_WORLD;++i){
        OwBodySlot* body=&w->bodies[i];
        if(!body->used||!b3Body_IsValid(body->id))continue;
        body->previous_position=b3Body_GetPosition(body->id);
        body->previous_rotation=b3Body_GetRotation(body->id);
    }
}
static uint32_t ow_allocate_body(OwWorldSlot* w,b3BodyId id){
    if(!w||B3_IS_NULL(id))return 0;
    for(uint32_t i=0;i<OW_MAX_BODIES_PER_WORLD;++i){
        if(!w->bodies[i].used){
            OwBodySlot* slot=&w->bodies[i];
            slot->id=id;
            slot->previous_position=b3Body_GetPosition(id);
            slot->previous_rotation=b3Body_GetRotation(id);
            slot->used=true;
            return i+1;
        }
    }
    b3DestroyBody(id);return 0;
}
static b3Quat ow_yaw_quaternion(float yaw){
    b3Quat q={{0.0f,sinf(yaw*.5f),0.0f},cosf(yaw*.5f)};return q;
}
static b3ShapeDef ow_shape_definition(float density,float friction,float restitution){
    b3ShapeDef d=b3DefaultShapeDef();d.density=density;
    d.baseMaterial.friction=ow_clamp(friction,0.0f,1.5f);
    d.baseMaterial.restitution=ow_clamp(restitution,0.0f,1.0f);return d;
}
uint32_t ow_physics_create_world(float gx,float gy,float gz){
    if(!ow_finite(gx)||!ow_finite(gy)||!ow_finite(gz))return 0;
    for(uint32_t i=0;i<OW_MAX_WORLDS;++i){
        OwWorldSlot* s=&g_worlds[i];if(s->used)continue;
        b3WorldDef d=b3DefaultWorldDef();d.gravity=(b3Vec3){gx,gy,gz};
        d.enableContinuous=true;d.enableSleep=true;
        s->id=b3CreateWorld(&d);if(B3_IS_NULL(s->id))return 0;
        s->accumulator=0.0f;memset(s->bodies,0,sizeof(s->bodies));s->used=true;return i+1;
    }return 0;
}
void ow_physics_destroy_world(uint32_t h){
    if(h==0||h>OW_MAX_WORLDS)return;OwWorldSlot* s=&g_worlds[h-1];
    if(!s->used)return;b3DestroyWorld(s->id);memset(s,0,sizeof(*s));
}
uint32_t ow_physics_create_box_body(uint32_t wh,float x,float y,float z,float yaw,
    float hx,float hy,float hz,float density,float friction,float restitution,int dynamic_body){
    OwWorldSlot* w=ow_get_world(wh);
    if(!w||!ow_finite(x)||!ow_finite(y)||!ow_finite(z)||!ow_finite(yaw)||
       !ow_finite(hx)||!ow_finite(hy)||!ow_finite(hz)||!ow_finite(density)||
       !ow_finite(friction)||!ow_finite(restitution)||hx<=0||hy<=0||hz<=0||density<0)return 0;
    b3BodyDef bd=b3DefaultBodyDef();bd.type=dynamic_body?b3_dynamicBody:b3_staticBody;
    bd.position=(b3Pos){x,y,z};bd.rotation=ow_yaw_quaternion(yaw);
    if(dynamic_body){bd.linearDamping=.025f;bd.angularDamping=.85f;bd.safetyFactor=.25f;bd.enableSleep=false;bd.isAwake=true;}
    b3BodyId id=b3CreateBody(w->id,&bd);if(B3_IS_NULL(id))return 0;
    b3BoxHull box=b3MakeBoxHull(hx,hy,hz);
    b3ShapeDef sd=ow_shape_definition(dynamic_body?density:0.0f,friction,restitution);
    if(B3_IS_NULL(b3CreateHullShape(id,&sd,&box.base))){b3DestroyBody(id);return 0;}
    return ow_allocate_body(w,id);
}
uint32_t ow_physics_create_sphere_body(uint32_t wh,float x,float y,float z,float radius,
    float density,float friction,float restitution,int dynamic_body){
    OwWorldSlot* w=ow_get_world(wh);
    if(!w||!ow_finite(x)||!ow_finite(y)||!ow_finite(z)||!ow_finite(radius)||
       !ow_finite(density)||!ow_finite(friction)||!ow_finite(restitution)||radius<=0||density<0)return 0;
    b3BodyDef bd=b3DefaultBodyDef();bd.type=dynamic_body?b3_dynamicBody:b3_staticBody;
    bd.position=(b3Pos){x,y,z};if(dynamic_body){bd.linearDamping=.025f;bd.angularDamping=.65f;bd.enableSleep=false;}
    b3BodyId id=b3CreateBody(w->id,&bd);if(B3_IS_NULL(id))return 0;
    b3Sphere sphere={b3Vec3_zero,radius};b3ShapeDef sd=ow_shape_definition(dynamic_body?density:0.0f,friction,restitution);
    if(B3_IS_NULL(b3CreateSphereShape(id,&sd,&sphere))){b3DestroyBody(id);return 0;}
    return ow_allocate_body(w,id);
}
int ow_physics_add_sphere_shape(uint32_t wh,uint32_t bh,float x,float y,float z,float radius,
    float density,float friction,float restitution){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||!ow_finite(x)||!ow_finite(y)||!ow_finite(z)||!ow_finite(radius)||
       !ow_finite(density)||!ow_finite(friction)||!ow_finite(restitution)||radius<=0||density<0)return 0;
    b3Sphere sphere={{x,y,z},radius};b3ShapeDef sd=ow_shape_definition(density,friction,restitution);
    return B3_IS_NON_NULL(b3CreateSphereShape(b->id,&sd,&sphere))?1:0;
}
int ow_physics_set_gear_contact_shape(uint32_t wh,uint32_t bh,int index,int enabled,
    float x,float y,float z,float radius,float friction,float restitution){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||index<0||index>=6||!ow_finite(x)||!ow_finite(y)||!ow_finite(z)||
       !ow_finite(radius)||!ow_finite(friction)||!ow_finite(restitution)||radius<=0.0f)return 0;
    b3ShapeId* shape=&b->gear_shapes[index];
    if(enabled){
        if(B3_IS_NON_NULL(*shape)&&b3Shape_IsValid(*shape))return 1;
        b3Sphere sphere={{x,y,z},radius};
        b3ShapeDef def=ow_shape_definition(0.0f,friction,restitution);
        *shape=b3CreateSphereShape(b->id,&def,&sphere);
        return B3_IS_NON_NULL(*shape)?1:0;
    }
    if(B3_IS_NON_NULL(*shape)&&b3Shape_IsValid(*shape)){
        b3DestroyShape(*shape,true);
        memset(shape,0,sizeof(*shape));
    }
    return 1;
}
int ow_physics_destroy_body(uint32_t wh,uint32_t bh){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);if(!b)return 0;
    b3DestroyBody(b->id);memset(b,0,sizeof(*b));return 1;
}
int ow_physics_apply_force(uint32_t wh,uint32_t bh,float x,float y,float z){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||!ow_finite(x)||!ow_finite(y)||!ow_finite(z))return 0;
    b3Body_ApplyForceToCenter(b->id,(b3Vec3){x,y,z},true);return 1;
}
int ow_physics_apply_torque(uint32_t wh,uint32_t bh,float x,float y,float z){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||!ow_finite(x)||!ow_finite(y)||!ow_finite(z))return 0;
    b3Body_ApplyTorque(b->id,(b3Vec3){x,y,z},true);return 1;
}
int ow_physics_set_body_damping(uint32_t wh,uint32_t bh,float linear,float angular){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||!ow_finite(linear)||!ow_finite(angular)||linear<0.0f||angular<0.0f)return 0;
    b3Body_SetLinearDamping(b->id,linear);
    b3Body_SetAngularDamping(b->id,angular);
    return 1;
}
int ow_physics_set_body_velocity(uint32_t wh,uint32_t bh,float vx,float vy,float vz,float wx,float wy,float wz){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||!ow_finite(vx)||!ow_finite(vy)||!ow_finite(vz)||!ow_finite(wx)||!ow_finite(wy)||!ow_finite(wz))return 0;
    b3Body_SetLinearVelocity(b->id,(b3Vec3){vx,vy,vz});
    b3Body_SetAngularVelocity(b->id,(b3Vec3){wx,wy,wz});return 1;
}
int ow_physics_set_body_transform(uint32_t wh,uint32_t bh,float x,float y,float z,float qx,float qy,float qz,float qw){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);
    if(!b||!ow_finite(x)||!ow_finite(y)||!ow_finite(z)||!ow_finite(qx)||!ow_finite(qy)||!ow_finite(qz)||!ow_finite(qw))return 0;
    float n=sqrtf(qx*qx+qy*qy+qz*qz+qw*qw);if(n<1.0e-5f)return 0;
    b3Quat q={{qx/n,qy/n,qz/n},qw/n};
    b3Pos position={x,y,z};
    b3Body_SetTransform(b->id,position,q);
    b->previous_position=position;
    b->previous_rotation=q;
    return 1;
}
int ow_physics_get_body_state(uint32_t wh,uint32_t bh,float* o){
    OwBodySlot* b=ow_get_body(ow_get_world(wh),bh);if(!b||!o)return 0;
    b3Pos p=b3Body_GetPosition(b->id);b3Quat q=b3Body_GetRotation(b->id);
    b3Vec3 v=b3Body_GetLinearVelocity(b->id),w=b3Body_GetAngularVelocity(b->id);
    o[0]=(float)p.x;o[1]=(float)p.y;o[2]=(float)p.z;o[3]=q.v.x;o[4]=q.v.y;o[5]=q.v.z;o[6]=q.s;
    o[7]=v.x;o[8]=v.y;o[9]=v.z;o[10]=w.x;o[11]=w.y;o[12]=w.z;o[13]=b3Body_GetMass(b->id);return 1;
}
static void ow_apply_car_forces(OwBodySlot* b,float throttle,float steering,float brake,float tyre_grip){
    if(!b)return;
    b3Quat q=b3Body_GetRotation(b->id);
    float x=(float)q.v.x,y=(float)q.v.y,z=(float)q.v.z,w=(float)q.s;
    b3Vec3 forward={2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)};
    float forward_length=sqrtf(forward.x*forward.x+forward.z*forward.z);
    if(forward_length<1.0e-5f)return;
    forward.x/=forward_length;forward.y=0.0f;forward.z/=forward_length;
    b3Vec3 right={forward.z,0.0f,-forward.x};
    b3Vec3 velocity=b3Body_GetLinearVelocity(b->id);
    b3Vec3 angular=b3Body_GetAngularVelocity(b->id);
    float forward_speed=velocity.x*forward.x+velocity.z*forward.z;
    float lateral_speed=velocity.x*right.x+velocity.z*right.z;
    float mass=fmaxf(1.0f,(float)b3Body_GetMass(b->id));
    float grip=ow_clamp(tyre_grip,.15f,1.2f);
    float mass_scale=ow_clamp(sqrtf(mass/1350.0f),.82f,3.1f);
    float top_speed=48.0f/powf(mass_scale,.16f);
    float reverse_speed=9.0f/powf(mass_scale,.08f);
    float speed_ratio=ow_clamp(fabsf(forward_speed)/top_speed,0.0f,1.0f);
    float drive=0.0f;
    if(throttle>=0.0f)drive=throttle*mass*5.8f*(1.0f-speed_ratio*speed_ratio);
    else{
        float reverse_ratio=ow_clamp(fabsf(forward_speed)/reverse_speed,0.0f,1.0f);
        drive=throttle*mass*3.2f*(1.0f-reverse_ratio*reverse_ratio);
    }
    float rolling=-forward_speed*mass*.045f;
    float aero_drag=-forward_speed*fabsf(forward_speed)*.48f;
    float braking=brake>0.0f&&fabsf(forward_speed)>.05f
        ?-copysignf(mass*8.8f,forward_speed)*brake:0.0f;
    float max_lateral=grip*mass*9.0f;
    float lateral=ow_clamp(-lateral_speed*mass*4.2f,-max_lateral,max_lateral);
    float longitudinal=drive+rolling+aero_drag+braking;
    b3Vec3 force={forward.x*longitudinal+right.x*lateral,0.0f,
                  forward.z*longitudinal+right.z*lateral};
    b3Body_ApplyForceToCenter(b->id,force,true);
    // Bounded bicycle-model yaw target with angular-rate feedback.
    float wheelbase=ow_clamp(2.5f*mass_scale,2.45f,5.8f);
    float steering_angle=ow_clamp(steering,-1.0f,1.0f)*.52f;
    float target_yaw_rate=forward_speed/wheelbase*tanf(steering_angle);
    target_yaw_rate=ow_clamp(target_yaw_rate,-1.35f,1.35f)*grip;
    float half_length=wheelbase*.82f,half_width=ow_clamp(1.02f*mass_scale,.9f,1.65f);
    float yaw_inertia=mass*(half_length*half_length+half_width*half_width)/3.0f;
    float yaw_torque=ow_clamp((target_yaw_rate-(float)angular.y)*yaw_inertia*4.2f,
        -mass*9.81f*grip*1.25f,mass*9.81f*grip*1.25f);
    b3Body_ApplyTorque(b->id,(b3Vec3){0,yaw_torque,0},true);
}
static int ow_advance(OwWorldSlot* w,float frame_dt,OwBodySlot* controlled,
    float throttle,float steering,float brake,float grip){
    if(!w||!ow_finite(frame_dt)||frame_dt<0)return -1;
    w->accumulator+=fminf(frame_dt,OW_MAX_FRAME_DELTA);int steps=0;
    while(w->accumulator+1.0e-7f>=OW_FIXED_STEP){
        ow_apply_car_forces(controlled,throttle,steering,brake,grip);
        ow_capture_previous_states(w);
        b3World_Step(w->id,OW_FIXED_STEP,OW_SUB_STEPS);
        w->accumulator-=OW_FIXED_STEP;++steps;
    }return steps;
}
int ow_physics_get_body_state_interpolated(uint32_t wh,uint32_t bh,float* o){
    OwWorldSlot* world=ow_get_world(wh);OwBodySlot* body=ow_get_body(world,bh);
    if(!body||!o)return 0;
    b3Pos current_position=b3Body_GetPosition(body->id);
    b3Quat current_rotation=b3Body_GetRotation(body->id);
    float alpha=ow_clamp(world->accumulator/OW_FIXED_STEP,0.0f,1.0f);
    float px=(float)body->previous_position.x,py=(float)body->previous_position.y,pz=(float)body->previous_position.z;
    float cx=(float)current_position.x,cy=(float)current_position.y,cz=(float)current_position.z;
    o[0]=px+(cx-px)*alpha;o[1]=py+(cy-py)*alpha;o[2]=pz+(cz-pz)*alpha;
    b3Quat previous=body->previous_rotation,current=current_rotation;
    float dot=(float)(previous.v.x*current.v.x+previous.v.y*current.v.y+previous.v.z*current.v.z+previous.s*current.s);
    if(dot<0.0f){current.v.x=-current.v.x;current.v.y=-current.v.y;current.v.z=-current.v.z;current.s=-current.s;}
    float qx=(float)previous.v.x+((float)current.v.x-(float)previous.v.x)*alpha;
    float qy=(float)previous.v.y+((float)current.v.y-(float)previous.v.y)*alpha;
    float qz=(float)previous.v.z+((float)current.v.z-(float)previous.v.z)*alpha;
    float qw=(float)previous.s+((float)current.s-(float)previous.s)*alpha;
    float qn=sqrtf(qx*qx+qy*qy+qz*qz+qw*qw);
    if(qn>1.0e-6f){qx/=qn;qy/=qn;qz/=qn;qw/=qn;}else{qx=0.0f;qy=0.0f;qz=0.0f;qw=1.0f;}
    o[3]=qx;o[4]=qy;o[5]=qz;o[6]=qw;
    b3Vec3 velocity=b3Body_GetLinearVelocity(body->id),angular=b3Body_GetAngularVelocity(body->id);
    o[7]=(float)velocity.x;o[8]=(float)velocity.y;o[9]=(float)velocity.z;
    o[10]=(float)angular.x;o[11]=(float)angular.y;o[12]=(float)angular.z;
    o[13]=(float)b3Body_GetMass(body->id);return 1;
}
int ow_physics_step_world(uint32_t wh,float dt){return ow_advance(ow_get_world(wh),dt,NULL,0,0,0,1);}
int ow_physics_step_body_forces(uint32_t wh,uint32_t bh,float dt,
    float fx,float fy,float fz,float tx,float ty,float tz){
    OwWorldSlot* w=ow_get_world(wh);OwBodySlot* b=ow_get_body(w,bh);
    if(!b||!ow_finite(fx)||!ow_finite(fy)||!ow_finite(fz)||
       !ow_finite(tx)||!ow_finite(ty)||!ow_finite(tz)||!ow_finite(dt)||dt<0.0f)return -1;
    w->accumulator+=fminf(dt,OW_MAX_FRAME_DELTA);int steps=0;
    while(w->accumulator+1.0e-7f>=OW_FIXED_STEP){
        b3Body_ApplyForceToCenter(b->id,(b3Vec3){fx,fy,fz},true);
        b3Body_ApplyTorque(b->id,(b3Vec3){tx,ty,tz},true);
        ow_capture_previous_states(w);
        b3World_Step(w->id,OW_FIXED_STEP,OW_SUB_STEPS);
        w->accumulator-=OW_FIXED_STEP;++steps;
    }
    return steps;
}
int ow_physics_step_car(uint32_t wh,uint32_t bh,float dt,float throttle,float steering,float brake,float grip){
    OwWorldSlot* w=ow_get_world(wh);OwBodySlot* b=bh==0?NULL:ow_get_body(w,bh);
    if(!ow_finite(throttle)||!ow_finite(steering)||!ow_finite(brake)||!ow_finite(grip))return -1;
    return ow_advance(w,dt,b,ow_clamp(throttle,-1,1),ow_clamp(steering,-1,1),
        ow_clamp(brake,0,1),ow_clamp(grip,.15f,1.35f));
}
int ow_physics_cast_ray(uint32_t wh,float ox,float oy,float oz,float dx,float dy,float dz,float* o){
    OwWorldSlot* w=ow_get_world(wh);
    if(!w||!o||!ow_finite(ox)||!ow_finite(oy)||!ow_finite(oz)||!ow_finite(dx)||!ow_finite(dy)||!ow_finite(dz))return 0;
    b3RayResult r=b3World_CastRayClosest(w->id,(b3Pos){ox,oy,oz},(b3Vec3){dx,dy,dz},b3DefaultQueryFilter());
    o[0]=r.hit?1.0f:0.0f;o[1]=(float)r.point.x;o[2]=(float)r.point.y;o[3]=(float)r.point.z;
    o[4]=r.normal.x;o[5]=r.normal.y;o[6]=r.normal.z;o[7]=r.fraction;return 1;
}
int ow_physics_get_contact_counts(uint32_t wh,int* o){
    OwWorldSlot* w=ow_get_world(wh);if(!w||!o)return 0;
    b3ContactEvents e=b3World_GetContactEvents(w->id);
    o[0]=e.beginCount;o[1]=e.endCount;o[2]=e.hitCount;return 1;
}
