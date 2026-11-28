#include "aircraft_physics.hpp"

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
    AircraftDynamicsState plane;
    plane.engineOn=true;
    check(stepAircraftDynamics(plane,{1.0f,0.0f,0.0f},AircraftTuning{},.04f,Weather::Clear,0.2f),
          "engine-on throttle update should succeed");
    check(plane.throttle>0.0f&&plane.speed>0.0f&&plane.engineRpm>800.0f,
          "throttle should produce thrust and engine RPM");

    AircraftDynamicsState stopped;
    stopped.speed=30.0f;
    check(stepAircraftDynamics(stopped,{1.0f,0.0f,0.0f},AircraftTuning{},.04f,Weather::Clear,0.0f),
          "engine-off update should succeed");
    check(stopped.speed<30.0f,"engine-off aircraft should decelerate");

    AircraftDynamicsState flying;
    flying.engineOn=true;
    flying.speed=38.0f;
    flying.altitude=200.0f;
    check(stepAircraftDynamics(flying,{0.0f,1.0f,1.0f},AircraftTuning{},.04f,Weather::Clear,0.0f),
          "flight control update should succeed");
    check(flying.pitch>0.0f&&flying.roll>0.0f,
          "pitch and bank controls should change aircraft attitude");
    check(flying.yaw>0.0f,"right bank should turn the aircraft right");

    AircraftDynamicsState storm;
    storm.engineOn=true;
    const AircraftTuning tuning{};
    check(stepAircraftDynamics(storm,{1.0f,0.0f,0.0f},tuning,.04f,Weather::Clear,0.0f),
          "clear-weather thrust should work");
    AircraftDynamicsState wet;
    wet.engineOn=true;
    check(stepAircraftDynamics(wet,{1.0f,0.0f,0.0f},tuning,.04f,Weather::Storm,0.0f),
          "storm-weather thrust should work");
    check(wet.speed<=storm.speed,"storm weather should reduce thrust performance");

    AircraftDynamicsState stalled;
    stalled.speed=8.0f;
    stalled.altitude=100.0f;
    check(stepAircraftDynamics(stalled,{0.0f,0.0f,0.0f},tuning,.1f,Weather::Clear,0.0f),
          "low-speed stall update should succeed");
    check(stalled.altitude<100.0f&&stalled.verticalSpeed<0.0f,
          "aircraft below stall speed should lose lift and descend");

    AircraftDynamicsState takeoff;
    takeoff.engineOn=true;
    takeoff.speed=24.0f;
    takeoff.altitude=1.0f;
    takeoff.landingGearDown=true;
    takeoff.flapsExtended=true;
    check(stepAircraftDynamics(takeoff,{0.4f,0.08f,0.0f},tuning,.1f,Weather::Clear,0.0f),
          "takeoff configuration should update");
    check(takeoff.altitude>=1.0f&&takeoff.speed>24.0f,
          "powered takeoff run should accelerate without dropping below ground");

    AircraftDynamicsState invalid;
    const float before=invalid.altitude;
    check(!stepAircraftDynamics(invalid,{1,0,0},tuning,-.1f,Weather::Clear,0),
          "negative timestep should be rejected");
    check(invalid.altitude==before,"invalid update must not change state");
    if(failures){std::cerr<<failures<<" aircraft physics test(s) failed.\n";return 1;}
    std::cout<<"Open world aircraft physics tests passed.\n";
    return 0;
}
