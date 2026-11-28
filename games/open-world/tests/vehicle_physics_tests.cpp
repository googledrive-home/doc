#include "vehicle_physics.hpp"

#include <cmath>
#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    const CarTuning tuning{};
    CarDynamicsState state;
    check(stepCarDynamics(state,{1.0f,0.0f,0.0f},tuning,.04f,1.0f),
          "valid throttle update should succeed");
    check(state.speed>0.0f,"throttle should accelerate the car");
    check(state.engineRpm>=850.0f,"engine rpm should stay above idle");
    const float movingSpeed=state.speed;
    check(stepCarDynamics(state,{0.0f,0.0f,1.0f},tuning,.04f,1.0f),
          "braking update should succeed");
    check(state.speed<movingSpeed,"braking should reduce speed");

    CarDynamicsState turning;
    turning.speed=20.0f;
    check(stepCarDynamics(turning,{0.0f,1.0f,0.0f},tuning,.04f,1.0f),
          "steering update should succeed");
    check(turning.yaw>0.0f && turning.steeringAngle>0.0f,
          "steering should change yaw and wheel angle");
    CarDynamicsState slippery;
    slippery.speed=25.0f;
    check(stepCarDynamics(slippery,{0.0f,1.0f,0.0f},tuning,.04f,.45f),
          "low-grip update should succeed");
    check(std::abs(slippery.lateralSpeed)>0.0f,
          "reduced tyre grip should produce lateral slip");

    const float before=state.speed;
    check(!stepCarDynamics(state,{1.0f,0.0f,0.0f},tuning,-.1f,1.0f),
          "negative time step should be rejected");
    check(state.speed==before,"invalid physics step must not mutate vehicle state");

    CarDynamicsState gears;
    gears.speed=48.0f;
    check(stepCarDynamics(gears,{1.0f,0.0f,0.0f},tuning,.04f,1.0f),
          "high-speed gear update should succeed");
    check(gears.gear>=5,"automatic gearbox should select a high gear at speed");
    if(failures){std::cerr<<failures<<" vehicle physics test(s) failed.\n";return 1;}
    std::cout<<"Open world vehicle physics tests passed.\n";
    return 0;
}
