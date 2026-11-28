#include "public_transport_system.hpp"

#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    BusState bus;
    check(currentBusStop(bus).name[0]=='W',"bus should start at west end");
    check(nextBusStop(bus).name[0]=='M',"bus should identify next stop");
    check(busIsStopped(bus),"bus should start at a stop");
    int wallet=30;
    check(canBoardBus(bus,{-600.0f,0.0f}),"player at stop should be able to board");
    check(boardBus(bus,{-600.0f,0.0f},wallet),"ticket should be purchased on boarding");
    check(wallet==27&&bus.passengers==1,"fare and passenger count should update");
    check(leaveBus(bus),"passenger should leave while the bus is stopped");
    check(bus.passengers==0,"passenger count should return to zero");
    check(!leaveBus(bus),"empty bus should reject another exit");
    check(!canBoardBus(bus,{900.0f,900.0f}),"distant player should not be able to board");

    check(advanceBus(bus,0.25f),"bus should advance through dwell time");
    check(bus.dwellSeconds<kBusDwellSeconds,"dwell timer should decrease");
    for(int frame=0;frame<25;++frame)check(advanceBus(bus,0.25f),"bus should travel along route");
    check(bus.position.x>-600.0f,"bus should move towards market street");
    check(advanceBus(bus,0.25f),"bus should accept a valid update");

    BusState invalid=bus;
    check(!advanceBus(invalid,1.0f),"oversized timestep should be rejected");
    if(failures){std::cerr<<failures<<" transit test(s) failed.\n";return 1;}
    std::cout<<"Open world public transport tests passed.\n";
    return 0;
}
