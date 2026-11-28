#include "emergency_system.hpp"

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
    EmergencyResponse response;
    check(dispatchEmergency(response,EmergencyService::Police,{0.0f,0.0f},Weather::Clear),
          "police dispatch should start");
    check(response.active&&!response.arrived,"response should be active");
    check(!dispatchEmergency(response,EmergencyService::FireEngine,{200.0f,200.0f},Weather::Clear),
          "second unit should not replace a unit while en route");
    check(response.speed==19.0f,"police should use its configured response speed");
    check(emergencyIsNear(response.position,response,1.0f),"response should be near its current position");

    int frames=0;
    while(!response.arrived&&frames<2000){
        check(advanceEmergency(response,0.04f),"response should update on normal frames");
        ++frames;
    }
    check(response.arrived,"response should reach the destination");
    check(response.position.x==0.0f&&response.position.z==0.0f,
          "response should finish at the incident location");
    check(!emergencyIsNear(response.position,response),"arrived vehicle should stop triggering siren yield");

    check(dispatchEmergency(response,EmergencyService::FireEngine,{250.0f,100.0f},Weather::Storm),
          "new call should be accepted after arrival");
    check(response.service==EmergencyService::FireEngine&&response.speed<14.0f,
          "storm should reduce fire response speed");
    check(!dispatchEmergency(response,EmergencyService::Ambulance,{5000.0f,0.0f},Weather::Rain),
          "out-of-world incident should be rejected");
    check(!advanceEmergency(response,-0.01f),"negative time step should be rejected");
    if(failures){std::cerr<<failures<<" emergency test(s) failed.\n";return 1;}
    std::cout<<"Open world emergency tests passed.\n";
    return 0;
}
