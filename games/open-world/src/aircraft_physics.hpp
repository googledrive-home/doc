#pragma once

#include "environment_system.hpp"

#include <algorithm>
#include <cmath>

namespace open_world {

struct AircraftTuning {
    float massKg = 1120.0f;
    float maxThrustNewtons = 17500.0f;
    float frontalDragArea = 0.52f;
    float stallSpeed = 18.0f;
    float maximumSpeed = 95.0f;
    float liftFactor = 0.0155f;
};

struct AircraftControls {
    float throttle = 0.0f; // Positive increases throttle, negative reduces it.
    float pitch = 0.0f;   // Positive raises the nose.
    float bank = 0.0f;    // Positive banks right.
};

struct AircraftDynamicsState {
    float speed = 0.0f;
    float altitude = 1.0f;
    float yaw = 0.0f;
    float pitch = 0.0f;
    float roll = 0.0f;
    float verticalSpeed = 0.0f;
    float throttle = 0.0f;
    float engineRpm = 800.0f;
    float wheelRotation = 0.0f;
    bool engineOn = false;
    bool landingGearDown = true;
    bool flapsExtended = false;
};

inline float approachAircraftValue(float value,float target,float delta) {
    if(value<target)return std::min(target,value+delta);
    return std::max(target,value-delta);
}

inline bool stepAircraftDynamics(AircraftDynamicsState& state,const AircraftControls& controls,
                                 const AircraftTuning& tuning,float dt,Weather weather,
                                 float windStrength) {
    if(!std::isfinite(dt)||dt<0.0f||dt>0.1f||
       !std::isfinite(controls.throttle)||!std::isfinite(controls.pitch)||
       !std::isfinite(controls.bank)||!std::isfinite(windStrength)||
       !std::isfinite(state.speed)||!std::isfinite(state.altitude)||
       !std::isfinite(state.yaw)||!std::isfinite(state.pitch)||
       !std::isfinite(state.roll)||!std::isfinite(state.verticalSpeed)||
       !std::isfinite(state.throttle)||!std::isfinite(state.engineRpm)||
       !std::isfinite(tuning.massKg)||!std::isfinite(tuning.maxThrustNewtons)||
       !std::isfinite(tuning.frontalDragArea)||!std::isfinite(tuning.stallSpeed)||
       !std::isfinite(tuning.maximumSpeed)||!std::isfinite(tuning.liftFactor)||
       tuning.massKg<=0.0f||tuning.maxThrustNewtons<=0.0f||
       tuning.frontalDragArea<0.0f||tuning.stallSpeed<=0.0f||
       tuning.maximumSpeed<=tuning.stallSpeed||tuning.liftFactor<=0.0f||
       state.speed<0.0f||state.altitude<1.0f)
        return false;

    const float throttleInput=std::max(-1.0f,std::min(1.0f,controls.throttle));
    const float pitchInput=std::max(-1.0f,std::min(1.0f,controls.pitch));
    const float bankInput=std::max(-1.0f,std::min(1.0f,controls.bank));
    const float wind=std::max(0.0f,std::min(1.0f,windStrength));

    state.throttle=std::max(0.0f,std::min(1.0f,state.throttle+throttleInput*0.42f*dt));
    state.pitch=std::max(-0.28f,std::min(0.34f,state.pitch+pitchInput*0.52f*dt));
    if(std::abs(pitchInput)<0.01f)
        state.pitch=approachAircraftValue(state.pitch,0.0f,0.025f*dt);

    const float targetRoll=bankInput*0.82f;
    state.roll=approachAircraftValue(state.roll,targetRoll,0.95f*dt);
    const float speed=state.speed;
    const float weatherThrust=weather==Weather::Storm?0.88f:
        weather==Weather::Rain||weather==Weather::Snow?0.94f:1.0f;
    const float thrust=state.engineOn?tuning.maxThrustNewtons*state.throttle*weatherThrust:0.0f;
    constexpr float airDensity=1.225f;
    const float dragCoefficient=0.5f*airDensity*tuning.frontalDragArea;
    float dragAcceleration=dragCoefficient*speed*speed/tuning.massKg;
    if(state.landingGearDown)dragAcceleration+=0.45f;
    if(state.flapsExtended)dragAcceleration+=0.7f;
    const float acceleration=thrust/tuning.massKg-dragAcceleration-0.025f*9.81f;
    state.speed=std::max(0.0f,std::min(tuning.maximumSpeed,speed+acceleration*dt));

    const float flapLift=state.flapsExtended?1.28f:1.0f;
    const float gearLift=state.landingGearDown?0.97f:1.0f;
    const float speedRatio=state.speed/tuning.stallSpeed;
    const float stallPenalty=state.speed<tuning.stallSpeed?
        std::max(0.04f,speedRatio*speedRatio):1.0f;
    const float liftAcceleration=state.speed*state.speed*tuning.liftFactor*
        std::max(0.0f,std::cos(state.pitch))*flapLift*gearLift*stallPenalty;
    const float pitchClimb=state.speed*std::sin(state.pitch)*0.32f;
    const float verticalAcceleration=liftAcceleration-9.81f+pitchClimb;
    state.verticalSpeed+=verticalAcceleration*dt;
    state.verticalSpeed=std::max(-18.0f,std::min(18.0f,state.verticalSpeed));
    state.altitude+=state.verticalSpeed*dt;
    if(state.altitude<=1.0f){
        state.altitude=1.0f;
        if(state.verticalSpeed<0.0f)state.verticalSpeed=0.0f;
    }

    const float turnRate=std::sin(state.roll)*9.81f/std::max(12.0f,state.speed);
    state.yaw+=turnRate*dt;
    state.yaw+=std::sin(state.yaw*0.7f+state.altitude*0.001f)*wind*0.002f*dt;
    state.engineRpm=state.engineOn?800.0f+state.throttle*5700.0f:0.0f;
    state.wheelRotation+=state.speed*dt/0.34f;
    return true;
}

} // namespace open_world
