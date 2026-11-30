// SPDX-License-Identifier: MIT
// Small C++ convenience layer over the game-facing Box3D C ABI.
#pragma once
#include "box3d_game_physics.h"
#include <cmath>
#include <cstdint>
namespace open_world {
struct Box3DBodyState {
    float x=0,y=0,z=0,qx=0,qy=0,qz=0,qw=1;
    float vx=0,vy=0,vz=0,wx=0,wy=0,wz=0,mass=0;
};
class Box3DVehicleSimulation {
public:
    Box3DVehicleSimulation()=default;
    ~Box3DVehicleSimulation(){reset();}
    Box3DVehicleSimulation(const Box3DVehicleSimulation&)=delete;
    Box3DVehicleSimulation& operator=(const Box3DVehicleSimulation&)=delete;
    bool initialize(float gravityY=-9.81f){reset();world_=ow_physics_create_world(0,gravityY,0);return world_!=0;}
    void reset(){if(world_){ow_physics_destroy_world(world_);world_=0;}}
    bool ready()const{return world_!=0;}
    std::uint32_t worldHandle()const{return world_;}
    std::uint32_t createBox(float x,float y,float z,float yaw,float hx,float hy,float hz,
        float density,float friction,float restitution,bool dynamicBody){
        return ready()?ow_physics_create_box_body(world_,x,y,z,yaw,hx,hy,hz,density,friction,restitution,dynamicBody?1:0):0;
    }
    std::uint32_t createSphere(float x,float y,float z,float radius,float density,float friction,float restitution,bool dynamicBody){
        return ready()?ow_physics_create_sphere_body(world_,x,y,z,radius,density,friction,restitution,dynamicBody?1:0):0;
    }
    bool setGearContactShape(std::uint32_t body,int index,bool enabled,float x,float y,float z,
        float radius,float friction=.72f,float restitution=.02f){
        return ready()&&ow_physics_set_gear_contact_shape(world_,body,index,enabled?1:0,
            x,y,z,radius,friction,restitution)!=0;
    }
    bool addSphere(std::uint32_t body,float x,float y,float z,float radius,float density,float friction,float restitution){
        return ready()&&ow_physics_add_sphere_shape(world_,body,x,y,z,radius,density,friction,restitution)!=0;
    }
    std::uint32_t createCar(float x,float y,float z,float yaw){
        const std::uint32_t body=createBox(x,y+1.0f,z,yaw,2.05f,.35f,.98f,330.0f,.82f,.04f,true);
        if(!body)return 0;
        constexpr float wx=1.52f,wy=-.55f,wz=.76f,wr=.43f;
        if(!addSphere(body,-wx,wy,-wz,wr,0,.95f,.02f)||!addSphere(body,wx,wy,-wz,wr,0,.95f,.02f)||
           !addSphere(body,-wx,wy,wz,wr,0,.95f,.02f)||!addSphere(body,wx,wy,wz,wr,0,.95f,.02f)){
            ow_physics_destroy_body(world_,body);return 0;
        }return body;
    }
    int stepFrame(float dt,std::uint32_t body=0,float throttle=0,float steering=0,float brake=0,float grip=1){
        return ready()?ow_physics_step_car(world_,body,dt,throttle,steering,brake,grip):-1;
    }
    int stepForces(std::uint32_t body,float dt,float fx,float fy,float fz,float tx,float ty,float tz){
        return ready()?ow_physics_step_body_forces(world_,body,dt,fx,fy,fz,tx,ty,tz):-1;
    }
    bool getBodyState(std::uint32_t body,Box3DBodyState& s)const{
        float o[OW_PHYSICS_BODY_STATE_FLOATS]{};
        if(!ready()||!ow_physics_get_body_state(world_,body,o))return false;
        s={o[0],o[1],o[2],o[3],o[4],o[5],o[6],o[7],o[8],o[9],o[10],o[11],o[12],o[13]};return true;
    }
    bool getInterpolatedBodyState(std::uint32_t body,Box3DBodyState& s)const{
        float o[OW_PHYSICS_BODY_STATE_FLOATS]{};
        if(!ready()||!ow_physics_get_body_state_interpolated(world_,body,o))return false;
        s={o[0],o[1],o[2],o[3],o[4],o[5],o[6],o[7],o[8],o[9],o[10],o[11],o[12],o[13]};return true;
    }
    bool setTransform(std::uint32_t body,float x,float y,float z,float yaw){
        const float h=yaw*.5f;
        return ready()&&ow_physics_set_body_transform(world_,body,x,y,z,0,std::sin(h),0,std::cos(h))!=0;
    }
    bool setVelocity(std::uint32_t body,float vx,float vy,float vz,float wx=0,float wy=0,float wz=0){
        return ready()&&ow_physics_set_body_velocity(world_,body,vx,vy,vz,wx,wy,wz)!=0;
    }
    bool applyForce(std::uint32_t body,float x,float y,float z){return ready()&&ow_physics_apply_force(world_,body,x,y,z)!=0;}
    bool applyTorque(std::uint32_t body,float x,float y,float z){return ready()&&ow_physics_apply_torque(world_,body,x,y,z)!=0;}
    bool castRay(float ox,float oy,float oz,float dx,float dy,float dz,float* out)const{
        return ready()&&ow_physics_cast_ray(world_,ox,oy,oz,dx,dy,dz,out)!=0;
    }
private:
    std::uint32_t world_=0;
};
} // namespace open_world
