#pragma once

#include "environment_system.hpp"
#include "world_layout.hpp"

#include <algorithm>
#include <cmath>

namespace open_world {

enum class EmergencyService : int { Police = 0, Ambulance = 1, FireEngine = 2 };

struct EmergencyResponse {
    EmergencyService service = EmergencyService::Police;
    Point2 position{};
    Point2 destination{};
    float heading = 0.0f;
    float speed = 16.0f;
    float elapsedSeconds = 0.0f;
    bool active = false;
    bool arrived = false;
};

inline Point2 emergencyStation(EmergencyService service) {
    switch (service) {
        case EmergencyService::Police: return {-800.0f,-600.0f};
        case EmergencyService::Ambulance: return {600.0f,-600.0f};
        case EmergencyService::FireEngine: return {0.0f,700.0f};
    }
    return {0.0f,0.0f};
}

inline float emergencyVehicleSpeed(EmergencyService service,Weather weather) {
    float speed=service==EmergencyService::Police?19.0f:
        service==EmergencyService::Ambulance?17.0f:14.0f;
    if(weather==Weather::Storm)speed*=0.72f;
    else if(weather==Weather::Rain||weather==Weather::Snow)speed*=0.86f;
    else if(weather==Weather::Fog)speed*=0.78f;
    return speed;
}

inline const char* emergencyServiceName(EmergencyService service) {
    switch(service){
        case EmergencyService::Police:return "Police";
        case EmergencyService::Ambulance:return "Ambulance";
        case EmergencyService::FireEngine:return "Fire engine";
    }
    return "Emergency response";
}

inline bool dispatchEmergency(EmergencyResponse& response,EmergencyService service,
                              Point2 destination,Weather weather) {
    if(response.active&&!response.arrived)return false;
    if(!std::isfinite(destination.x)||!std::isfinite(destination.z)||
       std::abs(destination.x)>kWorldHalfExtent||std::abs(destination.z)>kWorldHalfExtent)
        return false;
    response.service=service;
    response.position=emergencyStation(service);
    response.destination=destination;
    response.heading=std::atan2(destination.x-response.position.x,
                                destination.z-response.position.z);
    response.speed=emergencyVehicleSpeed(service,weather);
    response.elapsedSeconds=0.0f;
    response.active=true;
    response.arrived=false;
    return true;
}

inline bool advanceEmergency(EmergencyResponse& response,float dt) {
    if(!std::isfinite(dt)||dt<0.0f||dt>0.1f||
       !std::isfinite(response.position.x)||!std::isfinite(response.position.z)||
       !std::isfinite(response.destination.x)||!std::isfinite(response.destination.z)||
       !std::isfinite(response.speed)||!std::isfinite(response.elapsedSeconds)||
       response.speed<=0.0f||response.elapsedSeconds<0.0f)
        return false;
    if(!response.active||response.arrived)return true;
    const float dx=response.destination.x-response.position.x;
    const float dz=response.destination.z-response.position.z;
    const float distance=std::sqrt(dx*dx+dz*dz);
    response.heading=std::atan2(dx,dz);
    response.elapsedSeconds+=dt;
    const float step=response.speed*dt;
    if(distance<=step||distance<0.001f){
        response.position=response.destination;
        response.arrived=true;
    }else{
        response.position.x+=dx/distance*step;
        response.position.z+=dz/distance*step;
    }
    return true;
}

inline bool emergencyIsNear(Point2 position,const EmergencyResponse& response,float radius=32.0f) {
    if(!response.active||response.arrived||!std::isfinite(position.x)||
       !std::isfinite(position.z)||!std::isfinite(radius)||radius<0.0f)return false;
    const float dx=position.x-response.position.x;
    const float dz=position.z-response.position.z;
    return dx*dx+dz*dz<=radius*radius;
}

} // namespace open_world
